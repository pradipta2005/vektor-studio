"""End-to-end live Supabase persistence, Storage, and DuckDB hydration verification."""

from __future__ import annotations

import io
import os
import sys
import uuid
from typing import Any, Dict, List

import pandas as pd
from dotenv import load_dotenv

BACKEND_DIR = os.path.dirname(os.path.abspath(__file__))
if BACKEND_DIR not in sys.path:
    sys.path.insert(0, BACKEND_DIR)

load_dotenv(os.path.join(BACKEND_DIR, ".env"))

from core.lakehouse import (  # noqa: E402
    close_and_delete_project_lakehouse,
    get_user_lakehouse,
    hydrate_project_workspace,
)
from db import metadata_store  # noqa: E402


def _assert(cond: bool, message: str) -> None:
    if not cond:
        raise AssertionError(message)


def run_verification() -> None:
    _assert(metadata_store.mode == "supabase" and metadata_store.client is not None, "Supabase client is not active.")
    sb = metadata_store.client

    test_email = f"vektor_verify_{uuid.uuid4().hex[:10]}@example.com"
    test_password = f"VektorVerify!{uuid.uuid4().hex[:12]}"
    created_user = sb.auth.admin.create_user(
        {
            "email": test_email,
            "password": test_password,
            "email_confirm": True,
        }
    )
    user_id = str(created_user.user.id)
    project_id = ""
    print(f"[STEP 1] Created ephemeral Auth user: {user_id}")

    try:
        # 1. Profile upsert/read
        prof = metadata_store.upsert_profile(
            user_id=user_id,
            full_name="Verification Engineer",
            role_title="Lead Architect",
            organization="Vektor QA",
            bio="Automated Supabase persistence test",
        )
        _assert(prof.get("full_name") == "Verification Engineer", "Profile upsert failed")
        print("[STEP 2] Verified profiles table upsert & read")

        # 2. Project creation
        proj = metadata_store.create_project(
            user_id=user_id,
            name="E2E Persistence Audit Project",
            description="Verifies Postgres, Storage, Hydration, and Cascade Delete",
        )
        project_id = str(proj["id"])
        _assert(proj.get("user_id") == user_id, "Project user_id mismatch")
        print(f"[STEP 3] Created project in Supabase: {project_id}")

        # 3. Upload Bronze CSV to Storage + DuckDB + datasets table
        csv_text = (
            "order_id,order_date,region,revenue,quantity\n"
            "1,2026-01-05,North,1200.5,4\n"
            "2,2026-01-06,South,850.0,2\n"
            "3,2026-01-07,East,,3\n"
            "3,2026-01-07,East,,3\n"
            "4,2026-01-08,West,99999.0,1\n"
        )
        raw_bytes = csv_text.encode("utf-8")
        storage_path = metadata_store.upload_raw_object(
            user_id=user_id,
            filename="verify_sales.csv",
            raw_bytes=raw_bytes,
            content_type="text/csv",
            project_id=project_id,
        )
        _assert(bool(storage_path), "Storage upload returned empty path")

        downloaded = metadata_store.download_raw_object(storage_path)
        _assert(downloaded == raw_bytes, "Downloaded Storage bytes did not match uploaded CSV")

        lh = get_user_lakehouse(user_id, project_id)
        df = pd.read_csv(io.BytesIO(raw_bytes))
        bronze_res = lh.ingest_to_bronze(df, table_name="verify_sales_raw", source_file="verify_sales.csv")
        metadata_store.record_dataset(
            user_id=user_id,
            table_name=bronze_res["fqn"],
            medallion_stage="bronze",
            row_count=bronze_res["rows"],
            storage_path=storage_path,
            parent_table=None,
            layer_order=1,
            layer_name="bronze",
            transformations_applied=[],
            project_id=project_id,
        )

        # 4. Promote to Silver + Custom Layer transformation
        silver_res = lh.promote_to_silver(bronze_res["fqn"], silver_table="verify_sales_clean")
        metadata_store.record_dataset(
            user_id=user_id,
            table_name=silver_res["target"],
            medallion_stage="silver",
            row_count=silver_res["rows"],
            storage_path=lh.db_path,
            parent_table=bronze_res["fqn"],
            layer_order=2,
            layer_name="silver",
            transformations_applied=silver_res.get("transformations_applied") or [],
            project_id=project_id,
        )

        custom_layer = metadata_store.create_custom_layer(
            user_id=user_id,
            layer_name="marts",
            layer_order=4,
            description="Curated regional marts",
            project_id=project_id,
        )
        _assert(custom_layer.get("layer_name") == "marts", "Custom layer persistence failed")
        lh.register_layer("marts", 4, "Curated regional marts")
        marts_res = lh.transform_dataset(
            source_table=silver_res["target"],
            target_layer="marts",
            target_table_name="verify_regional_mart",
            selected_transformations=[
                {
                    "id": "group_aggregate",
                    "params": {"group_by": ["region"], "metric_col": "revenue", "agg": "SUM"},
                }
            ],
        )
        metadata_store.record_dataset(
            user_id=user_id,
            table_name=marts_res["target"],
            medallion_stage="marts",
            row_count=marts_res["rows"],
            storage_path=lh.db_path,
            parent_table=silver_res["target"],
            layer_order=4,
            layer_name="marts",
            transformations_applied=marts_res["transformations_applied"],
            project_id=project_id,
        )
        print("[STEP 4] Verified Storage upload/download + Bronze/Silver/Custom Layer dataset records")

        # 5. Dashboard, Notebook, AutoML, Workflow, Conversation + Messages
        dash = metadata_store.save_dashboard(
            user_id=user_id,
            title="Verification BI Board",
            config_json={"tables": [silver_res["target"]], "kpis": [], "charts": []},
            project_id=project_id,
        )
        nb = metadata_store.save_notebook(
            user_id=user_id,
            title="Verification Notebook",
            cells_json=[{"id": "c1", "cell_type": "sql", "code": "SELECT COUNT(*) AS n FROM silver.verify_sales_clean"}],
            project_id=project_id,
        )
        run = metadata_store.record_automl_run(
            user_id=user_id,
            target_col="revenue",
            best_model="Ridge",
            metrics={"R2": 0.91, "RMSE": 12.4, "table_fqn": silver_res["target"], "task_type": "Regression"},
            project_id=project_id,
        )
        wf = metadata_store.save_workflow(
            user_id=user_id,
            name="Verification Pipeline",
            steps_json=[{"name": "Silver Clean", "type": "SILVER_CLEAN", "config": {"source_table": bronze_res["fqn"]}}],
            project_id=project_id,
        )
        wf_upd = metadata_store.update_workflow_run(
            user_id=user_id,
            workflow_id=wf["id"],
            last_run_status="SUCCEEDED",
            last_run_logs={"lines": ["OK"]},
        )
        _assert(wf_upd.get("last_run_status") == "SUCCEEDED", "Workflow run update failed")

        conv = metadata_store.create_conversation(user_id=user_id, project_id=project_id, title="Verification Chat")
        metadata_store.append_conversation_message(
            user_id=user_id,
            project_id=project_id,
            conversation_id=conv["id"],
            role="user",
            content="Summarize regional revenue",
            artifacts_json={"selected_layers": ["silver"]},
        )
        metadata_store.append_conversation_message(
            user_id=user_id,
            project_id=project_id,
            conversation_id=conv["id"],
            role="assistant",
            content="Total regional revenue is computed cleanly.",
            artifacts_json={"kpis": [{"label": "Rows", "value": silver_res["rows"]}]},
        )
        print("[STEP 5] Verified dashboards, notebooks, automl_runs, workflows, conversations & messages writes")

        # 6. Direct PostgREST row count verification
        table_checks: Dict[str, List[Dict[str, Any]]] = {
            "datasets": sb.table("datasets").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "custom_layers": sb.table("custom_layers").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "dashboards": sb.table("dashboards").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "notebooks": sb.table("notebooks").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "automl_runs": sb.table("automl_runs").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "workflows": sb.table("workflows").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "conversations": sb.table("conversations").select("*").eq("user_id", user_id).eq("project_id", project_id).execute().data or [],
            "conversation_messages": sb.table("conversation_messages").select("*").eq("user_id", user_id).eq("conversation_id", conv["id"]).execute().data or [],
        }
        _assert(len(table_checks["datasets"]) == 3, f"Expected 3 datasets, got {len(table_checks['datasets'])}")
        _assert(len(table_checks["custom_layers"]) == 1, "Expected 1 custom layer")
        _assert(len(table_checks["dashboards"]) == 1 and dash.get("id"), "Expected 1 dashboard")
        _assert(len(table_checks["notebooks"]) == 1 and nb.get("id"), "Expected 1 notebook")
        _assert(len(table_checks["automl_runs"]) == 1 and run.get("id"), "Expected 1 automl run")
        _assert(len(table_checks["workflows"]) == 1, "Expected 1 workflow")
        _assert(len(table_checks["conversations"]) == 1, "Expected 1 conversation")
        _assert(len(table_checks["conversation_messages"]) == 2, "Expected 2 conversation_messages")
        print("[STEP 6] Verified direct Supabase SELECT assertions across all tables")

        # 7. Delete local DuckDB file and verify automatic Supabase -> DuckDB hydration
        db_path = lh.db_path
        removed = close_and_delete_project_lakehouse(user_id, project_id)
        _assert(removed and not os.path.exists(db_path), "Local DuckDB file was not deleted before hydration test")

        hyd_summary = hydrate_project_workspace(user_id, project_id, metadata_store, force=True)
        _assert(hyd_summary.get("hydrated") is True, f"Expected hydrated=True, got: {hyd_summary}")
        _assert(len(hyd_summary.get("tables_restored") or []) == 3, f"Hydration replayed unexpected count: {hyd_summary}")

        rehydrated_lh = get_user_lakehouse(user_id, project_id)
        rehydrated_cat = rehydrated_lh.list_catalog()
        fqns = {item["fqn"] for items in rehydrated_cat.values() for item in items}
        _assert(
            bronze_res["fqn"] in fqns and silver_res["target"] in fqns and marts_res["target"] in fqns,
            f"Rehydrated DuckDB catalog missing tables: {fqns}",
        )
        silver_df = rehydrated_lh.get_table_df("silver", "verify_sales_clean", limit=20)
        _assert(len(silver_df) == silver_res["rows"], "Rehydrated silver row count mismatch")
        print(f"[STEP 7] Verified DuckDB wipe & full Supabase re-hydration: {sorted(fqns)}")

        # 8. Project cascading deletion (DuckDB + Storage + Postgres)
        close_and_delete_project_lakehouse(user_id, project_id)
        cleanup = metadata_store.delete_project(user_id, project_id)
        expected_key = storage_path.removeprefix("user-datasets/")
        deleted_keys = cleanup.get("storage_objects_deleted") or []
        _assert(
            expected_key in deleted_keys or storage_path in deleted_keys,
            f"Storage object {expected_key} missing from deleted list: {deleted_keys}",
        )
        rem_objects = sb.storage.from_("user-datasets").list(f"{user_id}/{project_id}") or []
        _assert(len(rem_objects) == 0, f"Storage folder not empty after project delete: {rem_objects}")

        for tbl in ("projects", "datasets", "custom_layers", "dashboards", "notebooks", "automl_runs", "workflows", "conversations"):
            col = "id" if tbl == "projects" else "project_id"
            rem = sb.table(tbl).select("id").eq("user_id", user_id).eq(col, project_id).execute().data or []
            _assert(len(rem) == 0, f"Remaining rows in {tbl} after project delete: {rem}")

        rem_msgs = sb.table("conversation_messages").select("id").eq("user_id", user_id).eq("conversation_id", conv["id"]).execute().data or []
        _assert(len(rem_msgs) == 0, "Remaining conversation_messages after project delete")
        project_id = ""
        print("[STEP 8] Verified cascading deletion across Postgres tables and Supabase Storage")
        print("ALL LIVE SUPABASE PERSISTENCE & HYDRATION CHECKS PASSED.")
    finally:
        if project_id:
            try:
                close_and_delete_project_lakehouse(user_id, project_id)
                metadata_store.delete_project(user_id, project_id)
            except Exception:
                pass
        try:
            sb.table("profiles").delete().eq("user_id", user_id).execute()
        except Exception:
            pass
        try:
            sb.auth.admin.delete_user(user_id)
            print(f"[CLEANUP] Deleted ephemeral Auth user: {user_id}")
        except Exception as cleanup_exc:
            print(f"[CLEANUP WARNING] Failed deleting test user {user_id}: {cleanup_exc}")


if __name__ == "__main__":
    run_verification()
