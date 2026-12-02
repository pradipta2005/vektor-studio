import json
import logging
import os
import tempfile
import threading
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, NoReturn, Optional

try:
    from supabase import Client, ClientOptions, create_client
except ImportError:
    Client = Any  # type: ignore
    ClientOptions = None  # type: ignore
    create_client = None  # type: ignore


logger = logging.getLogger("vektor.db")

DEFAULT_LAYER_ORDERS = {
    "bronze": 1,
    "silver": 2,
    "gold": 3,
}

STORAGE_BUCKET_NAME = "user-datasets"


class SupabasePersistenceError(RuntimeError):
    """Raised when a configured Supabase PostgreSQL or Storage operation fails."""


def _is_missing_column_error(exc: Exception, col_name: str) -> bool:
    msg = str(exc).lower()
    return col_name.lower() in msg and ("column" in msg or "pgrst204" in msg or "does not exist" in msg)


class MetadataStore:
    """
    Multi-tenant & multi-project persistence layer backed by Supabase PostgreSQL + Storage
    (using service-role ClientOptions(auto_refresh_token=False, persist_session=False)),
    with strict error surfacing when Supabase is configured and local JSON only when unconfigured.
    """

    def __init__(self) -> None:
        self.supabase_url = (os.getenv("SUPABASE_URL") or "").strip()
        self.supabase_key = (
            os.getenv("SUPABASE_SERVICE_ROLE_KEY")
            or os.getenv("SUPABASE_KEY")
            or ""
        ).strip()
        self._lock = threading.RLock()
        self.client: Optional[Client] = None
        self.mode = "local_fallback"

        if self.supabase_url and self.supabase_key:
            if create_client is None or ClientOptions is None:
                raise RuntimeError("supabase Python SDK is missing; install supabase>=2.34.1.")
            try:
                self.client = create_client(
                    self.supabase_url,
                    self.supabase_key,
                    options=ClientOptions(
                        auto_refresh_token=False,
                        persist_session=False,
                    ),
                )
                self.mode = "supabase"
            except Exception as exc:
                logger.exception("[SUPABASE INIT ERROR] Failed to create Supabase client: %s", exc)
                raise SupabasePersistenceError(f"Failed to initialize Supabase client: {exc}") from exc

        self._local_dir = os.path.join(tempfile.gettempdir(), "vektor_workspaces", "metadata")
        os.makedirs(self._local_dir, exist_ok=True)

    def _raise_supabase_error(self, operation: str, exc: Exception) -> NoReturn:
        logger.exception("[SUPABASE ERROR] %s failed: %s", operation, exc)
        raise SupabasePersistenceError(f"Supabase {operation} failed: {exc}") from exc

    def _local_path(self, user_id: str) -> str:
        safe = "".join(c if c.isalnum() or c in "-_" else "_" for c in user_id)
        return os.path.join(self._local_dir, f"{safe}.json")

    def _read_local(self, user_id: str) -> Dict[str, Any]:
        path = self._local_path(user_id)
        data: Dict[str, Any] = {}
        if os.path.exists(path):
            try:
                with open(path, "r", encoding="utf-8") as f:
                    data = json.load(f)
            except Exception:
                data = {}
        for key in (
            "workspaces",
            "projects",
            "profiles",
            "conversations",
            "conversation_messages",
            "datasets",
            "dashboards",
            "notebooks",
            "automl_runs",
            "custom_layers",
            "workflows",
        ):
            if key not in data or not isinstance(data[key], list):
                data[key] = []
        return data

    def _write_local(self, user_id: str, data: Dict[str, Any]) -> None:
        with open(self._local_path(user_id), "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2, default=str)

    def _now_iso(self) -> str:
        return datetime.now(timezone.utc).isoformat()

    @staticmethod
    def _matches_project(item: Dict[str, Any], project_id: str, default_project_id: Optional[str] = None) -> bool:
        item_pid = item.get("project_id")
        if item_pid == project_id:
            return True
        if not item_pid and default_project_id and project_id == default_project_id:
            return True
        return False

    # ------------------------------------------
    # Projects & Default Workspace Resolution
    # ------------------------------------------
    def ensure_default_project(self, user_id: str) -> Dict[str, Any]:
        """Return the user's primary/default project, auto-creating 'Default Workspace' if none exists."""
        if self.client is not None:
            try:
                res = (
                    self.client.table("projects")
                    .select("*")
                    .eq("user_id", user_id)
                    .order("created_at", desc=False)
                    .limit(1)
                    .execute()
                )
                if res.data:
                    return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("ensure_default_project(select)", exc)
            return self.create_project(
                user_id=user_id,
                name="Default Workspace",
                description="Auto-provisioned primary analytics & Medallion project.",
            )

        with self._lock:
            store = self._read_local(user_id)
            if store["projects"]:
                return store["projects"][0]

        return self.create_project(
            user_id=user_id,
            name="Default Workspace",
            description="Auto-provisioned primary analytics & Medallion project.",
        )

    def resolve_project_id(self, user_id: str, project_id: Optional[str] = None) -> str:
        """Resolve incoming X-Project-Id / param, auto-creating Default Workspace if empty or 'default'."""
        cleaned = (project_id or "").strip()
        if cleaned and cleaned.lower() != "default":
            return cleaned
        return str(self.ensure_default_project(user_id)["id"])

    def get_project(self, user_id: str, project_id: str) -> Optional[Dict[str, Any]]:
        if self.client is not None:
            try:
                res = (
                    self.client.table("projects")
                    .select("*")
                    .eq("id", project_id)
                    .eq("user_id", user_id)
                    .limit(1)
                    .execute()
                )
                return res.data[0] if res.data else None
            except Exception as exc:
                self._raise_supabase_error("get_project", exc)

        with self._lock:
            return next(
                (p for p in self._read_local(user_id).get("projects", []) if p.get("id") == project_id),
                None,
            )

    def list_projects(self, user_id: str) -> List[Dict[str, Any]]:
        if self.client is not None:
            try:
                res = (
                    self.client.table("projects")
                    .select("*")
                    .eq("user_id", user_id)
                    .order("updated_at", desc=True)
                    .execute()
                )
                if res.data:
                    return res.data
            except Exception as exc:
                self._raise_supabase_error("list_projects", exc)
            default_proj = self.ensure_default_project(user_id)
            return [default_proj]

        with self._lock:
            items = self._read_local(user_id).get("projects", [])
            if items:
                return sorted(items, key=lambda p: str(p.get("updated_at", "")), reverse=True)

        default_proj = self.ensure_default_project(user_id)
        return [default_proj]

    def create_project(self, user_id: str, name: str, description: str = "") -> Dict[str, Any]:
        now = self._now_iso()
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "name": name.strip() or "Untitled Project",
            "description": description or "",
            "created_at": now,
            "updated_at": now,
        }
        if self.client is not None:
            try:
                res = self.client.table("projects").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Insert into public.projects returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("create_project", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["projects"] = [p for p in store["projects"] if p.get("id") != payload["id"]]
            store["projects"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def update_project(
        self,
        user_id: str,
        project_id: str,
        name: Optional[str] = None,
        description: Optional[str] = None,
    ) -> Optional[Dict[str, Any]]:
        now = self._now_iso()
        updates: Dict[str, Any] = {"updated_at": now}
        if name is not None:
            updates["name"] = name.strip() or "Untitled Project"
        if description is not None:
            updates["description"] = description

        if self.client is not None:
            try:
                res = (
                    self.client.table("projects")
                    .update(updates)
                    .eq("id", project_id)
                    .eq("user_id", user_id)
                    .execute()
                )
                return res.data[0] if res.data else None
            except Exception as exc:
                self._raise_supabase_error("update_project", exc)

        updated: Optional[Dict[str, Any]] = None
        with self._lock:
            store = self._read_local(user_id)
            for proj in store["projects"]:
                if proj.get("id") == project_id:
                    proj.update(updates)
                    updated = proj
                    break
            self._write_local(user_id, store)
        return updated

    def delete_project(self, user_id: str, project_id: str) -> Dict[str, Any]:
        """Cascade-delete all metadata rows and Supabase Storage objects belonging to (user_id, project_id)."""
        removed_storage = self.delete_project_storage_prefix(user_id, project_id)

        if self.client is not None:
            try:
                conv_res = (
                    self.client.table("conversations")
                    .select("id")
                    .eq("user_id", user_id)
                    .eq("project_id", project_id)
                    .execute()
                )
                conv_ids = [r["id"] for r in (conv_res.data or []) if r.get("id")]
                if conv_ids:
                    self.client.table("conversation_messages").delete().eq("user_id", user_id).in_("conversation_id", conv_ids).execute()

                for table_name in (
                    "conversations",
                    "datasets",
                    "dashboards",
                    "notebooks",
                    "automl_runs",
                    "custom_layers",
                    "workflows",
                ):
                    self.client.table(table_name).delete().eq("user_id", user_id).eq("project_id", project_id).execute()

                del_res = self.client.table("projects").delete().eq("id", project_id).eq("user_id", user_id).execute()
                return {
                    "deleted": bool(del_res.data) or bool(removed_storage),
                    "storage_objects_deleted": removed_storage,
                }
            except Exception as exc:
                self._raise_supabase_error("delete_project", exc)

        deleted_project = False
        with self._lock:
            store = self._read_local(user_id)
            before_p = len(store["projects"])
            store["projects"] = [p for p in store["projects"] if p.get("id") != project_id]
            deleted_project = len(store["projects"]) < before_p

            removed_conv_ids = {
                c.get("id") for c in store["conversations"] if c.get("project_id") == project_id
            }
            store["conversations"] = [c for c in store["conversations"] if c.get("project_id") != project_id]
            store["conversation_messages"] = [
                m for m in store["conversation_messages"] if m.get("conversation_id") not in removed_conv_ids
            ]

            for key in ("datasets", "dashboards", "notebooks", "automl_runs", "custom_layers", "workflows"):
                store[key] = [item for item in store[key] if item.get("project_id") != project_id]

            self._write_local(user_id, store)

        return {"deleted": deleted_project or bool(removed_storage), "storage_objects_deleted": removed_storage}

    # ------------------------------------------
    # Storage Helpers (user-datasets bucket)
    # ------------------------------------------
    @staticmethod
    def _extract_storage_key(raw_path: str) -> str:
        cleaned = str(raw_path or "").strip()
        if cleaned.startswith(f"{STORAGE_BUCKET_NAME}/"):
            return cleaned[len(STORAGE_BUCKET_NAME) + 1:]
        if cleaned.startswith("storage://"):
            trimmed = cleaned[len("storage://"):]
            if trimmed.startswith(f"{STORAGE_BUCKET_NAME}/"):
                return trimmed[len(STORAGE_BUCKET_NAME) + 1:]
            return trimmed
        return ""

    def upload_raw_object(
        self,
        user_id: str,
        filename: str,
        raw_bytes: bytes,
        content_type: str = "application/octet-stream",
        project_id: str = "default",
    ) -> str:
        """Upload raw dataset bytes to Supabase Storage (user-datasets/{user_id}/{project_id}/...)."""
        safe_name = os.path.basename(filename or "upload.csv").replace(" ", "_")
        object_key = f"{user_id}/{project_id}/{uuid.uuid4().hex[:8]}_{safe_name}"
        if self.client is not None:
            try:
                self.client.storage.from_(STORAGE_BUCKET_NAME).upload(
                    path=object_key,
                    file=raw_bytes,
                    file_options={"content-type": content_type, "upsert": "true"},
                )
                return f"{STORAGE_BUCKET_NAME}/{object_key}"
            except Exception as exc:
                self._raise_supabase_error("storage.upload_raw_object", exc)
        return ""

    def download_raw_object(self, storage_path: str) -> Optional[bytes]:
        """Download raw dataset bytes from Supabase Storage user-datasets bucket."""
        key = self._extract_storage_key(storage_path)
        if not key or self.client is None:
            return None
        try:
            return self.client.storage.from_(STORAGE_BUCKET_NAME).download(key)
        except Exception as exc:
            self._raise_supabase_error(f"storage.download_raw_object({key})", exc)

    def delete_storage_objects(self, storage_paths: List[str]) -> List[str]:
        """Remove specific object keys from Supabase Storage user-datasets bucket."""
        keys = list(
            dict.fromkeys([self._extract_storage_key(p) for p in storage_paths if self._extract_storage_key(p)])
        )
        if keys and self.client is not None:
            try:
                self.client.storage.from_(STORAGE_BUCKET_NAME).remove(keys)
            except Exception as exc:
                self._raise_supabase_error("storage.delete_storage_objects", exc)
        return keys

    def delete_project_storage_prefix(self, user_id: str, project_id: str) -> List[str]:
        """Delete all uploaded raw files under user-datasets/{user_id}/{project_id}/."""
        paths_to_remove: List[str] = []
        prefix = f"{user_id}/{project_id}"

        if self.client is not None:
            try:
                ds_res = (
                    self.client.table("datasets")
                    .select("storage_path")
                    .eq("user_id", user_id)
                    .eq("project_id", project_id)
                    .execute()
                )
                for row in ds_res.data or []:
                    if row.get("storage_path"):
                        paths_to_remove.append(str(row["storage_path"]))

                listed = self.client.storage.from_(STORAGE_BUCKET_NAME).list(prefix)
                for obj in listed or []:
                    name = obj.get("name") if isinstance(obj, dict) else getattr(obj, "name", None)
                    if name:
                        paths_to_remove.append(f"{STORAGE_BUCKET_NAME}/{prefix}/{name}")
            except Exception as exc:
                self._raise_supabase_error("storage.delete_project_storage_prefix", exc)
        else:
            with self._lock:
                store = self._read_local(user_id)
                for ds in store["datasets"]:
                    if ds.get("project_id") == project_id and ds.get("storage_path"):
                        paths_to_remove.append(str(ds["storage_path"]))

        return self.delete_storage_objects(paths_to_remove)

    # ------------------------------------------
    # Datasets & Lineage Metadata (Project-Scoped)
    # ------------------------------------------
    def record_dataset(
        self,
        user_id: str,
        table_name: str,
        medallion_stage: str,
        row_count: int,
        storage_path: str = "",
        parent_table: Optional[str] = None,
        layer_order: Optional[int] = None,
        layer_name: Optional[str] = None,
        transformations_applied: Optional[List[Dict[str, Any]]] = None,
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        resolved_layer = (layer_name or medallion_stage or "bronze").strip().lower()
        resolved_order = int(layer_order) if layer_order is not None else DEFAULT_LAYER_ORDERS.get(resolved_layer, 4)
        resolved_transforms = transformations_applied if transformations_applied is not None else []

        payload: Dict[str, Any] = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "project_id": pid,
            "table_name": table_name,
            "medallion_stage": resolved_layer,
            "row_count": int(row_count),
            "storage_path": storage_path,
            "parent_table": parent_table,
            "layer_order": resolved_order,
            "layer_name": resolved_layer,
            "transformations_applied": resolved_transforms,
            "created_at": self._now_iso(),
        }

        if self.client is not None:
            try:
                existing = (
                    self.client.table("datasets")
                    .select("id, storage_path")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .eq("table_name", table_name)
                    .execute()
                )
                if existing.data:
                    payload["id"] = existing.data[0]["id"]
                    if not storage_path and existing.data[0].get("storage_path"):
                        payload["storage_path"] = existing.data[0]["storage_path"]
                    res = (
                        self.client.table("datasets")
                        .update(payload)
                        .eq("id", payload["id"])
                        .eq("user_id", user_id)
                        .execute()
                    )
                else:
                    res = self.client.table("datasets").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Dataset write returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("record_dataset", exc)

        with self._lock:
            store = self._read_local(user_id)
            prev = next(
                (d for d in store["datasets"] if d.get("table_name") == table_name and d.get("project_id") == pid),
                None,
            )
            if prev:
                if not storage_path and prev.get("storage_path"):
                    payload["storage_path"] = prev["storage_path"]
                payload["id"] = prev.get("id", payload["id"])
            store["datasets"] = [
                d for d in store["datasets"] if not (d.get("table_name") == table_name and d.get("project_id") == pid)
            ]
            store["datasets"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def list_datasets(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("datasets")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("created_at", desc=True)
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_datasets", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            return [
                d for d in self._read_local(user_id).get("datasets", [])
                if self._matches_project(d, pid, default_id)
            ]

    def list_datasets_for_hydration(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        """Query project datasets ordered by layer_order ASC, created_at ASC for DuckDB re-hydration."""
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("datasets")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("layer_order", desc=False)
                    .order("created_at", desc=False)
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_datasets_for_hydration", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            items = [
                d for d in self._read_local(user_id).get("datasets", [])
                if self._matches_project(d, pid, default_id)
            ]
            return sorted(items, key=lambda d: (int(d.get("layer_order", 1)), str(d.get("created_at", ""))))

    def delete_datasets_by_names(
        self,
        user_id: str,
        table_names: List[str],
        project_id: Optional[str] = None,
    ) -> List[str]:
        if not table_names:
            return []
        pid = self.resolve_project_id(user_id, project_id)
        targets = set(table_names)
        collected_paths: List[str] = []

        if self.client is not None:
            try:
                existing = (
                    self.client.table("datasets")
                    .select("id, table_name, storage_path")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .in_("table_name", list(targets))
                    .execute()
                )
                for row in existing.data or []:
                    if row.get("storage_path"):
                        collected_paths.append(str(row["storage_path"]))
                self.client.table("datasets").delete().eq("user_id", user_id).eq("project_id", pid).in_("table_name", list(targets)).execute()
                return list(dict.fromkeys(collected_paths))
            except Exception as exc:
                self._raise_supabase_error("delete_datasets_by_names", exc)

        with self._lock:
            store = self._read_local(user_id)
            default_id = str(store["projects"][0]["id"]) if store["projects"] else pid
            remaining = []
            for d in store["datasets"]:
                if d.get("table_name") in targets and self._matches_project(d, pid, default_id):
                    if d.get("storage_path"):
                        collected_paths.append(str(d["storage_path"]))
                else:
                    remaining.append(d)
            store["datasets"] = remaining
            self._write_local(user_id, store)

        return list(dict.fromkeys(collected_paths))

    # ------------------------------------------
    # Custom Medallion Layers (Project-Scoped)
    # ------------------------------------------
    def create_custom_layer(
        self,
        user_id: str,
        layer_name: str,
        layer_order: int,
        description: str = "",
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        clean_name = layer_name.strip().lower()
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "project_id": pid,
            "layer_name": clean_name,
            "layer_order": int(layer_order),
            "description": description or "",
            "created_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                existing = (
                    self.client.table("custom_layers")
                    .select("id")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .eq("layer_name", clean_name)
                    .execute()
                )
                if existing.data:
                    payload["id"] = existing.data[0]["id"]
                    res = (
                        self.client.table("custom_layers")
                        .update({"layer_order": int(layer_order), "description": description or ""})
                        .eq("id", payload["id"])
                        .eq("user_id", user_id)
                        .execute()
                    )
                else:
                    res = self.client.table("custom_layers").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Custom layer insert/update returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("create_custom_layer", exc)

        with self._lock:
            store = self._read_local(user_id)
            prev = next(
                (l for l in store["custom_layers"] if l.get("layer_name") == clean_name and l.get("project_id") == pid),
                None,
            )
            if prev:
                payload["id"] = prev.get("id", payload["id"])
            store["custom_layers"] = [
                l for l in store["custom_layers"] if not (l.get("layer_name") == clean_name and l.get("project_id") == pid)
            ]
            store["custom_layers"].append(payload)
            store["custom_layers"].sort(key=lambda x: (int(x.get("layer_order", 4)), str(x.get("layer_name", ""))))
            self._write_local(user_id, store)
        return payload

    def list_custom_layers(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("custom_layers")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("layer_order")
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_custom_layers", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            layers = [
                l for l in self._read_local(user_id).get("custom_layers", [])
                if self._matches_project(l, pid, default_id)
            ]
            return sorted(layers, key=lambda x: (int(x.get("layer_order", 4)), str(x.get("layer_name", ""))))

    # ------------------------------------------
    # AutoML Runs (Project-Scoped)
    # ------------------------------------------
    def record_automl_run(
        self,
        user_id: str,
        target_col: str,
        best_model: str,
        metrics: Dict[str, Any],
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        payload = {
            "id": str(uuid.uuid4()),
            "user_id": user_id,
            "project_id": pid,
            "target_col": target_col,
            "best_model": best_model,
            "metrics_json": metrics,
            "created_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                res = self.client.table("automl_runs").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Insert into automl_runs returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("record_automl_run", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["automl_runs"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def list_automl_runs(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("automl_runs")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("created_at", desc=True)
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_automl_runs", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            items = [
                r for r in self._read_local(user_id).get("automl_runs", [])
                if self._matches_project(r, pid, default_id)
            ]
            return sorted(items, key=lambda r: str(r.get("created_at", "")), reverse=True)

    # ------------------------------------------
    # Dashboards CRUD (Project-Scoped)
    # ------------------------------------------
    def list_dashboards(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("dashboards")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("updated_at", desc=True)
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_dashboards", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            items = [
                d for d in self._read_local(user_id).get("dashboards", [])
                if self._matches_project(d, pid, default_id)
            ]
            return sorted(items, key=lambda d: str(d.get("updated_at", "")), reverse=True)

    def save_dashboard(
        self,
        user_id: str,
        title: str,
        config_json: Dict[str, Any],
        dashboard_id: Optional[str] = None,
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        item_id = dashboard_id or str(uuid.uuid4())
        payload = {
            "id": item_id,
            "user_id": user_id,
            "project_id": pid,
            "title": title,
            "config_json": config_json,
            "updated_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                if dashboard_id:
                    res = (
                        self.client.table("dashboards")
                        .update({"title": title, "config_json": config_json, "project_id": pid, "updated_at": payload["updated_at"]})
                        .eq("id", dashboard_id)
                        .eq("user_id", user_id)
                        .execute()
                    )
                    if not res.data:
                        res = self.client.table("dashboards").insert(payload).execute()
                else:
                    res = self.client.table("dashboards").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Save dashboard returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("save_dashboard", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["dashboards"] = [d for d in store["dashboards"] if d.get("id") != payload["id"]]
            store["dashboards"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def delete_dashboard(self, user_id: str, dashboard_id: str, project_id: Optional[str] = None) -> bool:
        if self.client is not None:
            try:
                q = self.client.table("dashboards").delete().eq("id", dashboard_id).eq("user_id", user_id)
                if project_id:
                    q = q.eq("project_id", self.resolve_project_id(user_id, project_id))
                res = q.execute()
                return bool(res.data)
            except Exception as exc:
                self._raise_supabase_error("delete_dashboard", exc)

        deleted = False
        with self._lock:
            store = self._read_local(user_id)
            before = len(store["dashboards"])
            store["dashboards"] = [d for d in store["dashboards"] if d.get("id") != dashboard_id]
            if len(store["dashboards"]) < before:
                deleted = True
            self._write_local(user_id, store)
        return deleted

    # ------------------------------------------
    # Workflows CRUD (Project-Scoped)
    # ------------------------------------------
    def list_workflows(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("workflows")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("updated_at", desc=True)
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_workflows", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            items = [
                w for w in self._read_local(user_id).get("workflows", [])
                if self._matches_project(w, pid, default_id)
            ]
            return sorted(items, key=lambda w: str(w.get("updated_at", "")), reverse=True)

    def get_workflow(self, user_id: str, workflow_id: str, project_id: Optional[str] = None) -> Optional[Dict[str, Any]]:
        if self.client is not None:
            try:
                q = self.client.table("workflows").select("*").eq("id", workflow_id).eq("user_id", user_id)
                if project_id:
                    q = q.eq("project_id", self.resolve_project_id(user_id, project_id))
                res = q.execute()
                return res.data[0] if res.data else None
            except Exception as exc:
                self._raise_supabase_error("get_workflow", exc)

        with self._lock:
            for wf in self._read_local(user_id).get("workflows", []):
                if wf.get("id") == workflow_id:
                    if project_id and wf.get("project_id") and wf.get("project_id") != self.resolve_project_id(user_id, project_id):
                        continue
                    return wf
        return None

    def save_workflow(
        self,
        user_id: str,
        name: str,
        steps_json: List[Dict[str, Any]],
        workflow_id: Optional[str] = None,
        last_run_status: Optional[str] = None,
        last_run_logs: Optional[Any] = None,
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        item_id = workflow_id or str(uuid.uuid4())
        payload: Dict[str, Any] = {
            "id": item_id,
            "user_id": user_id,
            "project_id": pid,
            "name": name,
            "steps_json": steps_json,
            "last_run_status": last_run_status,
            "last_run_logs": last_run_logs if last_run_logs is not None else [],
            "updated_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                if workflow_id:
                    update_fields: Dict[str, Any] = {
                        "name": name,
                        "steps_json": steps_json,
                        "project_id": pid,
                        "updated_at": payload["updated_at"],
                    }
                    if last_run_status is not None:
                        update_fields["last_run_status"] = last_run_status
                    if last_run_logs is not None:
                        update_fields["last_run_logs"] = last_run_logs
                    res = (
                        self.client.table("workflows")
                        .update(update_fields)
                        .eq("id", workflow_id)
                        .eq("user_id", user_id)
                        .execute()
                    )
                    if not res.data:
                        res = self.client.table("workflows").insert(payload).execute()
                else:
                    res = self.client.table("workflows").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Save workflow returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("save_workflow", exc)

        with self._lock:
            store = self._read_local(user_id)
            prev = next((w for w in store["workflows"] if w.get("id") == payload["id"]), None)
            if prev:
                if last_run_status is None and prev.get("last_run_status") is not None:
                    payload["last_run_status"] = prev["last_run_status"]
                if last_run_logs is None and prev.get("last_run_logs") is not None:
                    payload["last_run_logs"] = prev["last_run_logs"]
            store["workflows"] = [w for w in store["workflows"] if w.get("id") != payload["id"]]
            store["workflows"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def update_workflow_run(
        self,
        user_id: str,
        workflow_id: str,
        last_run_status: str,
        last_run_logs: Any,
    ) -> Optional[Dict[str, Any]]:
        now = self._now_iso()
        if self.client is not None:
            try:
                res = (
                    self.client.table("workflows")
                    .update({
                        "last_run_status": last_run_status,
                        "last_run_logs": last_run_logs,
                        "updated_at": now,
                    })
                    .eq("id", workflow_id)
                    .eq("user_id", user_id)
                    .execute()
                )
                return res.data[0] if res.data else None
            except Exception as exc:
                self._raise_supabase_error("update_workflow_run", exc)

        updated: Optional[Dict[str, Any]] = None
        with self._lock:
            store = self._read_local(user_id)
            for wf in store["workflows"]:
                if wf.get("id") == workflow_id:
                    wf["last_run_status"] = last_run_status
                    wf["last_run_logs"] = last_run_logs
                    wf["updated_at"] = now
                    updated = wf
                    break
            self._write_local(user_id, store)
        return updated

    def delete_workflow(self, user_id: str, workflow_id: str, project_id: Optional[str] = None) -> bool:
        if self.client is not None:
            try:
                q = self.client.table("workflows").delete().eq("id", workflow_id).eq("user_id", user_id)
                if project_id:
                    q = q.eq("project_id", self.resolve_project_id(user_id, project_id))
                res = q.execute()
                return bool(res.data)
            except Exception as exc:
                self._raise_supabase_error("delete_workflow", exc)

        deleted = False
        with self._lock:
            store = self._read_local(user_id)
            before = len(store["workflows"])
            store["workflows"] = [w for w in store["workflows"] if w.get("id") != workflow_id]
            if len(store["workflows"]) < before:
                deleted = True
            self._write_local(user_id, store)
        return deleted

    # ------------------------------------------
    # Persistent Co-Pilot Conversations & Messages
    # ------------------------------------------
    def create_conversation(
        self,
        user_id: str,
        project_id: Optional[str] = None,
        title: str = "New Analysis",
        conversation_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        now = self._now_iso()
        payload = {
            "id": conversation_id or str(uuid.uuid4()),
            "user_id": user_id,
            "project_id": pid,
            "title": (title or "New Analysis").strip()[:120],
            "created_at": now,
            "updated_at": now,
        }
        if self.client is not None:
            try:
                res = self.client.table("conversations").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Insert into conversations returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("create_conversation", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["conversations"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def list_conversations(
        self,
        user_id: str,
        project_id: Optional[str] = None,
        include_stats: bool = False,
    ) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("conversations")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("updated_at", desc=True)
                    .execute()
                )
                convs = res.data or []
                if include_stats and convs:
                    cids = [c["id"] for c in convs]
                    m_res = (
                        self.client.table("conversation_messages")
                        .select("conversation_id, role, content, created_at")
                        .eq("user_id", user_id)
                        .in_("conversation_id", cids)
                        .order("created_at", desc=False)
                        .execute()
                    )
                    by_conv: Dict[str, List[Dict[str, Any]]] = {}
                    for m in m_res.data or []:
                        by_conv.setdefault(m["conversation_id"], []).append(m)
                    for c in convs:
                        msgs = by_conv.get(c["id"], [])
                        c["message_count"] = len(msgs)
                        c["last_message_preview"] = (msgs[-1]["content"][:120] if msgs else "")
                return convs
            except Exception as exc:
                self._raise_supabase_error("list_conversations", exc)

        with self._lock:
            store = self._read_local(user_id)
            convs = [c for c in store.get("conversations", []) if c.get("project_id") == pid]
            convs = sorted(convs, key=lambda c: str(c.get("updated_at", "")), reverse=True)
            if include_stats:
                all_msgs = store.get("conversation_messages", [])
                out = []
                for c in convs:
                    msgs = sorted(
                        [m for m in all_msgs if m.get("conversation_id") == c["id"]],
                        key=lambda m: str(m.get("created_at", "")),
                    )
                    out.append({
                        **c,
                        "message_count": len(msgs),
                        "last_message_preview": (msgs[-1]["content"][:120] if msgs else ""),
                    })
                return out
            return convs

    def get_conversation_with_messages(
        self,
        user_id: str,
        conversation_id: str,
    ) -> Optional[Dict[str, Any]]:
        if self.client is not None:
            try:
                c_res = (
                    self.client.table("conversations")
                    .select("*")
                    .eq("id", conversation_id)
                    .eq("user_id", user_id)
                    .execute()
                )
                if not c_res.data:
                    return None
                conv = c_res.data[0]
                m_res = (
                    self.client.table("conversation_messages")
                    .select("*")
                    .eq("conversation_id", conversation_id)
                    .eq("user_id", user_id)
                    .order("created_at", desc=False)
                    .execute()
                )
                return {"conversation": conv, "messages": m_res.data or []}
            except Exception as exc:
                self._raise_supabase_error("get_conversation_with_messages", exc)

        with self._lock:
            store = self._read_local(user_id)
            conv = next((c for c in store["conversations"] if c.get("id") == conversation_id), None)
            if conv is None:
                return None
            msgs = [
                m for m in store["conversation_messages"]
                if m.get("conversation_id") == conversation_id
            ]
            msgs.sort(key=lambda m: str(m.get("created_at", "")))
            return {"conversation": conv, "messages": msgs}

    def append_conversation_message(
        self,
        user_id: str,
        project_id: Optional[str],
        conversation_id: Optional[str],
        role: str,
        content: str,
        artifacts_json: Optional[Dict[str, Any]] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        conv_id = conversation_id
        now = self._now_iso()

        if not conv_id:
            title_preview = (content.strip()[:60] + "...") if len(content.strip()) > 60 else (content.strip() or "New Analysis")
            conv = self.create_conversation(user_id=user_id, project_id=pid, title=title_preview)
            conv_id = conv["id"]

        msg_payload = {
            "id": str(uuid.uuid4()),
            "conversation_id": conv_id,
            "user_id": user_id,
            "role": role,
            "content": content,
            "artifacts_json": artifacts_json or {},
            "created_at": now,
        }

        if self.client is not None:
            try:
                res = self.client.table("conversation_messages").insert(msg_payload).execute()
                if not res.data:
                    raise RuntimeError("Insert into conversation_messages returned empty data.")
                self.client.table("conversations").update({"updated_at": now}).eq("id", conv_id).eq("user_id", user_id).execute()
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("append_conversation_message", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["conversation_messages"].append(msg_payload)
            for c in store["conversations"]:
                if c.get("id") == conv_id:
                    c["updated_at"] = now
                    if role == "user" and c.get("title") in ("New Analysis", ""):
                        c["title"] = (content.strip()[:60] + "...") if len(content.strip()) > 60 else content.strip()
                    break
            self._write_local(user_id, store)

        return msg_payload

    def append_conversation_messages_batch(
        self,
        user_id: str,
        project_id: Optional[str],
        conversation_id: str,
        messages: List[Dict[str, Any]],
        update_timestamp: bool = True,
    ) -> List[Dict[str, Any]]:
        """Persist multiple conversation_messages in a single round-trip."""
        if not messages:
            return []
        now = self._now_iso()
        payloads = []
        for idx, m in enumerate(messages):
            payloads.append({
                "id": str(uuid.uuid4()),
                "conversation_id": conversation_id,
                "user_id": user_id,
                "role": m["role"],
                "content": m["content"],
                "artifacts_json": m.get("artifacts_json") or {},
                "created_at": self._now_iso() if idx == 0 else now,
            })

        if self.client is not None:
            try:
                res = self.client.table("conversation_messages").insert(payloads).execute()
                if not res.data:
                    raise RuntimeError("Batch insert into conversation_messages returned empty data.")
                if update_timestamp:
                    self.client.table("conversations").update({"updated_at": now}).eq("id", conversation_id).eq("user_id", user_id).execute()
                return res.data
            except Exception as exc:
                self._raise_supabase_error("append_conversation_messages_batch", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["conversation_messages"].extend(payloads)
            if update_timestamp:
                for c in store["conversations"]:
                    if c.get("id") == conversation_id:
                        c["updated_at"] = now
                        break
            self._write_local(user_id, store)

        return payloads

    def delete_conversation(self, user_id: str, conversation_id: str) -> bool:
        if self.client is not None:
            try:
                self.client.table("conversation_messages").delete().eq("conversation_id", conversation_id).eq("user_id", user_id).execute()
                res = self.client.table("conversations").delete().eq("id", conversation_id).eq("user_id", user_id).execute()
                return bool(res.data)
            except Exception as exc:
                self._raise_supabase_error("delete_conversation", exc)

        deleted = False
        with self._lock:
            store = self._read_local(user_id)
            before = len(store["conversations"])
            store["conversations"] = [c for c in store["conversations"] if c.get("id") != conversation_id]
            store["conversation_messages"] = [
                m for m in store["conversation_messages"] if m.get("conversation_id") != conversation_id
            ]
            if len(store["conversations"]) < before:
                deleted = True
            self._write_local(user_id, store)
        return deleted

    def delete_project_conversations(self, user_id: str, project_id: str) -> int:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                conv_res = (
                    self.client.table("conversations")
                    .select("id")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .execute()
                )
                conv_ids = [r["id"] for r in (conv_res.data or []) if r.get("id")]
                if conv_ids:
                    self.client.table("conversation_messages").delete().eq("user_id", user_id).in_("conversation_id", conv_ids).execute()
                res = self.client.table("conversations").delete().eq("user_id", user_id).eq("project_id", pid).execute()
                return len(res.data or conv_ids)
            except Exception as exc:
                self._raise_supabase_error("delete_project_conversations", exc)

        count = 0
        with self._lock:
            store = self._read_local(user_id)
            to_remove = {c.get("id") for c in store["conversations"] if c.get("project_id") == pid}
            count = len(to_remove)
            store["conversations"] = [c for c in store["conversations"] if c.get("project_id") != pid]
            store["conversation_messages"] = [
                m for m in store["conversation_messages"] if m.get("conversation_id") not in to_remove
            ]
            self._write_local(user_id, store)
        return count

    # ------------------------------------------
    # User Profiles
    # ------------------------------------------
    def get_profile(self, user_id: str) -> Dict[str, Any]:
        if self.client is not None:
            try:
                res = self.client.table("profiles").select("*").eq("user_id", user_id).execute()
                if res.data:
                    return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("get_profile", exc)

        with self._lock:
            store = self._read_local(user_id)
            if store["profiles"]:
                return store["profiles"][0]

        return {
            "user_id": user_id,
            "full_name": "",
            "role_title": "",
            "organization": "",
            "bio": "",
            "avatar_url": "",
            "updated_at": self._now_iso(),
        }

    def upsert_profile(
        self,
        user_id: str,
        full_name: str = "",
        role_title: str = "",
        organization: str = "",
        bio: str = "",
        avatar_url: str = "",
    ) -> Dict[str, Any]:
        payload = {
            "user_id": user_id,
            "full_name": full_name,
            "role_title": role_title,
            "organization": organization,
            "bio": bio,
            "avatar_url": avatar_url,
            "updated_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                res = self.client.table("profiles").upsert(payload, on_conflict="user_id").execute()
                if not res.data:
                    raise RuntimeError("Upsert into profiles returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("upsert_profile", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["profiles"] = [payload]
            self._write_local(user_id, store)
        return payload

    # ------------------------------------------
    # Notebooks CRUD (Project-Scoped)
    # ------------------------------------------
    def list_notebooks(self, user_id: str, project_id: Optional[str] = None) -> List[Dict[str, Any]]:
        pid = self.resolve_project_id(user_id, project_id)
        if self.client is not None:
            try:
                res = (
                    self.client.table("notebooks")
                    .select("*")
                    .eq("user_id", user_id)
                    .eq("project_id", pid)
                    .order("updated_at", desc=True)
                    .execute()
                )
                return res.data or []
            except Exception as exc:
                self._raise_supabase_error("list_notebooks", exc)

        with self._lock:
            default_id = str(self.ensure_default_project(user_id)["id"])
            items = [
                n for n in self._read_local(user_id).get("notebooks", [])
                if self._matches_project(n, pid, default_id)
            ]
            return sorted(items, key=lambda n: str(n.get("updated_at", "")), reverse=True)

    def save_notebook(
        self,
        user_id: str,
        title: str,
        cells_json: List[Dict[str, Any]],
        notebook_id: Optional[str] = None,
        project_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        pid = self.resolve_project_id(user_id, project_id)
        item_id = notebook_id or str(uuid.uuid4())
        payload = {
            "id": item_id,
            "user_id": user_id,
            "project_id": pid,
            "title": title,
            "cells_json": cells_json,
            "updated_at": self._now_iso(),
        }
        if self.client is not None:
            try:
                if notebook_id:
                    res = (
                        self.client.table("notebooks")
                        .update({"title": title, "cells_json": cells_json, "project_id": pid, "updated_at": payload["updated_at"]})
                        .eq("id", notebook_id)
                        .eq("user_id", user_id)
                        .execute()
                    )
                    if not res.data:
                        res = self.client.table("notebooks").insert(payload).execute()
                else:
                    res = self.client.table("notebooks").insert(payload).execute()
                if not res.data:
                    raise RuntimeError("Save notebook returned empty data.")
                return res.data[0]
            except Exception as exc:
                self._raise_supabase_error("save_notebook", exc)

        with self._lock:
            store = self._read_local(user_id)
            store["notebooks"] = [n for n in store["notebooks"] if n.get("id") != payload["id"]]
            store["notebooks"].insert(0, payload)
            self._write_local(user_id, store)
        return payload

    def delete_notebook(self, user_id: str, notebook_id: str, project_id: Optional[str] = None) -> bool:
        if self.client is not None:
            try:
                q = self.client.table("notebooks").delete().eq("id", notebook_id).eq("user_id", user_id)
                if project_id:
                    q = q.eq("project_id", self.resolve_project_id(user_id, project_id))
                res = q.execute()
                return bool(res.data)
            except Exception as exc:
                self._raise_supabase_error("delete_notebook", exc)

        deleted = False
        with self._lock:
            store = self._read_local(user_id)
            before = len(store["notebooks"])
            store["notebooks"] = [n for n in store["notebooks"] if n.get("id") != notebook_id]
            if len(store["notebooks"]) < before:
                deleted = True
            self._write_local(user_id, store)
        return deleted


metadata_store = MetadataStore()
