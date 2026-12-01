import json
import os
import threading
import time
import uuid
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()

from auth import get_current_user_id, resolve_gemini_key
from bi_engine import (
    CHART_TYPES,
    apply_slicers,
    build_chart_json,
    compute_agg,
    detect_column_roles,
    format_metric,
    load_selected_tables,
)
from core.agent import GenieAgent
from core.automl import AutoMLTrainer
from core.lakehouse import get_user_lakehouse, read_uploaded_file, sanitize_identifier
from core.sandbox import SafePythonSandbox
from db import metadata_store
from demo_seed import seed_enterprise_demo

app = FastAPI(
    title="Vektor Studio API",
    description="Multi-Tenant Data Intelligence & Medallion Lakehouse Engine",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_origin_regex=r"https://.*\.vercel\.app",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Per-(user_id, session_id) shared notebook kernel namespaces
_NB_LOCK = threading.RLock()
_NB_KERNELS: Dict[str, Dict[str, Any]] = {}


def _get_nb_namespace(user_id: str, session_id: str) -> Dict[str, Any]:
    key = f"{user_id}:{session_id}"
    with _NB_LOCK:
        if key not in _NB_KERNELS:
            _NB_KERNELS[key] = {}
        return _NB_KERNELS[key]


def _serialize_figures(figures: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    serialized = []
    for item in figures:
        if item.get("type") == "plotly" and item.get("fig") is not None:
            serialized.append({
                "type": "plotly",
                "figure_json": json.loads(item["fig"].to_json()),
            })
    return serialized


# ==========================================
# PYDANTIC SCHEMAS
# ==========================================

class PromoteRequest(BaseModel):
    target_stage: str = Field(default="silver", pattern="^(silver|gold)$")
    target_table_name: Optional[str] = None
    drop_duplicates: bool = True
    impute_nulls: bool = True
    flag_outliers: bool = True
    cast_dates: bool = True
    sql_query: Optional[str] = None


class CopilotChatRequest(BaseModel):
    query: str
    chat_history: Optional[List[Dict[str, str]]] = None


class NotebookExecuteRequest(BaseModel):
    cell_type: str = Field(default="python", pattern="^(python|sql)$")
    code: str
    session_id: str = "default"


class NotebookAIGenerateRequest(BaseModel):
    prompt: str
    target_mode: str = Field(default="python", pattern="^(python|sql)$")


class BIQueryRequest(BaseModel):
    tables: List[str]
    slicers: Dict[str, Any] = Field(default_factory=dict)
    kpis: List[Dict[str, Any]] = Field(default_factory=list)
    charts: List[Dict[str, Any]] = Field(default_factory=list)


class AutoMLTrainRequest(BaseModel):
    table_fqn: str
    target_column: str
    task_type: Optional[str] = None
    test_size: float = Field(default=0.2, ge=0.1, le=0.4)


class WorkflowStep(BaseModel):
    name: str
    type: str = Field(pattern="^(INGEST_BRONZE|SILVER_CLEAN|GOLD_SQL|ANOMALY_ALERT)$")
    config: Dict[str, Any] = Field(default_factory=dict)


class WorkflowRunRequest(BaseModel):
    pipeline_name: str = "Medallion_ETL_Pipeline"
    steps: List[WorkflowStep]


# ==========================================
# ENDPOINTS
# ==========================================

@app.get("/api/health")
async def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "vektor-studio-backend",
        "metadata_mode": metadata_store.mode,
        "supported_chart_types": CHART_TYPES,
    }


@app.get("/api/datasets")
async def list_datasets(
    table: Optional[str] = None,
    limit: int = 50,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    catalog = lh.list_catalog()
    lineage = json.loads(lh.get_lineage_records().to_json(orient="records", date_format="iso"))

    response: Dict[str, Any] = {
        "user_id": user_id,
        "catalog": catalog,
        "lineage": lineage,
        "registry": metadata_store.list_datasets(user_id),
    }

    if table and "." in table:
        schema, tbl = table.split(".", 1)
        try:
            preview_df = lh.get_table_df(schema, tbl, limit=limit)
            profile_df = lh.profile_table(schema, tbl)
            col_lin_df = lh.get_column_lineage(table)
            response["selected"] = {
                "fqn": table,
                "preview": json.loads(preview_df.to_json(orient="records", date_format="iso")),
                "profiling": json.loads(profile_df.to_json(orient="records")),
                "column_lineage": json.loads(col_lin_df.to_json(orient="records")),
            }
        except Exception as exc:
            raise HTTPException(status_code=404, detail=f"Table '{table}' not found: {exc}")

    return response


@app.post("/api/datasets/upload")
async def upload_dataset(
    file: UploadFile = File(...),
    table_name: Optional[str] = Form(default=None),
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    fname = file.filename or "uploaded.csv"
    try:
        df = read_uploaded_file(file.file, filename=fname)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse uploaded file: {exc}")

    target_tbl = table_name or (sanitize_identifier(fname) + "_raw")
    res = lh.ingest_to_bronze(df, table_name=target_tbl, source_file=fname)
    metadata_store.record_dataset(
        user_id=user_id,
        table_name=res["fqn"],
        medallion_stage="bronze",
        row_count=res["rows"],
        storage_path=lh.db_path,
    )
    return {"status": "ingested", **res}


@app.post("/api/datasets/demo")
async def load_demo_datasets(
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    summary = seed_enterprise_demo(lh)
    catalog = lh.list_catalog()
    for stage in ("bronze", "silver", "gold"):
        for item in catalog[stage]:
            metadata_store.record_dataset(
                user_id=user_id,
                table_name=item["fqn"],
                medallion_stage=stage,
                row_count=item["rows"],
                storage_path=lh.db_path,
            )
    return {"user_id": user_id, **summary, "catalog": catalog}


@app.post("/api/datasets/{table_name}/promote")
async def promote_dataset(
    table_name: str,
    req: PromoteRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    try:
        if req.target_stage == "silver":
            bronze_fqn = table_name if table_name.startswith("bronze.") else f"bronze.{table_name}"
            res = lh.promote_to_silver(
                bronze_table=bronze_fqn,
                silver_table=req.target_table_name,
                drop_duplicates=req.drop_duplicates,
                impute_nulls=req.impute_nulls,
                flag_outliers=req.flag_outliers,
                cast_dates=req.cast_dates,
            )
            metadata_store.record_dataset(user_id, res["target"], "silver", res["rows"], lh.db_path)
            return {"status": "promoted_to_silver", **res}

        # Gold promotion
        silver_fqn = table_name if "." in table_name else f"silver.{table_name}"
        if req.sql_query:
            gold_name = req.target_table_name or f"gold_{sanitize_identifier(table_name)}"
            res = lh.create_gold_from_sql(
                gold_table=gold_name,
                sql_query=req.sql_query,
                source_fqn=silver_fqn,
                description="API Gold SQL Materialization",
            )
            metadata_store.record_dataset(user_id, res["target"], "gold", res["rows"], lh.db_path)
            return {"status": "materialized_gold", "tables": [res]}
        else:
            outs = lh.auto_build_gold_star_schema(silver_fqn)
            for o in outs:
                metadata_store.record_dataset(user_id, o["target"], "gold", o["rows"], lh.db_path)
            return {"status": "materialized_gold", "tables": outs}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.post("/api/copilot/chat")
async def copilot_chat(
    req: CopilotChatRequest,
    user_id: str = Depends(get_current_user_id),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    api_key, key_mode, remaining = resolve_gemini_key(user_id, x_gemini_api_key)
    lh = get_user_lakehouse(user_id)
    agent = GenieAgent(lakehouse=lh, api_key=api_key)
    res = agent.run(req.query, chat_history=req.chat_history)

    sql_clean = [
        {"sql": q["sql"], "output": q["output"]}
        for q in res.get("sql_queries", [])
    ]

    return {
        "summary": res["summary"],
        "kpis": res.get("kpis", []),
        "figures": _serialize_figures(res.get("figures", [])),
        "sql_queries": sql_clean,
        "python_steps": res.get("python_steps", []),
        "logs": res.get("logs", []),
        "execution_time": res.get("execution_time", 0.0),
        "model_used": res.get("model_used"),
        "key_mode": key_mode,
        "remaining_demo_quota": remaining,
        "error": res.get("error"),
    }


@app.post("/api/notebook/execute")
async def notebook_execute(
    req: NotebookExecuteRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    ns = _get_nb_namespace(user_id, req.session_id)
    sandbox = SafePythonSandbox(lakehouse=lh, shared_namespace=ns)

    if req.cell_type == "sql":
        t0 = time.perf_counter()
        try:
            df, status_msg = lh.execute_sql(req.code)
            if df is not None:
                ns["df"] = df
                ns["last_sql_df"] = df
                records = json.loads(df.head(200).to_json(orient="records", date_format="iso"))
                cols = df.columns.tolist()
            else:
                records, cols = [], []
            return {
                "output_text": status_msg,
                "dataframe_records": records,
                "columns": cols,
                "figures": [],
                "error": None,
                "blocked": False,
                "duration_ms": int((time.perf_counter() - t0) * 1000),
            }
        except Exception as exc:
            return {
                "output_text": "",
                "dataframe_records": [],
                "columns": [],
                "figures": [],
                "error": str(exc),
                "blocked": False,
                "duration_ms": int((time.perf_counter() - t0) * 1000),
            }

    res = sandbox.execute_detailed(req.code)
    records = json.loads(res.dataframe.head(200).to_json(orient="records", date_format="iso")) if res.dataframe is not None else []
    cols = res.dataframe.columns.tolist() if res.dataframe is not None else []
    return {
        "output_text": res.output_text,
        "dataframe_records": records,
        "columns": cols,
        "figures": _serialize_figures(res.figures),
        "error": res.error,
        "blocked": res.blocked,
        "duration_ms": res.duration_ms,
    }


@app.post("/api/notebook/ai-generate")
async def notebook_ai_generate(
    req: NotebookAIGenerateRequest,
    user_id: str = Depends(get_current_user_id),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    api_key, key_mode, remaining = resolve_gemini_key(user_id, x_gemini_api_key)
    lh = get_user_lakehouse(user_id)
    agent = GenieAgent(lakehouse=lh, api_key=api_key)
    code = agent.generate_notebook_code(req.prompt, target_mode=req.target_mode)
    return {
        "code": code,
        "target_mode": req.target_mode,
        "key_mode": key_mode,
        "remaining_demo_quota": remaining,
    }


@app.post("/api/bi/query")
async def bi_query(
    req: BIQueryRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    raw_df = load_selected_tables(lh, req.tables)
    if raw_df.empty:
        raise HTTPException(status_code=404, detail="Selected table(s) returned no rows.")

    cat_cols, date_cols, num_cols = detect_column_roles(raw_df)
    filtered_df = apply_slicers(raw_df, req.slicers)

    kpi_results = []
    for k in req.kpis:
        meas = k.get("measure")
        agg = k.get("agg", "SUM")
        fmt = k.get("fmt", "Number (1,234)")
        val = compute_agg(filtered_df[meas], agg) if meas in filtered_df.columns else 0.0
        kpi_results.append({
            "id": k.get("id"),
            "title": k.get("title", meas),
            "raw_value": val,
            "formatted_value": format_metric(val, fmt),
        })

    chart_results = [build_chart_json(filtered_df, c) for c in req.charts]

    # Provide slicer domain options so frontend controls stay synchronized
    slicer_meta = {
        "categorical": {c: sorted(raw_df[c].dropna().astype(str).unique().tolist()) for c in cat_cols[:5]},
        "date_cols": date_cols,
        "numeric_bounds": {
            n: [float(raw_df[n].min()), float(raw_df[n].max())]
            for n in num_cols[:4] if raw_df[n].notna().any()
        },
    }

    return {
        "total_rows": len(raw_df),
        "filtered_rows": len(filtered_df),
        "slicer_meta": slicer_meta,
        "kpis": kpi_results,
        "charts": chart_results,
    }


@app.post("/api/automl/train")
async def automl_train(
    req: AutoMLTrainRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    trainer = AutoMLTrainer(lakehouse=lh)
    try:
        res = trainer.run_experiment(
            table_fqn=req.table_fqn,
            target_column=req.target_column,
            task_type=req.task_type,
            test_size=req.test_size,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    best = res["best_model"]
    metrics_dict = {k: v for k, v in best.items() if k not in ("Run ID", "Model", "Task", "Artifact")}
    metadata_store.record_automl_run(
        user_id=user_id,
        target_col=req.target_column,
        best_model=best.get("Model", ""),
        metrics=metrics_dict,
    )

    fi_json = json.loads(res["feature_importance_fig"].to_json()) if res.get("feature_importance_fig") is not None else None
    lb_records = json.loads(res["leaderboard"].drop(columns=["Artifact"], errors="ignore").to_json(orient="records"))

    return {
        "table": res["table"],
        "target": res["target"],
        "task_type": res["task_type"],
        "train_rows": res["train_rows"],
        "test_rows": res["test_rows"],
        "best_model": {k: v for k, v in best.items() if k != "Artifact"},
        "leaderboard": lb_records,
        "feature_importance_figure_json": fi_json,
    }


@app.get("/api/automl/runs")
async def automl_runs(
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    df = lh.get_automl_experiments()
    records = json.loads(df.to_json(orient="records", date_format="iso")) if not df.empty else []
    return {"user_id": user_id, "runs": records}


@app.get("/api/workflows/run")
async def list_workflow_runs(
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    df = lh.get_workflow_runs()
    records = json.loads(df.to_json(orient="records", date_format="iso")) if not df.empty else []
    return {"user_id": user_id, "runs": records}


@app.post("/api/workflows/run")
async def execute_workflow(
    req: WorkflowRunRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    lh = get_user_lakehouse(user_id)
    run_id = f"wf_{uuid.uuid4().hex[:8]}"
    t0 = time.time()
    logs = [f"[{req.pipeline_name}] Started {run_id}"]
    step_results: List[Dict[str, Any]] = []
    overall_status = "SUCCEEDED"

    for idx, step in enumerate(req.steps, start=1):
        cfg = step.config
        try:
            if step.type == "INGEST_BRONZE":
                s, t = cfg.get("source_table", "bronze.sales_raw").split(".", 1)
                lh.get_table_df(s, t, limit=1)
                msg = f"Verified `{s}.{t}`"
                status_val = "SUCCEEDED"
            elif step.type == "SILVER_CLEAN":
                res = lh.promote_to_silver(cfg.get("source_table", "bronze.sales_raw"), silver_table=cfg.get("target_table"))
                msg = f"Promoted `{res['target']}` ({res['quality_after']}% audit)"
                status_val = "SUCCEEDED"
            elif step.type == "GOLD_SQL":
                res = lh.create_gold_from_sql(
                    gold_table=cfg.get("target_table", "gold_summary"),
                    sql_query=cfg.get("sql", "SELECT 1"),
                    source_fqn="silver",
                    description=f"Workflow {req.pipeline_name}",
                )
                msg = f"Materialized `{res['target']}` ({res['rows']} rows)"
                status_val = "SUCCEEDED"
            elif step.type == "ANOMALY_ALERT":
                res_df, _ = lh.execute_sql(cfg.get("sql_condition", "SELECT 0"))
                cnt = int(res_df.iloc[0, 0]) if res_df is not None and not res_df.empty else 0
                th = int(cfg.get("threshold", 1))
                status_val = "ALERT" if cnt >= th else "SUCCEEDED"
                msg = f"Detected {cnt} anomalous records (threshold={th})"
            else:
                status_val = "SUCCEEDED"
                msg = "No-op"
            step_results.append({"name": step.name, "type": step.type, "status": status_val, "message": msg})
            logs.append(f"  [Stage {idx} {status_val}] {msg}")
        except Exception as exc:
            overall_status = "FAILED"
            err_msg = f"Stage {idx} FAILED: {exc}"
            step_results.append({"name": step.name, "type": step.type, "status": "FAILED", "message": err_msg})
            logs.append(f"  [ERROR] {err_msg}")
            break

    duration = round(time.time() - t0, 2)
    logs.append(f"[{req.pipeline_name}] Finished status={overall_status} in {duration}s")
    lh.log_workflow_run(
        run_id=run_id,
        pipeline_name=req.pipeline_name,
        status=overall_status,
        steps=step_results,
        logs="\n".join(logs),
        duration_sec=duration,
    )

    return {
        "run_id": run_id,
        "pipeline_name": req.pipeline_name,
        "status": overall_status,
        "duration_sec": duration,
        "steps": step_results,
        "logs": "\n".join(logs),
    }
