from __future__ import annotations

import json
import re
import time
import uuid
from typing import TYPE_CHECKING, Any, Callable, Dict, List, Optional, Tuple

from pydantic import BaseModel, Field

if TYPE_CHECKING:
    from core.lakehouse import LakehouseManager

from llm_router import (
    compute_hash,
    get_cached_analysis,
    get_routed_llm_candidates,
    mark_model_degraded,
    set_cached_analysis,
)


class StructuredKPI(BaseModel):
    label: str = Field(description="Concise metric label, e.g. Total Revenue")
    value: str = Field(default="—", description="Formatted value or empty if computed in python_plot_code")
    delta: str = Field(default="", description="Optional context delta or period note")


class StructuredAutoMLRequest(BaseModel):
    table_fqn: str
    target_column: str
    task_type: str = ""


class StructuredAnalysisPlan(BaseModel):
    sql: str = Field(default="", description="Valid DuckDB SQL query against exact schema.col names.")
    python_plot_code: str = Field(
        default="",
        description="Optional AST-safe Python/Plotly snippet using `df` and `publish_kpi(label, value, delta)`. Assign Plotly figure to `fig`.",
    )
    kpis: List[StructuredKPI] = Field(
        default_factory=list,
        description="Optional KPI cards when already deterministic or leave empty and call publish_kpi inside python_plot_code.",
    )
    answer_markdown: str = Field(
        default="",
        description="Concise analytical explanation (methodology, takeaway, recommendations) under 180 words.",
    )
    run_automl: Optional[StructuredAutoMLRequest] = Field(
        default=None,
        description="Only set if user explicitly requests training or comparing predictive ML models.",
    )


def _extract_json_object(raw_text: str) -> Optional[Dict[str, Any]]:
    """Extract outermost JSON object from LLM text, handling markdown code fences cleanly."""
    text = (raw_text or "").strip()
    if text.startswith("```"):
        text = re.sub(r"^```[a-zA-Z0-9_-]*\n?", "", text)
        text = re.sub(r"\n?```$", "", text.strip())

    try:
        parsed = json.loads(text)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass

    start = text.find("{")
    end = text.rfind("}")
    if start != -1 and end > start:
        try:
            parsed = json.loads(text[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            return None
    return None


def _coerce_message_text(raw: Any) -> str:
    if isinstance(raw, list):
        return "\n".join(i.get("text", str(i)) if isinstance(i, dict) else str(i) for i in raw)
    if isinstance(raw, dict):
        return str(raw.get("text", raw))
    return str(raw or "")


def _format_metric_value(val: Any) -> str:
    if val is None:
        return "—"
    if isinstance(val, bool):
        return str(val)
    if isinstance(val, int):
        return f"{val:,}"
    if isinstance(val, float):
        if abs(val) >= 100:
            return f"{val:,.2f}"
        return f"{val:.4g}"
    return str(val)


def build_genie_system_prompt(
    lakehouse: LakehouseManager,
    selected_layers: Optional[List[str]] = None,
    selected_tables: Optional[List[str]] = None,
) -> Tuple[str, str]:
    """
    Build a ultra-compact prompt with schema + dtype summary only (no heavy row dumps)
    and return `(system_prompt, schema_context_for_hash)`.
    """
    layers_clean = [l.strip() for l in (selected_layers or []) if l and l.strip() and l.strip().lower() != "all"]
    tables_clean = [t.strip() for t in (selected_tables or []) if t and t.strip() and t.strip().lower() != "all"]

    schema_context = lakehouse.get_schema_context_prompt(
        selected_layers=layers_clean or None,
        selected_tables=tables_clean or None,
        include_samples=False,
    )

    scope_line = ""
    if layers_clean or tables_clean:
        parts = []
        if layers_clean:
            parts.append(f"Layers: {', '.join(layers_clean)}")
        if tables_clean:
            parts.append(f"Tables: {', '.join(tables_clean)}")
        scope_line = f"\nACTIVE SCOPE (query ONLY these): {' | '.join(parts)}"

    prompt = f"""You are Quarry Co-Pilot, a sub-4-second single-pass DuckDB SQL & Python analytics planner.

SCHEMA CATALOG (table, row count, column dtypes):
{schema_context}{scope_line}

RETURN ONLY VALID JSON matching this schema:
{{
  "sql": "DuckDB SQL query using exact table & column names from SCHEMA CATALOG",
  "python_plot_code": "Optional Python using preloaded `df` (already a pandas.DataFrame), `px`, `go`, `np`, `pd`, `publish_kpi(label, value, delta='')`. Assign Plotly chart to `fig` (no fig.show()). Never import os/sys/subprocess/requests or call open/eval/exec.",
  "kpis": [{{"label": "Metric", "value": "Wait for SQL or literal", "delta": ""}}],
  "answer_markdown": "Concise executive takeaway & methodology (<= 160 words).",
  "run_automl": null
}}

RULES:
1. One pass only: put SQL in `sql` and optional visualization/metric formatting (`publish_kpi`) in `python_plot_code`.
2. Use EXACT table names (`schema.table`) and exact column names/casing shown in SCHEMA CATALOG. For Python expressions/f-strings avoid syntax or KeyError mistakes (e.g. wrap numeric division with `NULLIF(..., 0)` in SQL).
3. Prefer `publish_kpi(label, formatted_value, delta)` inside `python_plot_code` whenever deriving KPI values from `df`.
4. Set `run_automl` (`{{"table_fqn": "...", "target_column": "...", "task_type": ""}}`) ONLY when the user explicitly requests ML model training."""
    return prompt, schema_context


class GenieAgent:
    """Sub-4-second single-pass structured SQL & Python execution agent."""

    def __init__(
        self,
        lakehouse: LakehouseManager,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        temperature: float = 0.0,
    ):
        self.lakehouse = lakehouse
        self.api_key = api_key
        self.model_name = model_name or "router:copilot_reasoning"
        self.temperature = temperature
        self._automl_trainer: Optional[Any] = None

    @property
    def automl_trainer(self) -> Any:
        if self._automl_trainer is None:
            from core.automl import AutoMLTrainer

            self._automl_trainer = AutoMLTrainer(lakehouse=self.lakehouse)
        return self._automl_trainer

    def _invoke_structured_plan(
        self,
        cand: Any,
        messages: List[Any],
    ) -> StructuredAnalysisPlan:
        """Invoke candidate LLM once requesting StructuredAnalysisPlan with resilient JSON fallback."""
        try:
            structured_llm = cand.llm.with_structured_output(StructuredAnalysisPlan)
            parsed = structured_llm.invoke(messages)
            if isinstance(parsed, StructuredAnalysisPlan):
                return parsed
            if isinstance(parsed, dict):
                return StructuredAnalysisPlan.model_validate(parsed)
        except Exception as struct_exc:
            msg_lower = str(struct_exc).lower()
            # Re-raise transport/rate-limit/quota/not-found/deadline failures immediately so router fails over fast
            if any(
                k in msg_lower
                for k in (
                    "404",
                    "not_found",
                    "not found",
                    "504",
                    "deadline",
                    "429",
                    "503",
                    "502",
                    "401",
                    "402",
                    "timeout",
                    "timed out",
                    "rate",
                )
            ):
                raise

        # Fallback: direct invoke enforcing JSON block parsing
        resp = cand.llm.invoke(messages)
        raw_text = _coerce_message_text(getattr(resp, "content", ""))
        data = _extract_json_object(raw_text)
        if data is None:
            raise ValueError(f"Model `{cand.model_name}` did not return valid JSON structure.")
        return StructuredAnalysisPlan.model_validate(data)

    def _execute_plan_locally(
        self,
        plan: StructuredAnalysisPlan,
    ) -> Tuple[Dict[str, Any], Optional[str], Optional[str], Any]:
        """Run planned DuckDB SQL, optional Python/Plotly sandbox, KPI extraction, and optional AutoML."""
        from core.sandbox import SafePythonSandbox

        audit: Dict[str, Any] = {
            "sql_queries": [],
            "python_steps": [],
            "automl_runs": [],
            "kpis": [],
            "figures": [],
            "logs": [],
        }

        sandbox = SafePythonSandbox(lakehouse=self.lakehouse)

        def publish_kpi(label: str, value: Any, delta: str = "") -> None:
            kpi = {
                "id": f"kpi_{uuid.uuid4().hex[:8]}",
                "label": str(label),
                "value": str(value),
                "delta": str(delta or ""),
            }
            audit["kpis"].append(kpi)
            audit["logs"].append(f"[KPI] {kpi['label']}: {kpi['value']} ({kpi['delta']})")

        sandbox.namespace["publish_kpi"] = publish_kpi

        sql_err: Optional[str] = None
        py_err: Optional[str] = None
        res_df = None

        # Optional AutoML dispatch
        if plan.run_automl and plan.run_automl.table_fqn and plan.run_automl.target_column:
            try:
                resolved_task = plan.run_automl.task_type.strip().lower() or None
                auto_res = self.automl_trainer.run_experiment(
                    table_fqn=plan.run_automl.table_fqn,
                    target_column=plan.run_automl.target_column,
                    task_type=resolved_task,
                )
                if auto_res.get("feature_importance_fig") is not None:
                    audit["figures"].append(
                        {"type": "plotly", "figure_json": json.loads(auto_res["feature_importance_fig"].to_json())}
                    )
                audit["automl_runs"].append(auto_res)
                best = auto_res.get("best_model") or {}
                publish_kpi("Best Model", best.get("Model", "—"), auto_res.get("task_type", ""))
                audit["logs"].append(
                    f"[AUTOML] Best={best.get('Model')} on {plan.run_automl.table_fqn}.{plan.run_automl.target_column}"
                )
            except Exception as exc:
                audit["logs"].append(f"[AUTOML ERROR] {exc}")
                sql_err = f"AutoML Error: {exc}"

        # 1. Execute DuckDB SQL
        clean_sql = (plan.sql or "").strip()
        if clean_sql:
            try:
                res_df, status_msg = self.lakehouse.execute_sql(clean_sql)
                if res_df is not None:
                    sandbox.namespace["df"] = res_df
                    preview = res_df.to_string(max_rows=15, max_cols=10)
                    sql_out = f"{status_msg}\n{preview}"
                else:
                    sql_out = status_msg
                audit["sql_queries"].append({"sql": clean_sql, "output": sql_out})
                audit["logs"].append(f"[SQL] {status_msg} | Query: {clean_sql[:120]}")
            except Exception as exc:
                sql_err = f"SQL Execution Error: {exc}"
                audit["sql_queries"].append({"sql": clean_sql, "output": sql_err})
                audit["logs"].append(f"[SQL ERROR] {exc}")

        # 2. Execute AST-Guarded Python/Plotly (only if SQL didn't fail when python references `df`)
        clean_py = (plan.python_plot_code or "").strip()
        if clean_py and not sql_err:
            py_res = sandbox.execute_detailed(clean_py)
            audit["python_steps"].append({
                "code": clean_py,
                "output": py_res.output_text,
                "blocked": py_res.blocked,
                "error": py_res.error,
            })
            for item in py_res.figures:
                if item.get("type") == "plotly" and item.get("fig") is not None:
                    audit["figures"].append(
                        {"type": "plotly", "figure_json": json.loads(item["fig"].to_json())}
                    )
            if py_res.blocked:
                py_err = f"Blocked by AST Security Policy: {py_res.error}"
            elif py_res.error:
                py_err = py_res.error
            st = "BLOCKED" if py_res.blocked else ("ERROR" if py_res.error else "OK")
            audit["logs"].append(f"[PYTHON {st}] Executed {len(clean_py.splitlines())} lines.")

        # 3. Auto-populate exact KPI cards from plan or verified 1-row SQL aggregate if none published
        if not audit["kpis"]:
            if plan.kpis:
                for item in plan.kpis[:4]:
                    val_str = str(item.value or "—")
                    # Avoid leaving vague placeholders if res_df actually computed a matching value
                    if res_df is not None and not res_df.empty and val_str in ("", "—", "Wait for SQL or literal", "TBD"):
                        val_str = _format_metric_value(res_df.iloc[0, 0])
                    publish_kpi(item.label, val_str, item.delta)
            elif res_df is not None and not res_df.empty and len(res_df) == 1:
                for col in list(res_df.columns)[:4]:
                    publish_kpi(str(col).replace("_", " ").title(), _format_metric_value(res_df.iloc[0][col]), "")

        return audit, sql_err, py_err, res_df

    def _compose_verified_summary(
        self,
        plan: StructuredAnalysisPlan,
        audit: Dict[str, Any],
        res_df: Any,
    ) -> str:
        """Merge concise analytical narrative with deterministic DuckDB result summary."""
        base = (plan.answer_markdown or "").strip()
        parts = [base] if base else []

        if res_df is not None and not res_df.empty:
            cols = [c for c in res_df.columns if not str(c).startswith("_")][:6]
            if len(res_df) == 1:
                metrics = [f"**{c}**: `{_format_metric_value(res_df.iloc[0][c])}`" for c in cols]
                parts.append("**Verified Query Metrics:** " + " · ".join(metrics))
            elif len(res_df) <= 8:
                header = "| " + " | ".join(str(c) for c in cols) + " |"
                sep = "| " + " | ".join("---" for _ in cols) + " |"
                rows_md = [
                    "| " + " | ".join(_format_metric_value(row[c]) for c in cols) + " |"
                    for _, row in res_df.head(8).iterrows()
                ]
                parts.append("**Verified DuckDB Output:**\n\n" + "\n".join([header, sep, *rows_md]))

        if not parts:
            if audit["kpis"]:
                return "\n".join(f"- **{k['label']}**: {k['value']}" for k in audit["kpis"])
            return "Analysis completed."
        return "\n\n".join(parts)

    def run(
        self,
        query: str,
        chat_history: Optional[List[Dict[str, Any]]] = None,
        selected_layers: Optional[List[str]] = None,
        selected_tables: Optional[List[str]] = None,
        project_id: Optional[str] = None,
        on_stage: Optional[Callable[[str], None]] = None,
    ) -> Dict[str, Any]:
        """Execute analytical query in 1 single LLM structured pass + local DuckDB/Python."""
        start = time.time()
        pid = project_id or getattr(self.lakehouse, "project_id", "default")
        if on_stage:
            on_stage("Analyzing schema & generating query...")

        system_prompt, schema_context = build_genie_system_prompt(
            self.lakehouse,
            selected_layers=selected_layers,
            selected_tables=selected_tables,
        )

        # Check 5-minute in-memory TTL cache for identical read-only analytical queries
        recent_ctx = [
            {"role": m.get("role", ""), "content": (m.get("content") or "")[:160]}
            for m in (chat_history or [])[-2:]
        ]
        prompt_sig = json.dumps(
            {
                "q": (query or "").strip().lower(),
                "layers": sorted(selected_layers or []),
                "tables": sorted(selected_tables or []),
                "ctx": recent_ctx,
            },
            sort_keys=True,
        )
        prompt_hash = compute_hash(prompt_sig)
        schema_hash = compute_hash(schema_context)

        cached = get_cached_analysis(pid, prompt_hash, schema_hash)
        if cached is not None:
            cached["execution_time"] = round(time.time() - start, 3)
            cached["logs"] = [*cached.get("logs", []), "[CACHE HIT] Returned verified 5m TTL response"]
            cached["cached"] = True
            return cached

        try:
            candidates = get_routed_llm_candidates(
                task_type="copilot_reasoning",
                override_gemini_key=self.api_key,
                max_tokens=1024,
            )
        except Exception as exc:
            return {
                "summary": f"Agent configuration error: {exc}",
                "sql_queries": [],
                "python_steps": [],
                "automl_runs": [],
                "kpis": [],
                "figures": [],
                "logs": [f"[CONFIG ERROR] {exc}"],
                "execution_time": round(time.time() - start, 2),
                "model_used": "unconfigured",
                "error": str(exc),
            }

        from langchain_core.messages import AIMessage, HumanMessage, SystemMessage

        messages: List[Any] = [SystemMessage(content=system_prompt)]
        if chat_history:
            for msg in chat_history[-4:]:
                role = msg.get("role")
                content = (msg.get("content") or "")[:600]
                if role == "user":
                    messages.append(HumanMessage(content=content))
                elif role == "assistant":
                    messages.append(AIMessage(content=content))
        messages.append(HumanMessage(content=query))

        last_err: Optional[Exception] = None
        for cand in candidates:
            label = f"{cand.provider}:{cand.model_name}"
            try:
                plan = self._invoke_structured_plan(cand, messages)
                self.model_name = label

                if on_stage:
                    on_stage("Executing DuckDB & Python sandbox...")

                audit, sql_err, py_err, res_df = self._execute_plan_locally(plan)

                # Trigger ONE fast self-correction call ONLY if SQL or Python raised an execution error
                if sql_err or (py_err and not any(s.get("blocked") for s in audit["python_steps"])):
                    if on_stage:
                        on_stage("Refining SQL query after sandbox feedback...")
                    repair_prompt = (
                        "Fix the failed DuckDB SQL or Python code and return ONLY valid JSON matching the exact schema.\n"
                        f"Previous SQL: {plan.sql}\n"
                        f"Previous Python: {plan.python_plot_code}\n"
                        f"Error: {sql_err or py_err}"
                    )
                    try:
                        fixed_plan = self._invoke_structured_plan(
                            cand, [*messages, HumanMessage(content=repair_prompt)]
                        )
                        audit_retry, sql_err2, py_err2, res_df2 = self._execute_plan_locally(fixed_plan)
                        if not sql_err2 or not audit["sql_queries"]:
                            plan = fixed_plan
                            audit = audit_retry
                            res_df = res_df2
                            audit["logs"].append("[SELF-CORRECTED] Recovered cleanly in 1 retry")
                    except Exception:
                        pass

                summary = self._compose_verified_summary(plan, audit, res_df)
                elapsed = round(time.time() - start, 2)
                result_payload: Dict[str, Any] = {
                    "summary": summary,
                    "sql_queries": audit["sql_queries"],
                    "python_steps": audit["python_steps"],
                    "automl_runs": audit["automl_runs"],
                    "kpis": audit["kpis"],
                    "figures": audit["figures"],
                    "logs": audit["logs"],
                    "execution_time": elapsed,
                    "model_used": label,
                    "error": None,
                }

                # Cache read-only analytical responses cleanly for 5 minutes
                if not plan.run_automl and audit["sql_queries"]:
                    set_cached_analysis(pid, prompt_hash, schema_hash, result_payload)

                return result_payload
            except Exception as exc:
                last_err = exc
                mark_model_degraded(cand.provider, cand.model_name, exc)
                continue

        elapsed = round(time.time() - start, 2)
        return {
            "summary": f"Agent execution failed: {last_err}",
            "sql_queries": [],
            "python_steps": [],
            "automl_runs": [],
            "kpis": [],
            "figures": [],
            "logs": [f"[FATAL] {last_err}"],
            "execution_time": elapsed,
            "model_used": self.model_name,
            "error": str(last_err),
        }

    def generate_notebook_code(self, user_prompt: str, target_mode: str = "python") -> str:
        """Generate executable Python or DuckDB SQL code using fast_codegen router."""
        from langchain_core.messages import HumanMessage, SystemMessage

        schema_context = self.lakehouse.get_schema_context_prompt(include_samples=False)
        sys_msg = (
            "You are Quarry's Compute Canvas Code Generator.\n"
            f"Available DuckDB Data Vault tables:\n{schema_context}\n\n"
            "Rules:\n"
            f"- Output ONLY raw executable {'Python' if target_mode == 'python' else 'DuckDB SQL'} code with NO markdown fences (```) and NO prose.\n"
            "- In Python mode, `pd`, `np`, `px`, `go`, `load_table('schema.table')`, and `sql('SELECT ...')` are pre-loaded (`load_table` and `sql` return `pandas.DataFrame`). Assign any Plotly chart to `fig`.\n"
            "- In SQL mode, write valid DuckDB SQL querying bronze.*, silver.*, gold.*, or custom layer tables."
        )

        candidates = get_routed_llm_candidates(
            task_type="fast_codegen",
            override_gemini_key=self.api_key,
            max_tokens=1024,
        )

        last_err: Optional[Exception] = None
        for cand in candidates:
            try:
                resp = cand.llm.invoke([SystemMessage(content=sys_msg), HumanMessage(content=user_prompt)])
                text = _coerce_message_text(getattr(resp, "content", ""))
                cleaned = text.strip()
                if cleaned.startswith("```"):
                    lines = cleaned.splitlines()
                    if lines[0].startswith("```"):
                        lines = lines[1:]
                    if lines and lines[-1].strip() == "```":
                        lines = lines[:-1]
                    cleaned = "\n".join(lines).strip()
                return cleaned
            except Exception as exc:
                last_err = exc
                mark_model_degraded(cand.provider, cand.model_name, exc)
                continue

        raise RuntimeError(f"Code generation failed across all models: {last_err}")
