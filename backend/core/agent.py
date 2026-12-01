import time
import uuid
from typing import Any, Dict, List, Optional

from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_core.tools import tool
from langchain_google_genai import ChatGoogleGenerativeAI
from langgraph.prebuilt import create_react_agent

from core.automl import AutoMLTrainer
from core.lakehouse import LakehouseManager
from core.sandbox import SafePythonSandbox


DEFAULT_PRIMARY_MODEL = "gemini-2.5-flash"
FALLBACK_FLASH_MODEL = "gemini-3.1-flash-lite"


def build_genie_system_prompt(lakehouse: LakehouseManager) -> str:
    """Build strict zero-hallucination system prompt grounded with live Medallion catalog schemas."""
    schema_context = lakehouse.get_schema_context_prompt()

    return f"""You are **Vektor Co-Pilot**, an autonomous Data & Intelligence Analyst operating inside Vektor Studio's DuckDB Data Vault.

### DATA VAULT CATALOG (DuckDB Medallion Schemas):
{schema_context}

### AVAILABLE TOOLS:
1. `sql_query_tool(sql_query)`: Executes read-only DuckDB SQL across `bronze.*`, `silver.*`, and `gold.*` tables.
   - Use DuckDB SQL dialect (e.g., `STRFTIME(col, '%Y-%m')`, `DATE_TRUNC('month', col::TIMESTAMP)`, `ROUND(SUM(x), 2)`).
   - Always qualify table names with schema (`silver.sales_clean`, `gold.fact_sales`, etc.).
   - Query results are automatically assigned to `df` (already a `pandas.DataFrame`) inside the Python REPL.
2. `python_repl_tool(code)`: Executes Python inside an AST-guarded sandbox pre-loaded with `pd`, `np`, `scipy`, `stats`, `px`, `go`, `plt`, `load_table("schema.table")`, and `sql("SELECT ...")`.
   - `load_table(...)` and `sql(...)` ALREADY return a `pandas.DataFrame`. Never call `.to_pd()`, `.to_pandas()`, or `.df()` on them.
   - To render an interactive chart, build a Plotly figure and assign it to `fig` (e.g. `fig = px.bar(...)`). Do NOT call `fig.show()`.
3. `kpi_card_tool(label, value, delta)`: Publishes a structured KPI card that the user can pin to Live Pulse. Call this for headline metrics (e.g., Total Revenue, Profit Margin, Model R2).
4. `automl_tool(table_fqn, target_column, task_type)`: Runs an automated Scikit-learn training & comparison benchmark (Regression or Classification) on a Silver/Gold table and logs results to Model Foundry.

### STRICT ACCURACY & ENGINEERING GUARDRAILS:
1. **ZERO HALLUCINATION**: Every metric, sum, average, percentage, or record count in your final answer MUST come directly from `sql_query_tool`, `python_repl_tool`, or `automl_tool` output. Never invent or approximate numbers.
2. **SELF-CORRECTION LOOP**: If a SQL syntax error, column mismatch, or Python `KeyError` occurs, read the error traceback carefully, inspect the schema or run `DESCRIBE schema.table` / `df.columns.tolist()`, and immediately retry with corrected code.
3. **SECURITY**: Never attempt to import `os`, `sys`, `subprocess`, `requests`, or call `open()`, `eval()`, `exec()`. All analysis runs strictly in-memory or via DuckDB SQL.
4. **VISUALIZATION**: Whenever trends, rankings, distributions, or comparisons are requested—or add clarity—generate an interactive Plotly chart assigned to `fig` AND publish 1–3 concise KPI cards via `kpi_card_tool`.
5. **EXECUTIVE SUMMARY FORMAT**: End with a crisp, well-structured executive response covering:
   - **Key Takeaway** (1–2 sentences)
   - **Verified Metrics** (exact computed figures)
   - **Analytical Observations & Anomalies**
   - **Recommended Next Steps**
"""


class GenieAgent:
    """LangGraph ReAct multi-tool agent for AI/BI Genie with full audit logging and automatic model fallback."""

    def __init__(
        self,
        lakehouse: LakehouseManager,
        api_key: str,
        model_name: str = DEFAULT_PRIMARY_MODEL,
        temperature: float = 0.0,
    ):
        self.lakehouse = lakehouse
        self.api_key = api_key
        self.model_name = model_name
        self.temperature = temperature
        self.automl_trainer = AutoMLTrainer(lakehouse=lakehouse)

    def _create_llm(self, model_name: str) -> ChatGoogleGenerativeAI:
        return ChatGoogleGenerativeAI(
            model=model_name,
            google_api_key=self.api_key,
            temperature=self.temperature,
        )

    def _build_tools_and_audit(self):
        audit = {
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

        @tool
        def sql_query_tool(sql_query: str) -> str:
            """Execute a DuckDB SQL query against bronze, silver, or gold tables. Returns formatted results and binds output to `df` in Python."""
            try:
                res_df, status_msg = lakehouse.execute_sql(sql_query)
                if res_df is not None:
                    sandbox.namespace["df"] = res_df
                    preview = res_df.to_string(max_rows=25, max_cols=12)
                    out = f"{status_msg}\n{preview}"
                else:
                    out = status_msg
                audit["sql_queries"].append({"sql": sql_query.strip(), "output": out, "dataframe": res_df})
                audit["logs"].append(f"[SQL] {status_msg} | Query: {sql_query.strip()[:120]}")
                return out
            except Exception as exc:
                err = f"SQL Execution Error: {exc}\nHint: Verify DuckDB table names and column spellings using DESCRIBE schema.table."
                audit["sql_queries"].append({"sql": sql_query.strip(), "output": err, "dataframe": None})
                audit["logs"].append(f"[SQL ERROR] {exc}")
                return err

        @tool
        def python_repl_tool(code: str) -> str:
            """Execute Python/Pandas/SciPy/Plotly code in an AST-guarded sandbox. Assign Plotly figures to `fig`."""
            res = sandbox.execute_detailed(code)
            audit["python_steps"].append({
                "code": code.strip(),
                "output": res.output_text,
                "blocked": res.blocked,
                "error": res.error,
            })
            if res.figures:
                audit["figures"].extend(res.figures)
            status = "BLOCKED" if res.blocked else ("ERROR" if res.error else "OK")
            audit["logs"].append(f"[PYTHON {status}] Executed {len(code.splitlines())} lines.")
            return res.output_text

        @tool
        def kpi_card_tool(label: str, value: str, delta: str = "") -> str:
            """Publish a verified KPI metric card for display and dashboard pinning."""
            kpi = {
                "id": f"kpi_{uuid.uuid4().hex[:8]}",
                "label": label,
                "value": value,
                "delta": delta,
            }
            audit["kpis"].append(kpi)
            audit["logs"].append(f"[KPI] {label}: {value} ({delta})")
            return f"KPI card published: {label} = {value}"

        @tool
        def automl_tool(table_fqn: str, target_column: str, task_type: str = "") -> str:
            """Train and compare Scikit-learn models on a lakehouse table for the given target_column. Optional task_type: 'regression' or 'classification'."""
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

        return [sql_query_tool, python_repl_tool, kpi_card_tool, automl_tool], audit

    def _invoke_with_model(self, model_name: str, query: str, chat_history: Optional[List[Dict[str, Any]]]) -> Dict[str, Any]:
        tools, audit = self._build_tools_and_audit()
        llm = self._create_llm(model_name)
        system_prompt = build_genie_system_prompt(self.lakehouse)

        graph = create_react_agent(model=llm, tools=tools, prompt=system_prompt)

        messages = []
        if chat_history:
            for msg in chat_history[-6:]:
                role = msg.get("role")
                content = msg.get("content", "")
                if role == "user":
                    messages.append(HumanMessage(content=content))
                elif role == "assistant":
                    messages.append(AIMessage(content=content))
        messages.append(HumanMessage(content=query))

        result = graph.invoke({"messages": messages}, config={"recursion_limit": 14})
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

        return {"summary": summary, "audit": audit, "model_used": model_name}

    def run(self, query: str, chat_history: Optional[List[Dict[str, Any]]] = None) -> Dict[str, Any]:
        """Run the LangGraph ReAct agent with automatic fallback if primary model is unavailable."""
        start = time.time()
        models_to_try = [self.model_name]
        if self.model_name != FALLBACK_FLASH_MODEL:
            models_to_try.append(FALLBACK_FLASH_MODEL)

        last_err = None
        for candidate in models_to_try:
            try:
                res = self._invoke_with_model(candidate, query, chat_history)
                self.model_name = candidate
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
                err_str = str(exc)
                if ("NOT_FOUND" in err_str or "404" in err_str) and candidate != models_to_try[-1]:
                    continue
                break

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
        """Generate executable Python or DuckDB SQL code for the Polyglot Notebook AI Assistant cell."""
        schema_context = self.lakehouse.get_schema_context_prompt()
        sys_msg = (
            "You are Vektor Studio's Compute Canvas Code Generator.\n"
            f"Available DuckDB Data Vault tables:\n{schema_context}\n\n"
            "Rules:\n"
            f"- Output ONLY raw executable {'Python' if target_mode == 'python' else 'DuckDB SQL'} code with NO markdown fences (```) and NO prose.\n"
            "- In Python mode, `pd`, `np`, `px`, `go`, `load_table('schema.table')`, and `sql('SELECT ...')` are pre-loaded. Note that `load_table` and `sql` ALREADY return a `pandas.DataFrame`—never call `.to_pd()` or `.df()`. Assign any Plotly chart to `fig`.\n"
            "- In SQL mode, write valid DuckDB SQL querying bronze.*, silver.*, or gold.* tables."
        )

        models_to_try = [self.model_name]
        if self.model_name != FALLBACK_FLASH_MODEL:
            models_to_try.append(FALLBACK_FLASH_MODEL)

        for candidate in models_to_try:
            try:
                llm = self._create_llm(candidate)
                resp = llm.invoke([SystemMessage(content=sys_msg), HumanMessage(content=user_prompt)])
                raw = resp.content
                if isinstance(raw, list):
                    text = "\n".join(i.get("text", str(i)) if isinstance(i, dict) else str(i) for i in raw)
                else:
                    text = str(raw)
                # Strip accidental markdown code fences if present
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
                if ("NOT_FOUND" in str(exc) or "404" in str(exc)) and candidate != models_to_try[-1]:
                    continue
                raise
        return ""
