import json
import os
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

try:
    from supabase import Client, create_client
except ImportError:
    Client = Any  # type: ignore
    create_client = None  # type: ignore


class MetadataStore:
    """
    Multi-tenant persistence layer backed by Supabase PostgreSQL (via service role or anon key),
    falling back gracefully to an isolated per-user local JSON store when Supabase is unconfigured.
    """

    def __init__(self) -> None:
        self.supabase_url = (os.getenv("SUPABASE_URL") or "").strip()
        self.supabase_key = (
            os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("SUPABASE_KEY") or os.getenv("SUPABASE_ANON_KEY") or ""
        ).strip()
        self._lock = threading.RLock()
        self.client: Optional[Client] = None
        self.mode = "local_fallback"

        if self.supabase_url and self.supabase_key and create_client is not None:
            try:
                self.client = create_client(self.supabase_url, self.supabase_key)
                self.mode = "supabase"
            except Exception:
                self.client = None
                self.mode = "local_fallback"

        self._local_dir = os.path.join(tempfile.gettempdir(), "vektor_workspaces", "metadata")
        os.makedirs(self._local_dir, exist_ok=True)

    def _local_path(self, user_id: str) -> str:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in user_id)
        return os.path.join(self._local_dir, f"{safe}.json")

    def _read_local(self, user_id: str) -> Dict[str, List[Dict[str, Any]]]:
        path = self._local_path(user_id)
        if os.path.exists(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    return json.load(f)
            except Exception:
                pass
        return {"workspaces": [], "datasets": [], "dashboards": [], "notebooks": [], "automl_runs": []}

    def _write_local(self, user_id: str, data: Dict[str, List[Dict[str, Any]]]) -> None:
        with open(self._local_path(user_id), "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, default=str)

    def _now_iso(self) -> str:
        return datetime.now(timezone.utc).isoformat()

    def record_dataset(
        self,
        user_id: str,
        table_name: str,
        medallion_stage: str,
        row_count: int,
        storage_path: str = "",
    ) -> Dict[str, Any]:
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "table_name": table_name,
            "medallion_stage": medallion_stage,
            "row_count": int(row_count),
            "storage_path": storage_path,
            "created_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                res = self.client.table("datasets").insert(payload).execute()
                if res.data:
                    return res.data[0]
            except Exception:
                pass
        with self._lock:
            store = self._read_local(user_id)
            store["datasets"] = [d for d in store["datasets"] if d.get("table_name") != table_name]
            store["datasets"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def list_datasets(self, user_id: str) -> List[Dict[str, Any]]:
        if self.client is not None:
            try:
                res = self.client.table("datasets").select("*").eq("user_id", user_id).order("created_at", desc=True).execute()
                if res.data is not None:
                    return res.data
            except Exception:
                pass
        with self._lock:
            return self._read_local(user_id).get("datasets", [])

    def record_automl_run(
        self,
        user_id: str,
        target_col: str,
        best_model: str,
        metrics: Dict[str, Any],
    ) -> Dict[str, Any]:
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "target_col": target_col,
            "best_model": best_model,
            "metrics_json": metrics,
            "created_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                res = self.client.table("automl_runs").insert(payload).execute()
                if res.data:
                    return res.data[0]
            except Exception:
                pass
        with self._lock:
            store = self._read_local(user_id)
            store["automl_runs"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def save_dashboard(self, user_id: str, title: str, config_json: Dict[str, Any]) -> Dict[str, Any]:
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "title": title,
            "config_json": config_json,
            "updated_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                res = self.client.table("dashboards").insert(payload).execute()
                if res.data:
                    return res.data[0]
            except Exception:
                pass
        with self._lock:
            store = self._read_local(user_id)
            store["dashboards"] = [d for d in store["dashboards"] if d.get("title") != title]
            store["dashboards"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def save_notebook(self, user_id: str, title: str, cells_json: List[Dict[str, Any]]) -> Dict[str, Any]:
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "title": title,
            "cells_json": cells_json,
            "updated_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                res = self.client.table("notebooks").insert(payload).execute()
                if res.data:
                    return res.data[0]
            except Exception:
                pass
        with self._lock:
            store = self._read_local(user_id)
            store["notebooks"] = [n for n in store["notebooks"] if n.get("title") != title]
            store["notebooks"].insert(0, payload)
            self._write_local(user_id, store)
        return payload


metadata_store = MetadataStore()
