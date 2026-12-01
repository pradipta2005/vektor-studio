import time
import uuid
from typing import Any, Dict, List, Optional

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_core.tools import tool
from langgraph.prebuilt import create_react_agent

from core.automl import AutoMLTrainer
from core.lakehouse import LakehouseManager
from core.sandbox import SafePythonSandbox
from llm_router import get_routed_llm_candidates


def build_genie_system_prompt(
    lakehouse: LakehouseManager,
    selected_layers: Optional[List[str]] = None,
    selected_tables: Optional[List[str]] = None,
) -> str:
    """Build single-pass zero-hallucination prompt with pre-injected schema + 3 sample rows."""
    layers_clean = [l.strip() for l in (selected_layers or []) if l and l.strip() and l.strip().lower() != "all"]
    tables_clean = [t.strip() for t in (selected_tables or []) if t and t.strip() and t.strip().lower() != "all"]
    is_scoped = bool(layers_clean or tables_clean)

    schema_context = lakehouse.get_schema_context_prompt(
        selected_layers=layers_clean or None,
        selected_tables=tables_clean or None,
        include_samples=True,
        sample_rows=3,
    )

    scope_directive = ""
    if is_scoped:
        scope_parts = []
        if layers_clean:
            scope_parts.append(f"Selected Layers: {', '.join(layers_clean)}")
        if tables_clean:
            scope_parts.append(f"Selected Tables: {', '.join(tables_clean)}")
        scope_directive = (
            "\n### ACTIVE ANALYTICAL SCOPE (STRICT PRIORITY):\n"
            + " | ".join(scope_parts)
            + "\n- **STRICT SCOPE RULE**: Prioritize and query ONLY the scoped datasets shown above.\n"
        )

    return f"""You are **Vektor Co-Pilot**, a high-speed autonomous Data & Intelligence Analyst on Vektor Studio's DuckDB Lakehouse.

### DATA VAULT CATALOG (Schemas, Types & 3 Sample Rows Already Loaded):
{schema_context}
{scope_directive}
### CONSOLIDATED TOOLS:
1. `run_analysis_bundle(sql_query, python_code, kpis)`:
   - **SINGLE-PASS EXECUTION TOOL**: Executes DuckDB SQL (`sql_query`), binds its result as `df` (already a `pandas.DataFrame`), runs AST-guarded Python/Plotly (`python_code`), and publishes KPI cards—all in ONE tool pass.
   - Inside `python_code`, `df`, `pd`, `np`, `scipy`, `stats`, `px`, `go`, `plt`, `load_table("schema.table")`, `sql("SELECT ...")`, and `publish_kpi(label, value, delta="")` are pre-loaded.
   - Assign any Plotly chart to `fig` (do NOT call `fig.show()`). Never call `.to_pd()` or `.df()` on `df`/`load_table`/`sql`.
   - Call `publish_kpi(...)` inside `python_code` for computed metrics so KPI cards use exact calculated values in the same pass!
   - You may also pass static `kpis=[{{"label": "...", "value": "...", "delta": ""}}]`.
2. `automl_tool(table_fqn, target_column, task_type)`: Runs Scikit-learn model comparison ONLY when the user explicitly requests ML training/prediction.

### SPEED & ACCURACY RULES:
1. **NO SCHEMA DISCOVERY QUERIES**: Exact column names, types, and 3 sample rows are already injected above. NEVER call `DESCRIBE` or exploratory `SELECT * LIMIT` queries first.
2. **SINGLE-PASS EXECUTION**: Perform SQL, Python chart generation, and `publish_kpi(...)` inside ONE call to `run_analysis_bundle`, then immediately write your concise executive summary.
3. **ZERO HALLUCINATION & SECURITY**: Report only exact values returned by tools. Never import `os`, `sys`, `subprocess`, `requests`, or call `open()`, `eval()`, `exec()`.
4. **CONCISE SUMMARY**: Respond cleanly with Key Takeaway, Verified Metrics, and Actionable Insights (keep under 300 words).
"""


class GenieAgent:
    """Single-pass LangGraph ReAct agent backed by OpenRouter smart task routing with Gemini fallback."""

    def __init__(
        self,
        lakehouse: LakehouseManager,
        api_key: Optional[str] = None,
        model_name: Optional[str] = None,
        temperature: float = 0.0,
    ):
        self.lakehouse = lakehouse
        self.api_key = api_key  # Optional legacy override
        self.model_name = model_name or "router:copilot_reasoning"
        self.temperature = temperature
        self.automl_trainer = AutoMLTrainer(lakehouse=lakehouse)

    def _build_tools_and_audit(self):
        audit: Dict[str, Any] = {
            "sql_queries": [],
            "python_steps": [],
            "automl_runs": [],
            "kpis": [],
            "figures": [],
            "logs": [],
        }
        sandbox = SafePythonSandbox(lakehouse=self.lakehouse)
        lakehouse = self.lakehouse
        automl = self.automl_trainer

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

        @tool
        def run_analysis_bundle(
            sql_query: str = "",
            python_code: str = "",
            kpis: Optional[List[Dict[str, str]]] = None,
        ) -> str:
            """
            Execute DuckDB SQL, run AST-guarded Python/Plotly code, and publish KPI cards in ONE pass.
            `sql_query` output is bound as `df` in `python_code`. Inside `python_code`, assign Plotly figures
            to `fig` and call `publish_kpi(label, value, delta)` for computed metrics.
            """
            sections: List[str] = []

            # 1. DuckDB SQL execution
            clean_sql = (sql_query or "").strip()
            if clean_sql:
                try:
                    res_df, status_msg = lakehouse.execute_sql(clean_sql)
                    if res_df is not None:
                        sandbox.namespace["df"] = res_df
                        preview = res_df.to_string(max_rows=15, max_cols=10)
                        sql_out = f"{status_msg}\n{preview}"
                    else:
                        sql_out = status_msg
                    audit["sql_queries"].append({"sql": clean_sql, "output": sql_out, "dataframe": res_df})
                    audit["logs"].append(f"[SQL] {status_msg} | Query: {clean_sql[:120]}")
                    sections.append(f"[SQL RESULT]\n{sql_out}")
                except Exception as exc:
                    err = f"SQL Execution Error: {exc}"
                    audit["sql_queries"].append({"sql": clean_sql, "output": err, "dataframe": None})
                    audit["logs"].append(f"[SQL ERROR] {exc}")
                    sections.append(f"[SQL ERROR]\n{err}")

            # 2. AST-Guarded Python REPL + Plotly Capture + Computed KPIs
            clean_py = (python_code or "").strip()
            if clean_py:
                py_res = sandbox.execute_detailed(clean_py)
                audit["python_steps"].append({
                    "code": clean_py,
                    "output": py_res.output_text,
                    "blocked": py_res.blocked,
                    "error": py_res.error,
                })
                if py_res.figures:
                    audit["figures"].extend(py_res.figures)
                st = "BLOCKED" if py_res.blocked else ("ERROR" if py_res.error else "OK")
                audit["logs"].append(f"[PYTHON {st}] Executed {len(clean_py.splitlines())} lines.")
                sections.append(f"[PYTHON RESULT]\n{py_res.output_text}")

            # 3. Direct KPI dicts passed on tool arguments
            for item in kpis or []:
                if isinstance(item, dict) and item.get("label") is not None:
                    publish_kpi(
                        label=str(item.get("label", "Metric")),
                        value=str(item.get("value", "—")),
                        delta=str(item.get("delta", "")),
                    )

            if audit["kpis"]:
                sections.append(
                    "[PUBLISHED KPIS]\n"
                    + "\n".join(f"- {k['label']}: {k['value']} ({k['delta']})" for k in audit["kpis"])
                )

            return "\n\n".join(sections) if sections else "No SQL, Python, or KPI actions supplied."

        @tool
        def automl_tool(table_fqn: str, target_column: str, task_type: str = "") -> str:
            """Train and compare Scikit-learn models on a lakehouse table for target_column."""
            try:
                resolved = task_type.strip().lower() if task_type and task_type.strip() else None
                res = automl.run_experiment(table_fqn=table_fqn, target_column=target_column, task_type=resolved)
                if res.get("feature_importance_fig") is not None:
                    audit["figures"].append({"type": "plotly", "fig": res["feature_importance_fig"]})
                lb_str = res["leaderboard"].drop(columns=["Artifact"], errors="ignore").to_string(index=False)
                best = res["best_model"]
                summary = (
                    f"AutoML Completed on `{table_fqn}` (target=`{target_column}`, task=`{res['task_type']}`)\n"
                    f"Best Model: {best.get('Model')} (Run ID: {best.get('Run ID')})\n"
                    f"Leaderboard:\n{lb_str}"
                )
                audit["automl_runs"].append(res)
                audit["logs"].append(f"[AUTOML] Best={best.get('Model')} on {table_fqn}.{target_column}")
                return summary
            except Exception as exc:
                err = f"AutoML Error: {exc}"
                audit["logs"].append(f"[AUTOML ERROR] {exc}")
                return err

        return [run_analysis_bundle, automl_tool], audit

    def _invoke_with_routed_model(
        self,
        routed_llm: Any,
        model_label: str,
        query: str,
        chat_history: Optional[List[Dict[str, Any]]],
        selected_layers: Optional[List[str]] = None,
        selected_tables: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        tools, audit = self._build_tools_and_audit()
        system_prompt = build_genie_system_prompt(
            self.lakehouse,
            selected_layers=selected_layers,
            selected_tables=selected_tables,
        )

        graph = create_react_agent(model=routed_llm, tools=tools, prompt=system_prompt)

        messages = []
        if chat_history:
            for msg in chat_history[-4:]:
                role = msg.get("role")
                content = msg.get("content", "")
                if role == "user":
                    messages.append(HumanMessage(content=content))
                elif role == "assistant":
                    messages.append(AIMessage(content=content))
        messages.append(HumanMessage(content=query))

        result = graph.invoke({"messages": messages}, config={"recursion_limit": 6})
        final_msg = result["messages"][-1]
        raw_content = getattr(final_msg, "content", "Analysis completed.")
        if isinstance(raw_content, list):
            summary = "\n\n".join(
                item.get("text", str(item)) if isinstance(item, dict) else str(item)
                for item in raw_content
            )
        elif isinstance(raw_content, dict):
            summary = raw_content.get("text", str(raw_content))
        else:
            summary = str(raw_content)

        return {"summary": summary, "audit": audit, "model_used": model_label}

    def run(
        self,
        query: str,
        chat_history: Optional[List[Dict[str, Any]]] = None,
        selected_layers: Optional[List[str]] = None,
        selected_tables: Optional[List[str]] = None,
    ) -> Dict[str, Any]:
        """Run single-pass LangGraph agent via OpenRouter low-latency routing with Gemini fallback."""
        start = time.time()
        try:
            candidates = get_routed_llm_candidates(
                task_type="copilot_reasoning",
                override_gemini_key=self.api_key,
                max_tokens=1500,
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

        last_err: Optional[Exception] = None
        for cand in candidates:
            label = f"{cand.provider}:{cand.model_name}"
            try:
                res = self._invoke_with_routed_model(
                    cand.llm,
                    label,
                    query,
                    chat_history,
                    selected_layers=selected_layers,
                    selected_tables=selected_tables,
                )
                self.model_name = label
                elapsed = round(time.time() - start, 2)
                audit = res["audit"]
                return {
                    "summary": res["summary"],
                    "sql_queries": audit["sql_queries"],
                    "python_steps": audit["python_steps"],
                    "automl_runs": audit["automl_runs"],
                    "kpis": audit["kpis"],
                    "figures": audit["figures"],
                    "logs": audit["logs"],
                    "execution_time": elapsed,
                    "model_used": res["model_used"],
                    "error": None,
                }
            except Exception as exc:
                last_err = exc
                # Automatically fall back to next OpenRouter or Gemini model on rate-limit, timeout, tool-calling, or 404 errors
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
        schema_context = self.lakehouse.get_schema_context_prompt(include_samples=True, sample_rows=2)
        sys_msg = (
            "You are Vektor Studio's Compute Canvas Code Generator.\n"
            f"Available DuckDB Data Vault tables:\n{schema_context}\n\n"
            "Rules:\n"
            f"- Output ONLY raw executable {'Python' if target_mode == 'python' else 'DuckDB SQL'} code with NO markdown fences (```) and NO prose.\n"
            "- In Python mode, `pd`, `np`, `px`, `go`, `load_table('schema.table')`, and `sql('SELECT ...')` are pre-loaded. Note that `load_table` and `sql` ALREADY return a `pandas.DataFrame`—never call `.to_pd()` or `.df()`. Assign any Plotly chart to `fig`.\n"
            "- In SQL mode, write valid DuckDB SQL querying bronze.*, silver.*, gold.*, or custom layer tables."
        )

        candidates = get_routed_llm_candidates(
            task_type="fast_codegen",
            override_gemini_key=self.api_key,
            max_tokens=1500,
        )

        last_err: Optional[Exception] = None
        for cand in candidates:
            try:
                resp = cand.llm.invoke([SystemMessage(content=sys_msg), HumanMessage(content=user_prompt)])
                raw = resp.content
                if isinstance(raw, list):
                    text = "\n".join(i.get("text", str(i)) if isinstance(i, dict) else str(i) for i in raw)
                else:
                    text = str(raw)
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
                continue

        if last_err:
            raise last_err
        return ""
