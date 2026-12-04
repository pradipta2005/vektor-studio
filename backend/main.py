import asyncio
import io
import json
import os
import threading
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from typing import Any, Callable, Dict, List, Optional, Union

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

load_dotenv()

from auth import get_current_user_id, resolve_gemini_key
from db import SupabasePersistenceError, metadata_store

app = FastAPI(
    title="Quarry API",
    description="Precision Data Lakehouse & Autonomous Analytics Workbench",
    version="2.0.0",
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


@app.exception_handler(SupabasePersistenceError)
async def supabase_persistence_exception_handler(
    _request: Request,
    exc: SupabasePersistenceError,
) -> JSONResponse:
    return JSONResponse(status_code=500, content={"detail": str(exc)})

# Per-(user_id, project_id, session_id) shared notebook kernel namespaces
_NB_LOCK = threading.RLock()
_NB_KERNELS: Dict[str, Dict[str, Any]] = {}


def _get_nb_namespace(user_id: str, project_id: str, session_id: str) -> Dict[str, Any]:
    key = f"{user_id}:{project_id}:{session_id}"
    with _NB_LOCK:
        if key not in _NB_KERNELS:
            _NB_KERNELS[key] = {}
        return _NB_KERNELS[key]


def _clear_project_nb_namespaces(user_id: str, project_id: str) -> None:
    prefix = f"{user_id}:{project_id}:"
    with _NB_LOCK:
        for k in [key for key in _NB_KERNELS if key.startswith(prefix)]:
            _NB_KERNELS.pop(k, None)


def _serialize_figures(figures: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    serialized = []
    for item in figures:
        if item.get("type") == "plotly":
            if item.get("figure_json") is not None:
                serialized.append({"type": "plotly", "figure_json": item["figure_json"]})
            elif item.get("fig") is not None:
                serialized.append({
                    "type": "plotly",
                    "figure_json": json.loads(item["fig"].to_json()),
                })
    return serialized


_SYNCED_LAYERS_CACHE: set = set()


def _sync_user_layers(user_id: str, project_id: str, lh: Any, force: bool = False) -> List[Dict[str, Any]]:
    """Sync persisted custom layers for (user_id, project_id) into DuckDB once per session/mutation."""
    key = (str(user_id), str(project_id))
    if not force and key in _SYNCED_LAYERS_CACHE:
        return lh.list_layers()

    persisted = metadata_store.list_custom_layers(user_id, project_id=project_id)
    existing = {l["layer_name"] for l in lh.list_layers()}
    for item in persisted:
        lname = (item.get("layer_name") or "").strip().lower()
        if lname and lname not in existing:
            try:
                lh.register_layer(
                    layer_name=lname,
                    layer_order=item.get("layer_order"),
                    description=item.get("description") or "",
                )
            except Exception:
                pass
    _SYNCED_LAYERS_CACHE.add(key)
    return lh.list_layers()


def _get_hydrated_lakehouse(user_id: str, project_id: str) -> Any:
    """Return the project's DuckDB lakehouse, skipping Supabase calls when already in `_HYDRATED_WORKSPACES`."""
    from core.lakehouse import (
        get_user_lakehouse,
        hydrate_project_workspace,
        is_workspace_hydrated,
    )

    lh = get_user_lakehouse(user_id, project_id)
    if not is_workspace_hydrated(user_id, project_id) and not getattr(lh, "_hydrated", False):
        summary = hydrate_project_workspace(user_id, project_id, metadata_store)
        setattr(lh, "_last_hydration", summary)
        _SYNCED_LAYERS_CACHE.add((str(user_id), str(project_id)))
    return lh


def _invalidate_workspace_cache(user_id: str, project_id: str) -> None:
    from core.lakehouse import invalidate_workspace_cache

    invalidate_workspace_cache(user_id, project_id)


async def get_active_project_id(
    user_id: str = Depends(get_current_user_id),
    x_project_id: Optional[str] = Header(default=None, alias="X-Project-Id"),
    project_id: Optional[str] = Query(default=None),
) -> str:
    """Resolve active project_id from X-Project-Id header or query param, auto-creating Default Workspace if needed."""
    return metadata_store.resolve_project_id(user_id, x_project_id or project_id)


# ==========================================
# PYDANTIC SCHEMAS
# ==========================================

class ProjectCreateRequest(BaseModel):
    name: str
    description: str = ""


class ProjectUpdateRequest(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None


class ProfileUpdateRequest(BaseModel):
    full_name: str = ""
    role_title: str = ""
    organization: str = ""
    bio: str = ""
    avatar_url: str = ""


class CustomLayerRequest(BaseModel):
    layer_name: str
    layer_order: Optional[int] = Field(default=None, ge=1, le=50)
    description: str = ""


class TransformDatasetRequest(BaseModel):
    target_layer: str
    target_table_name: Optional[str] = None
    selected_transformations: List[Union[str, Dict[str, Any]]] = Field(default_factory=list)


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
    conversation_id: Optional[str] = None
    project_id: Optional[str] = None
    chat_history: Optional[List[Dict[str, str]]] = None
    selected_layers: Optional[List[str]] = None
    selected_tables: Optional[List[str]] = None


class DashboardSaveRequest(BaseModel):
    id: Optional[str] = None
    title: str
    config_json: Dict[str, Any] = Field(default_factory=dict)


class WorkflowSaveRequest(BaseModel):
    id: Optional[str] = None
    name: str
    steps: Optional[List[Dict[str, Any]]] = None
    steps_json: Optional[List[Dict[str, Any]]] = None


class NotebookExecuteRequest(BaseModel):
    cell_type: str = Field(default="python", pattern="^(python|sql)$")
    code: str
    session_id: str = "default"


class NotebookSaveRequest(BaseModel):
    id: Optional[str] = None
    title: str
    cells_json: List[Dict[str, Any]] = Field(default_factory=list)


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
    type: str = Field(pattern="^(INGEST_BRONZE|SILVER_CLEAN|GOLD_SQL|CUSTOM_TRANSFORM|ANOMALY_ALERT)$")
    config: Dict[str, Any] = Field(default_factory=dict)


class WorkflowRunRequest(BaseModel):
    pipeline_name: str = "Medallion_ETL_Pipeline"
    steps: List[WorkflowStep]


# ==========================================
# HEALTH & ACCOUNT PROFILE
# ==========================================

@app.api_route("/api/ping", methods=["GET", "HEAD"])
async def ping() -> Dict[str, str]:
    """Lightweight uptime probe for cron-job.org (zero DB, DuckDB, or LLM overhead)."""
    return {"status": "ok"}


@app.get("/api/health")
async def health_check() -> Dict[str, Any]:
    from bi_engine import CHART_TYPES

    return {
        "status": "ok",
        "service": "vektor-studio-backend",
        "metadata_mode": metadata_store.mode,
        "supported_chart_types": CHART_TYPES,
        "router_configured": bool(os.getenv("OPENROUTER_API_KEY") or os.getenv("GEMINI_API_KEY")),
    }


@app.get("/api/account/profile")
async def get_account_profile(
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    return {"user_id": user_id, "profile": metadata_store.get_profile(user_id)}


@app.put("/api/account/profile")
async def update_account_profile(
    req: ProfileUpdateRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    profile = metadata_store.upsert_profile(
        user_id=user_id,
        full_name=req.full_name,
        role_title=req.role_title,
        organization=req.organization,
        bio=req.bio,
        avatar_url=req.avatar_url,
    )
    return {"status": "saved", "profile": profile}


# ==========================================
# PROJECT MANAGEMENT & CASCADING DELETION
# ==========================================

@app.get("/api/projects")
async def list_projects(
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    projects = metadata_store.list_projects(user_id)
    return {"user_id": user_id, "projects": projects}


@app.post("/api/projects")
async def create_project(
    req: ProjectCreateRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    project = metadata_store.create_project(
        user_id=user_id,
        name=req.name,
        description=req.description,
    )
    # Initialize isolated DuckDB file cleanly
    from core.lakehouse import get_user_lakehouse

    get_user_lakehouse(user_id, project["id"])
    return {"status": "created", "project": project}


@app.put("/api/projects/{project_id}")
async def update_project(
    project_id: str,
    req: ProjectUpdateRequest,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    updated = metadata_store.update_project(
        user_id=user_id,
        project_id=project_id,
        name=req.name,
        description=req.description,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Project '{project_id}' not found.")
    return {"status": "updated", "project": updated}


@app.delete("/api/projects/{project_id}")
async def delete_project(
    project_id: str,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    _clear_project_nb_namespaces(user_id, project_id)
    _SYNCED_LAYERS_CACHE.discard((str(user_id), str(project_id)))
    _invalidate_workspace_cache(user_id, project_id)
    from core.lakehouse import close_and_delete_project_lakehouse

    duckdb_removed = close_and_delete_project_lakehouse(user_id, project_id)
    cleanup = metadata_store.delete_project(user_id=user_id, project_id=project_id)
    return {
        "status": "deleted",
        "project_id": project_id,
        "duckdb_removed": duckdb_removed,
        "storage_objects_deleted": cleanup.get("storage_objects_deleted", []),
    }


@app.get("/api/projects/{project_id}/overview")
async def get_project_overview(
    project_id: str,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    pid = metadata_store.resolve_project_id(user_id, project_id)
    project = metadata_store.get_project(user_id, pid)
    lh = _get_hydrated_lakehouse(user_id, pid)
    layers = _sync_user_layers(user_id, pid, lh)
    catalog = lh.list_catalog()
    datasets = metadata_store.list_datasets(user_id, project_id=pid)
    conversations = metadata_store.list_conversations(user_id, project_id=pid, include_stats=True)
    dashboards = metadata_store.list_dashboards(user_id, project_id=pid)
    notebooks = metadata_store.list_notebooks(user_id, project_id=pid)
    automl_runs_list = metadata_store.list_automl_runs(user_id, project_id=pid)
    workflows = metadata_store.list_workflows(user_id, project_id=pid)
    custom_layers = metadata_store.list_custom_layers(user_id, project_id=pid)
    total_messages = sum(int(c.get("message_count") or 0) for c in conversations)

    return {
        "user_id": user_id,
        "project_id": pid,
        "project": project,
        "hydration": getattr(lh, "_last_hydration", None),
        "telemetry": {
            "datasets_count": len(datasets),
            "conversations_count": len(conversations),
            "messages_count": total_messages,
            "dashboards_count": len(dashboards),
            "notebooks_count": len(notebooks),
            "automl_runs_count": len(automl_runs_list),
            "workflows_count": len(workflows),
            "custom_layers_count": len(custom_layers),
        },
        "conversations": conversations[:10],
        "dashboards": dashboards[:10],
        "datasets": datasets,
        "layers": layers,
        "catalog": catalog,
        "notebooks": notebooks[:10],
        "automl_runs": automl_runs_list[:10],
        "workflows": workflows[:10],
    }


# ==========================================
# CUSTOM LAYERS & DATASETS (PROJECT-SCOPED)
# ==========================================

@app.get("/api/layers")
async def get_layers(
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    layers = _sync_user_layers(user_id, project_id, lh)
    return {"user_id": user_id, "project_id": project_id, "layers": layers}


@app.post("/api/layers")
async def create_layer(
    req: CustomLayerRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    _sync_user_layers(user_id, project_id, lh)
    try:
        layer_meta = lh.register_layer(
            layer_name=req.layer_name,
            layer_order=req.layer_order,
            description=req.description,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    persisted = metadata_store.create_custom_layer(
        user_id=user_id,
        layer_name=layer_meta["layer_name"],
        layer_order=layer_meta["layer_order"],
        description=layer_meta["description"],
        project_id=project_id,
    )
    _SYNCED_LAYERS_CACHE.discard((str(user_id), str(project_id)))
    _invalidate_workspace_cache(user_id, project_id)
    return {
        "status": "created",
        "project_id": project_id,
        "layer": {**layer_meta, "id": persisted.get("id")},
        "layers": lh.list_layers(),
    }


@app.get("/api/datasets")
async def list_datasets(
    table: Optional[str] = None,
    limit: int = 50,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    layers = _sync_user_layers(user_id, project_id, lh)
    catalog = lh.list_catalog()
    lineage = json.loads(lh.get_lineage_records().to_json(orient="records", date_format="iso"))

    response: Dict[str, Any] = {
        "user_id": user_id,
        "project_id": project_id,
        "layers": layers,
        "catalog": catalog,
        "lineage": lineage,
        "registry": metadata_store.list_datasets(user_id, project_id=project_id),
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
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    from core.lakehouse import read_uploaded_file, sanitize_identifier

    lh = _get_hydrated_lakehouse(user_id, project_id)
    fname = file.filename or "uploaded.csv"
    raw_bytes = await file.read()
    try:
        df = read_uploaded_file(io.BytesIO(raw_bytes), filename=fname)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"Failed to parse uploaded file: {exc}")

    storage_obj = metadata_store.upload_raw_object(
        user_id=user_id,
        filename=fname,
        raw_bytes=raw_bytes,
        content_type=file.content_type or "application/octet-stream",
        project_id=project_id,
    )

    target_tbl = table_name or (sanitize_identifier(fname) + "_raw")
    res = lh.ingest_to_bronze(df, table_name=target_tbl, source_file=fname)
    metadata_store.record_dataset(
        user_id=user_id,
        table_name=res["fqn"],
        medallion_stage="bronze",
        row_count=res["rows"],
        storage_path=storage_obj or lh.db_path,
        parent_table=None,
        layer_order=1,
        layer_name="bronze",
        transformations_applied=[],
        project_id=project_id,
    )
    _invalidate_workspace_cache(user_id, project_id)
    return {"status": "ingested", "project_id": project_id, **res}


@app.post("/api/datasets/demo")
async def load_demo_datasets(
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    from demo_seed import seed_enterprise_demo

    lh = _get_hydrated_lakehouse(user_id, project_id)
    layers = _sync_user_layers(user_id, project_id, lh)
    summary = seed_enterprise_demo(lh)
    catalog = lh.list_catalog()
    for stage, items in catalog.items():
        for item in items:
            src = item.get("source_fqn") or ""
            parent_tbl = src if "." in str(src) and not str(src).startswith("file://") else None
            metadata_store.record_dataset(
                user_id=user_id,
                table_name=item["fqn"],
                medallion_stage=stage,
                row_count=item["rows"],
                storage_path=lh.db_path,
                parent_table=parent_tbl,
                layer_order=item.get("layer_order") or lh.get_layer_order(stage),
                layer_name=stage,
                transformations_applied=item.get("transformations_applied") or [{"id": "demo_seed", "description": "Seeded Enterprise Demo"}],
                project_id=project_id,
            )
    _invalidate_workspace_cache(user_id, project_id)
    return {"user_id": user_id, "project_id": project_id, **summary, "layers": layers, "catalog": catalog}


@app.get("/api/datasets/{table_name}/recommend-transformations")
async def recommend_dataset_transformations(
    table_name: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    _sync_user_layers(user_id, project_id, lh)
    try:
        return lh.recommend_transformations(table_name)
    except Exception as exc:
        raise HTTPException(status_code=404, detail=f"Failed to profile dataset '{table_name}': {exc}")


@app.post("/api/datasets/{table_name}/transform")
async def transform_dataset_endpoint(
    table_name: str,
    req: TransformDatasetRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    existing_layers = {l["layer_name"] for l in _sync_user_layers(user_id, project_id, lh)}
    try:
        res = lh.transform_dataset(
            source_table=table_name,
            target_layer=req.target_layer,
            target_table_name=req.target_table_name,
            selected_transformations=req.selected_transformations,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    if res["layer_name"] not in existing_layers:
        metadata_store.create_custom_layer(
            user_id=user_id,
            layer_name=res["layer_name"],
            layer_order=res["layer_order"],
            project_id=project_id,
        )

    metadata_store.record_dataset(
        user_id=user_id,
        table_name=res["target"],
        medallion_stage=res["layer_name"],
        row_count=res["rows"],
        storage_path=lh.db_path,
        parent_table=res["source"],
        layer_order=res["layer_order"],
        layer_name=res["layer_name"],
        transformations_applied=res["transformations_applied"],
        project_id=project_id,
    )
    _SYNCED_LAYERS_CACHE.discard((str(user_id), str(project_id)))
    _invalidate_workspace_cache(user_id, project_id)
    return {"status": "transformed", "project_id": project_id, **res}


@app.post("/api/datasets/{table_name}/promote")
async def promote_dataset(
    table_name: str,
    req: PromoteRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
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
            metadata_store.record_dataset(
                user_id=user_id,
                table_name=res["target"],
                medallion_stage="silver",
                row_count=res["rows"],
                storage_path=lh.db_path,
                parent_table=bronze_fqn,
                layer_order=2,
                layer_name="silver",
                transformations_applied=res.get("transformations_applied") or [],
                project_id=project_id,
            )
            _invalidate_workspace_cache(user_id, project_id)
            return {"status": "promoted_to_silver", "project_id": project_id, **res}

        silver_fqn = table_name if "." in table_name else f"silver.{table_name}"
        if req.sql_query:
            from core.lakehouse import sanitize_identifier

            gold_name = req.target_table_name or f"gold_{sanitize_identifier(table_name)}"
            res = lh.create_gold_from_sql(
                gold_table=gold_name,
                sql_query=req.sql_query,
                source_fqn=silver_fqn,
                description="API Gold SQL Materialization",
            )
            metadata_store.record_dataset(
                user_id=user_id,
                table_name=res["target"],
                medallion_stage="gold",
                row_count=res["rows"],
                storage_path=lh.db_path,
                parent_table=silver_fqn,
                layer_order=3,
                layer_name="gold",
                transformations_applied=res.get("transformations_applied") or [{"id": "sql_query", "params": {"sql": req.sql_query}}],
                project_id=project_id,
            )
            _invalidate_workspace_cache(user_id, project_id)
            return {"status": "materialized_gold", "project_id": project_id, "tables": [res]}
        else:
            outs = lh.auto_build_gold_star_schema(silver_fqn)
            for o in outs:
                metadata_store.record_dataset(
                    user_id=user_id,
                    table_name=o["target"],
                    medallion_stage="gold",
                    row_count=o["rows"],
                    storage_path=lh.db_path,
                    parent_table=silver_fqn,
                    layer_order=3,
                    layer_name="gold",
                    transformations_applied=[{"id": "gold_star_schema"}],
                    project_id=project_id,
                )
            _invalidate_workspace_cache(user_id, project_id)
            return {"status": "materialized_gold", "project_id": project_id, "tables": outs}
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@app.get("/api/datasets/{table_name}/downstream")
async def preview_downstream_datasets(
    table_name: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    _sync_user_layers(user_id, project_id, lh)
    root_fqn = lh.resolve_table_fqn(table_name).lower()
    registry = metadata_store.list_datasets(user_id, project_id=project_id)
    catalog = lh.list_catalog()
    flat_cat = {item["fqn"].lower(): item for items in catalog.values() for item in items}

    if root_fqn not in flat_cat and not any((r.get("table_name") or "").lower() == root_fqn for r in registry):
        raise HTTPException(status_code=404, detail=f"Dataset '{table_name}' not found.")

    downstream = lh.get_downstream_tables(root_fqn, registry_datasets=registry)
    all_to_delete = [root_fqn, *downstream]
    details = [
        {
            "fqn": fqn,
            "layer": fqn.split(".", 1)[0] if "." in fqn else "unknown",
            "rows": flat_cat.get(fqn, {}).get("rows", 0),
        }
        for fqn in all_to_delete
    ]
    return {
        "target": root_fqn,
        "downstream": downstream,
        "all_to_delete": all_to_delete,
        "details": details,
    }


@app.delete("/api/datasets/{table_name}")
async def delete_dataset_cascade(
    table_name: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    _sync_user_layers(user_id, project_id, lh)
    root_fqn = lh.resolve_table_fqn(table_name).lower()
    registry = metadata_store.list_datasets(user_id, project_id=project_id)
    catalog = lh.list_catalog()
    all_cat_fqns = {item["fqn"].lower() for items in catalog.values() for item in items}
    all_reg_fqns = {(r.get("table_name") or "").lower() for r in registry}

    if root_fqn not in all_cat_fqns and root_fqn not in all_reg_fqns:
        raise HTTPException(status_code=404, detail=f"Dataset '{table_name}' not found.")

    downstream = lh.get_downstream_tables(root_fqn, registry_datasets=registry)
    all_to_delete = [root_fqn, *downstream]

    lh.delete_tables(all_to_delete)
    storage_paths = metadata_store.delete_datasets_by_names(user_id, all_to_delete, project_id=project_id)
    removed_storage = metadata_store.delete_storage_objects(storage_paths)
    _invalidate_workspace_cache(user_id, project_id)

    return {
        "status": "deleted",
        "project_id": project_id,
        "target": root_fqn,
        "deleted_tables": all_to_delete,
        "storage_objects_deleted": removed_storage,
    }


# ==========================================
# CO-PILOT & PERSISTENT CHAT HISTORY
# ==========================================

@app.get("/api/projects/{project_id}/conversations")
async def list_project_conversations(
    project_id: str,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    pid = metadata_store.resolve_project_id(user_id, project_id)
    return {
        "user_id": user_id,
        "project_id": pid,
        "conversations": metadata_store.list_conversations(user_id, project_id=pid),
    }


@app.get("/api/conversations/{conversation_id}")
async def get_conversation(
    conversation_id: str,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    data = metadata_store.get_conversation_with_messages(user_id, conversation_id)
    if data is None:
        raise HTTPException(status_code=404, detail=f"Conversation '{conversation_id}' not found.")
    return data


@app.delete("/api/conversations/{conversation_id}")
async def delete_conversation(
    conversation_id: str,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    deleted = metadata_store.delete_conversation(user_id, conversation_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Conversation '{conversation_id}' not found.")
    return {"status": "deleted", "conversation_id": conversation_id}


@app.delete("/api/projects/{project_id}/conversations")
async def delete_all_project_conversations(
    project_id: str,
    user_id: str = Depends(get_current_user_id),
) -> Dict[str, Any]:
    pid = metadata_store.resolve_project_id(user_id, project_id)
    removed = metadata_store.delete_project_conversations(user_id, project_id=pid)
    return {"status": "deleted", "project_id": pid, "deleted_count": removed}


def _execute_copilot_turn(
    req: CopilotChatRequest,
    user_id: str,
    pid: str,
    api_key: Optional[str],
    key_mode: str,
    remaining: Optional[int],
    on_stage: Optional[Callable[[str], None]] = None,
) -> Dict[str, Any]:
    """Run single-pass Co-Pilot analytical turn, overlapping Supabase IO with LLM compute."""
    lh = _get_hydrated_lakehouse(user_id, pid)
    _sync_user_layers(user_id, pid, lh)

    is_new_conv = not req.conversation_id
    conv_id = req.conversation_id or str(uuid.uuid4())
    title_snippet = (
        (req.query.strip()[:60] + "...") if len(req.query.strip()) > 60 else (req.query.strip() or "New Analysis")
    )

    history = req.chat_history
    if history is None and is_new_conv:
        history = []

    with ThreadPoolExecutor(max_workers=2) as pool:
        conv_future = (
            pool.submit(
                metadata_store.create_conversation,
                user_id,
                pid,
                title_snippet,
                conv_id,
            )
            if is_new_conv
            else None
        )

        if history is None and not is_new_conv:
            conv_data = metadata_store.get_conversation_with_messages(user_id, conv_id)
            if conv_data and conv_data.get("messages"):
                history = [{"role": m["role"], "content": m["content"]} for m in conv_data["messages"][-6:]]
            else:
                history = []

        from core.agent import GenieAgent

        agent = GenieAgent(lakehouse=lh, api_key=api_key)
        res = agent.run(
            req.query,
            chat_history=history,
            selected_layers=req.selected_layers,
            selected_tables=req.selected_tables,
            project_id=pid,
            on_stage=on_stage,
        )

        if conv_future is not None:
            conv_future.result()

    sql_clean = [
        {"sql": q["sql"], "output": q["output"]}
        for q in res.get("sql_queries", [])
    ]
    figures_serialized = _serialize_figures(res.get("figures", []))
    scope_obj = {
        "selected_layers": req.selected_layers or [],
        "selected_tables": req.selected_tables or [],
    }

    # Single batch PostgREST insert for both user prompt & assistant response
    metadata_store.append_conversation_messages_batch(
        user_id=user_id,
        project_id=pid,
        conversation_id=conv_id,
        messages=[
            {
                "role": "user",
                "content": req.query,
                "artifacts_json": {
                    "selected_layers": req.selected_layers or [],
                    "selected_tables": req.selected_tables or [],
                },
            },
            {
                "role": "assistant",
                "content": res["summary"],
                "artifacts_json": {
                    "kpis": res.get("kpis", []),
                    "figures": figures_serialized,
                    "sql_queries": sql_clean,
                    "python_steps": res.get("python_steps", []),
                    "logs": res.get("logs", []),
                    "execution_time": res.get("execution_time", 0.0),
                    "model_used": res.get("model_used"),
                    "scope": scope_obj,
                    "error": res.get("error"),
                },
            },
        ],
        update_timestamp=not is_new_conv,
    )

    return {
        "conversation_id": conv_id,
        "project_id": pid,
        "summary": res["summary"],
        "kpis": res.get("kpis", []),
        "figures": figures_serialized,
        "sql_queries": sql_clean,
        "python_steps": res.get("python_steps", []),
        "logs": res.get("logs", []),
        "execution_time": res.get("execution_time", 0.0),
        "model_used": res.get("model_used"),
        "key_mode": key_mode,
        "remaining_demo_quota": remaining,
        "scope": scope_obj,
        "error": res.get("error"),
    }


@app.post("/api/copilot/chat")
async def copilot_chat(
    req: CopilotChatRequest,
    user_id: str = Depends(get_current_user_id),
    active_project_id: str = Depends(get_active_project_id),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    pid = metadata_store.resolve_project_id(user_id, req.project_id or active_project_id)
    api_key, key_mode, remaining = resolve_gemini_key(user_id, x_gemini_api_key)
    return await asyncio.to_thread(
        _execute_copilot_turn,
        req,
        user_id,
        pid,
        api_key,
        key_mode,
        remaining,
        None,
    )


@app.post("/api/copilot/chat/stream")
async def copilot_chat_stream(
    req: CopilotChatRequest,
    user_id: str = Depends(get_current_user_id),
    active_project_id: str = Depends(get_active_project_id),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> StreamingResponse:
    """Stream real-time Co-Pilot execution stage events (SSE) followed by the final analytical payload."""
    pid = metadata_store.resolve_project_id(user_id, req.project_id or active_project_id)
    api_key, key_mode, remaining = resolve_gemini_key(user_id, x_gemini_api_key)
    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[Optional[str]] = asyncio.Queue()

    def _push(obj: Dict[str, Any]) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, f"data: {json.dumps(obj)}\n\n")

    async def _worker() -> None:
        try:
            _push({"stage": "Analyzing schema & generating query..."})
            payload = await asyncio.to_thread(
                _execute_copilot_turn,
                req,
                user_id,
                pid,
                api_key,
                key_mode,
                remaining,
                lambda stage_msg: _push({"stage": stage_msg}),
            )
            _push({"done": True, "payload": payload})
        except Exception as exc:
            _push({"error": str(exc)})
        finally:
            loop.call_soon_threadsafe(queue.put_nowait, None)

    asyncio.create_task(_worker())

    async def _event_generator():
        while True:
            item = await queue.get()
            if item is None:
                break
            yield item

    return StreamingResponse(
        _event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


# ==========================================
# NOTEBOOK & SELF-SERVICE BI
# ==========================================

@app.post("/api/notebook/execute")
async def notebook_execute(
    req: NotebookExecuteRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    from core.sandbox import SafePythonSandbox

    lh = _get_hydrated_lakehouse(user_id, project_id)
    ns = _get_nb_namespace(user_id, project_id, req.session_id)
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
                "output_text": "" if records else status_msg,
                "dataframe_records": records,
                "table_data": records,
                "preview_rows": records,
                "columns": cols,
                "figures": [],
                "has_chart": False,
                "error": None,
                "blocked": False,
                "duration_ms": int((time.perf_counter() - t0) * 1000),
            }
        except Exception as exc:
            return {
                "output_text": "",
                "dataframe_records": [],
                "table_data": [],
                "preview_rows": [],
                "columns": [],
                "figures": [],
                "has_chart": False,
                "error": str(exc),
                "blocked": False,
                "duration_ms": int((time.perf_counter() - t0) * 1000),
            }

    res = sandbox.execute_detailed(req.code)
    records = (
        res.table_data
        if res.table_data
        else (
            json.loads(res.dataframe.head(200).to_json(orient="records", date_format="iso"))
            if res.dataframe is not None
            else []
        )
    )
    cols = res.dataframe.columns.tolist() if res.dataframe is not None else []
    figures_out = _serialize_figures(res.figures)
    return {
        "output_text": res.output_text,
        "dataframe_records": records,
        "table_data": records,
        "preview_rows": records,
        "columns": cols,
        "figures": figures_out,
        "has_chart": bool(res.has_chart or len(figures_out) > 0),
        "error": res.error,
        "blocked": res.blocked,
        "duration_ms": res.duration_ms,
    }


@app.post("/api/notebook/ai-generate")
async def notebook_ai_generate(
    req: NotebookAIGenerateRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
    x_gemini_api_key: Optional[str] = Header(default=None, alias="X-Gemini-Api-Key"),
) -> Dict[str, Any]:
    from core.agent import GenieAgent

    api_key, key_mode, remaining = resolve_gemini_key(user_id, x_gemini_api_key)
    lh = _get_hydrated_lakehouse(user_id, project_id)
    _sync_user_layers(user_id, project_id, lh)
    agent = GenieAgent(lakehouse=lh, api_key=api_key)
    try:
        code = agent.generate_notebook_code(req.prompt, target_mode=req.target_mode)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    return {
        "code": code,
        "target_mode": req.target_mode,
        "key_mode": key_mode,
        "remaining_demo_quota": remaining,
    }


@app.get("/api/notebooks")
async def list_notebooks(
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    return {
        "user_id": user_id,
        "project_id": project_id,
        "notebooks": metadata_store.list_notebooks(user_id, project_id=project_id),
    }


@app.post("/api/notebooks")
async def save_notebook(
    req: NotebookSaveRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    saved = metadata_store.save_notebook(
        user_id=user_id,
        title=req.title,
        cells_json=req.cells_json,
        notebook_id=req.id,
        project_id=project_id,
    )
    return {"status": "saved", "project_id": project_id, "notebook": saved}


@app.delete("/api/notebooks/{notebook_id}")
async def delete_notebook(
    notebook_id: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    deleted = metadata_store.delete_notebook(user_id=user_id, notebook_id=notebook_id, project_id=project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Notebook '{notebook_id}' not found.")
    return {"status": "deleted", "id": notebook_id}


@app.post("/api/bi/query")
async def bi_query(
    req: BIQueryRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    from bi_engine import (
        apply_slicers,
        build_chart_json,
        compute_agg,
        detect_column_roles,
        format_metric,
        load_selected_tables,
    )

    lh = _get_hydrated_lakehouse(user_id, project_id)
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


# ==========================================
# AUTOML & DASHBOARDS CRUD
# ==========================================

@app.post("/api/automl/train")
async def automl_train(
    req: AutoMLTrainRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    from core.automl import AutoMLTrainer

    lh = _get_hydrated_lakehouse(user_id, project_id)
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
    metrics_dict["table_fqn"] = res["table"]
    metrics_dict["task_type"] = res["task_type"]
    metadata_store.record_automl_run(
        user_id=user_id,
        target_col=req.target_column,
        best_model=best.get("Model", ""),
        metrics=metrics_dict,
        project_id=project_id,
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
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    persisted = metadata_store.list_automl_runs(user_id, project_id=project_id)
    if persisted:
        records = []
        for r in persisted:
            mj = r.get("metrics_json") or {}
            records.append({
                "run_id": r.get("id"),
                "timestamp": r.get("created_at"),
                "table_fqn": mj.get("table_fqn") or "project_dataset",
                "target_column": r.get("target_column"),
                "task_type": mj.get("task_type") or "",
                "model_name": r.get("best_model"),
                "metrics_json": mj,
            })
        return {"user_id": user_id, "project_id": project_id, "runs": records}

    lh = _get_hydrated_lakehouse(user_id, project_id)
    df = lh.get_automl_experiments()
    records = json.loads(df.to_json(orient="records", date_format="iso")) if not df.empty else []
    return {"user_id": user_id, "project_id": project_id, "runs": records}


@app.get("/api/dashboards")
async def list_dashboards(
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    return {
        "user_id": user_id,
        "project_id": project_id,
        "dashboards": metadata_store.list_dashboards(user_id, project_id=project_id),
    }


@app.post("/api/dashboards")
async def save_dashboard(
    req: DashboardSaveRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    saved = metadata_store.save_dashboard(
        user_id=user_id,
        title=req.title,
        config_json=req.config_json,
        dashboard_id=req.id,
        project_id=project_id,
    )
    return {"status": "saved", "project_id": project_id, "dashboard": saved}


@app.delete("/api/dashboards/{dashboard_id}")
async def delete_dashboard(
    dashboard_id: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    deleted = metadata_store.delete_dashboard(user_id=user_id, dashboard_id=dashboard_id, project_id=project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Dashboard '{dashboard_id}' not found.")
    return {"status": "deleted", "id": dashboard_id}


# ==========================================
# WORKFLOWS / FLOW ENGINE CRUD & EXECUTION
# ==========================================

def _execute_dag_steps(
    lh: Any,
    user_id: str,
    project_id: str,
    pipeline_name: str,
    steps: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Execute a sequence of Medallion / custom transform / SQL / alert workflow steps."""
    run_id = f"wf_{uuid.uuid4().hex[:8]}"
    t0 = time.time()
    logs = [f"[{pipeline_name}] Started {run_id}"]
    step_results: List[Dict[str, Any]] = []
    overall_status = "SUCCEEDED"

    for idx, step in enumerate(steps, start=1):
        step_name = step.get("name", f"Stage {idx}")
        step_type = step.get("type", "")
        cfg = step.get("config") or {}
        try:
            if step_type == "INGEST_BRONZE":
                s, t = str(cfg.get("source_table", "bronze.sales_raw")).split(".", 1)
                lh.get_table_df(s, t, limit=1)
                msg = f"Verified `{s}.{t}`"
                status_val = "SUCCEEDED"
            elif step_type == "SILVER_CLEAN":
                src = str(cfg.get("source_table", "bronze.sales_raw"))
                res = lh.promote_to_silver(src, silver_table=cfg.get("target_table"))
                metadata_store.record_dataset(
                    user_id=user_id,
                    table_name=res["target"],
                    medallion_stage="silver",
                    row_count=res["rows"],
                    storage_path=lh.db_path,
                    parent_table=res["source"],
                    layer_order=2,
                    layer_name="silver",
                    transformations_applied=res.get("transformations_applied") or [],
                    project_id=project_id,
                )
                msg = f"Promoted `{res['target']}` ({res['quality_after']}% audit)"
                status_val = "SUCCEEDED"
            elif step_type == "CUSTOM_TRANSFORM":
                src = str(cfg.get("source_table", "bronze.sales_raw"))
                res = lh.transform_dataset(
                    source_table=src,
                    target_layer=str(cfg.get("target_layer", "silver")),
                    target_table_name=cfg.get("target_table"),
                    selected_transformations=cfg.get("transformations") or [],
                )
                metadata_store.record_dataset(
                    user_id=user_id,
                    table_name=res["target"],
                    medallion_stage=res["layer_name"],
                    row_count=res["rows"],
                    storage_path=lh.db_path,
                    parent_table=res["source"],
                    layer_order=res["layer_order"],
                    layer_name=res["layer_name"],
                    transformations_applied=res["transformations_applied"],
                    project_id=project_id,
                )
                msg = f"Transformed `{res['target']}` ({res['rows']} rows)"
                status_val = "SUCCEEDED"
            elif step_type == "GOLD_SQL":
                src = str(cfg.get("source_table", "silver"))
                res = lh.create_gold_from_sql(
                    gold_table=cfg.get("target_table", "gold_summary"),
                    sql_query=cfg.get("sql", "SELECT 1"),
                    source_fqn=src,
                    description=f"Workflow {pipeline_name}",
                )
                metadata_store.record_dataset(
                    user_id=user_id,
                    table_name=res["target"],
                    medallion_stage="gold",
                    row_count=res["rows"],
                    storage_path=lh.db_path,
                    parent_table=src if "." in src else None,
                    layer_order=3,
                    layer_name="gold",
                    transformations_applied=res.get("transformations_applied") or [{"id": "sql_query", "params": {"sql": cfg.get("sql", "SELECT 1")}}],
                    project_id=project_id,
                )
                msg = f"Materialized `{res['target']}` ({res['rows']} rows)"
                status_val = "SUCCEEDED"
            elif step_type == "ANOMALY_ALERT":
                res_df, _ = lh.execute_sql(cfg.get("sql_condition", "SELECT 0"))
                cnt = int(res_df.iloc[0, 0]) if res_df is not None and not res_df.empty else 0
                th = int(cfg.get("threshold", 1))
                status_val = "ALERT" if cnt >= th else "SUCCEEDED"
                msg = f"Detected {cnt} anomalous records (threshold={th})"
            else:
                status_val = "SUCCEEDED"
                msg = "No-op"
            step_results.append({"name": step_name, "type": step_type, "status": status_val, "message": msg})
            logs.append(f"  [Stage {idx} {status_val}] {msg}")
        except Exception as exc:
            overall_status = "FAILED"
            err_msg = f"Stage {idx} FAILED: {exc}"
            step_results.append({"name": step_name, "type": step_type, "status": "FAILED", "message": err_msg})
            logs.append(f"  [ERROR] {err_msg}")
            break

    duration = round(time.time() - t0, 2)
    logs.append(f"[{pipeline_name}] Finished status={overall_status} in {duration}s")
    logs_text = "\n".join(logs)

    lh.log_workflow_run(
        run_id=run_id,
        pipeline_name=pipeline_name,
        status=overall_status,
        steps=step_results,
        logs=logs_text,
        duration_sec=duration,
    )
    _invalidate_workspace_cache(user_id, project_id)

    return {
        "run_id": run_id,
        "pipeline_name": pipeline_name,
        "status": overall_status,
        "duration_sec": duration,
        "steps": step_results,
        "logs": logs_text,
        "log_lines": logs,
    }


@app.get("/api/workflows/run")
async def list_workflow_runs(
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    df = lh.get_workflow_runs()
    records = json.loads(df.to_json(orient="records", date_format="iso")) if not df.empty else []
    return {"user_id": user_id, "project_id": project_id, "runs": records}


@app.post("/api/workflows/run")
async def execute_workflow(
    req: WorkflowRunRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    lh = _get_hydrated_lakehouse(user_id, project_id)
    _sync_user_layers(user_id, project_id, lh)
    step_dicts = [s.model_dump() for s in req.steps]
    res = _execute_dag_steps(lh, user_id, project_id, req.pipeline_name, step_dicts)
    return {
        "run_id": res["run_id"],
        "pipeline_name": res["pipeline_name"],
        "status": res["status"],
        "duration_sec": res["duration_sec"],
        "steps": res["steps"],
        "logs": res["logs"],
    }


@app.get("/api/workflows")
async def list_saved_workflows(
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    return {
        "user_id": user_id,
        "project_id": project_id,
        "workflows": metadata_store.list_workflows(user_id, project_id=project_id),
    }


@app.post("/api/workflows")
async def save_workflow_definition(
    req: WorkflowSaveRequest,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    steps_payload = req.steps if req.steps is not None else (req.steps_json or [])
    saved = metadata_store.save_workflow(
        user_id=user_id,
        name=req.name,
        steps_json=steps_payload,
        workflow_id=req.id,
        project_id=project_id,
    )
    return {"status": "saved", "project_id": project_id, "workflow": saved}


@app.post("/api/workflows/{workflow_id}/execute")
async def execute_saved_workflow(
    workflow_id: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    wf = metadata_store.get_workflow(user_id=user_id, workflow_id=workflow_id, project_id=project_id)
    if wf is None:
        raise HTTPException(status_code=404, detail=f"Workflow '{workflow_id}' not found.")

    pid = wf.get("project_id") or project_id
    lh = _get_hydrated_lakehouse(user_id, pid)
    _sync_user_layers(user_id, pid, lh)
    res = _execute_dag_steps(
        lh=lh,
        user_id=user_id,
        project_id=pid,
        pipeline_name=str(wf.get("name") or "Saved_Workflow"),
        steps=wf.get("steps_json") or [],
    )
    updated_wf = metadata_store.update_workflow_run(
        user_id=user_id,
        workflow_id=workflow_id,
        last_run_status=res["status"],
        last_run_logs={
            "run_id": res["run_id"],
            "duration_sec": res["duration_sec"],
            "steps": res["steps"],
            "lines": res["log_lines"],
        },
    )
    return {
        "workflow_id": workflow_id,
        "run_id": res["run_id"],
        "pipeline_name": res["pipeline_name"],
        "status": res["status"],
        "duration_sec": res["duration_sec"],
        "steps": res["steps"],
        "logs": res["logs"],
        "workflow": updated_wf,
    }


@app.delete("/api/workflows/{workflow_id}")
async def delete_saved_workflow(
    workflow_id: str,
    user_id: str = Depends(get_current_user_id),
    project_id: str = Depends(get_active_project_id),
) -> Dict[str, Any]:
    deleted = metadata_store.delete_workflow(user_id=user_id, workflow_id=workflow_id, project_id=project_id)
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Workflow '{workflow_id}' not found.")
    return {"status": "deleted", "id": workflow_id}
