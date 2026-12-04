from __future__ import annotations

import io
import json
import logging
import os
import re
import tempfile
import threading
import time
from datetime import datetime
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Set, Tuple, Union

if TYPE_CHECKING:
    import pandas as pd

duckdb: Any = None
np: Any = None
pd: Any = None


def _ensure_lakehouse_deps() -> None:
    """Lazy-load DuckDB, NumPy, and Pandas on first lakehouse call to keep cold-boot ultra-light."""
    global duckdb, np, pd
    if duckdb is not None:
        return
    import duckdb as _duckdb
    import numpy as _np
    import pandas as _pd

    duckdb = _duckdb
    np = _np
    pd = _pd


MEDALLION_SCHEMAS = ("bronze", "silver", "gold")
DEFAULT_LAYER_ORDERS = {"bronze": 1, "silver": 2, "gold": 3}
RESERVED_SCHEMA_NAMES = {"meta", "main", "temp", "information_schema", "pg_catalog", "system"}


def sanitize_identifier(name: str) -> str:
    """Convert arbitrary filenames or strings into clean SQL-safe identifiers."""
    base = os.path.splitext(str(name))[0]
    cleaned = re.sub(r"[^a-zA-Z0-9_]+", "_", base).strip("_").lower()
    if not cleaned or cleaned[0].isdigit():
        cleaned = f"tbl_{cleaned}"
    return cleaned


def read_uploaded_file(file_or_path: Union[str, Any], filename: Optional[str] = None) -> pd.DataFrame:
    """Load CSV, JSON, Parquet, or Excel files into a clean DataFrame."""
    _ensure_lakehouse_deps()
    name = filename or (file_or_path if isinstance(file_or_path, str) else getattr(file_or_path, "name", "data.csv"))
    ext = os.path.splitext(name)[1].lower()

    if hasattr(file_or_path, "seek"):
        file_or_path.seek(0)

    if ext == ".csv":
        last_err = None
        for enc in ("utf-8", "utf-8-sig", "latin1", "cp1252"):
            try:
                if hasattr(file_or_path, "seek"):
                    file_or_path.seek(0)
                df = pd.read_csv(file_or_path, encoding=enc)
                break
            except Exception as e:
                last_err = e
        else:
            raise ValueError(f"Failed to decode CSV: {last_err}")
    elif ext == ".json":
        try:
            df = pd.read_json(file_or_path)
        except ValueError:
            if hasattr(file_or_path, "seek"):
                file_or_path.seek(0)
            df = pd.read_json(file_or_path, lines=True)
    elif ext in (".parquet", ".pq"):
        df = pd.read_parquet(file_or_path)
    elif ext in (".xlsx", ".xls"):
        df = pd.read_excel(file_or_path)
    else:
        raise ValueError(f"Unsupported file format '{ext}'. Supported: CSV, JSON, Parquet, Excel.")

    df.columns = [re.sub(r"\s+", "_", str(c).strip()) for c in df.columns]
    return normalize_df_for_duckdb(df)


def ensure_pandas(res: Any) -> pd.DataFrame:
    """Safely convert DuckDB relations, PyArrow tables, or DataFrames into a pandas DataFrame."""
    _ensure_lakehouse_deps()
    if isinstance(res, pd.DataFrame):
        return res
    if hasattr(res, "df"):
        return res.df()
    if hasattr(res, "to_pandas"):
        return res.to_pandas()
    if hasattr(res, "fetchdf"):
        return res.fetchdf()
    return pd.DataFrame(res)


def normalize_df_for_duckdb(df: pd.DataFrame) -> pd.DataFrame:
    """Convert Pandas 3.0 StringDtype ('str') columns to object so DuckDB 1.0 can register them natively."""
    _ensure_lakehouse_deps()
    out = df.copy()
    for col in out.columns:
        dtype_name = str(out[col].dtype)
        if dtype_name in ("str", "string") or isinstance(out[col].dtype, pd.StringDtype):
            out[col] = out[col].astype(object)
    return out


class LakehouseManager:
    """Persistent per-tenant, per-project DuckDB lakehouse managing Bronze, Silver, Gold, and custom layers."""

    def __init__(self, user_id: str = "default", project_id: str = "default", db_path: Optional[str] = None):
        _ensure_lakehouse_deps()
        safe_uid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(user_id or "default")).strip("_") or "default"
        safe_pid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(project_id or "default")).strip("_") or "default"
        self.user_id = safe_uid
        self.project_id = safe_pid

        if db_path is None:
            env_path = os.getenv("LAKEHOUSE_DB_PATH")
            if env_path:
                db_path = env_path
            else:
                workspace_root = os.path.join(tempfile.gettempdir(), "vektor_workspaces", safe_uid)
                os.makedirs(workspace_root, exist_ok=True)
                db_path = os.path.join(workspace_root, f"{safe_pid}.duckdb")

        os.makedirs(os.path.dirname(os.path.abspath(db_path)), exist_ok=True)
        self.db_path = db_path
        self._lock = threading.RLock()
        self.conn = duckdb.connect(self.db_path)
        self._init_schemas()

    def _init_schemas(self) -> None:
        with self._lock:
            for schema in (*MEDALLION_SCHEMAS, "meta"):
                self.conn.execute(f"CREATE SCHEMA IF NOT EXISTS {schema}")

            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS meta.custom_layers (
                    layer_name VARCHAR PRIMARY KEY,
                    layer_order INTEGER,
                    description VARCHAR,
                    created_at TIMESTAMP
                )
            """)

            for default_name, default_order in DEFAULT_LAYER_ORDERS.items():
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO meta.custom_layers (layer_name, layer_order, description, created_at)
                    VALUES (?, ?, ?, ?)
                    """,
                    [default_name, default_order, f"Default {default_name} Medallion layer", datetime.utcnow()],
                )

            # Re-ensure schemas for any previously registered custom layers on reopen
            existing_layers = ensure_pandas(self.conn.execute("SELECT layer_name FROM meta.custom_layers"))
            for _, row in existing_layers.iterrows():
                lname = sanitize_identifier(row["layer_name"])
                if lname not in RESERVED_SCHEMA_NAMES:
                    self.conn.execute(f"CREATE SCHEMA IF NOT EXISTS {lname}")

            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS meta.table_lineage (
                    target_fqn VARCHAR PRIMARY KEY,
                    schema_name VARCHAR,
                    table_name VARCHAR,
                    source_fqn VARCHAR,
                    transformation_type VARCHAR,
                    quality_score DOUBLE,
                    row_count BIGINT,
                    col_count BIGINT,
                    column_lineage_json VARCHAR,
                    sql_or_notes VARCHAR,
                    layer_order INTEGER DEFAULT 1,
                    transformations_applied_json VARCHAR DEFAULT '[]',
                    updated_at TIMESTAMP
                )
            """)

            # Safe incremental DuckDB column migration for pre-existing workspace files
            for alter_sql in (
                "ALTER TABLE meta.table_lineage ADD COLUMN IF NOT EXISTS layer_order INTEGER DEFAULT 1",
                "ALTER TABLE meta.table_lineage ADD COLUMN IF NOT EXISTS transformations_applied_json VARCHAR DEFAULT '[]'",
            ):
                try:
                    self.conn.execute(alter_sql)
                except Exception:
                    pass

            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS meta.workflow_runs (
                    run_id VARCHAR PRIMARY KEY,
                    pipeline_name VARCHAR,
                    status VARCHAR,
                    steps_json VARCHAR,
                    logs VARCHAR,
                    duration_sec DOUBLE,
                    started_at TIMESTAMP
                )
            """)

            self.conn.execute("""
                CREATE TABLE IF NOT EXISTS meta.automl_experiments (
                    run_id VARCHAR PRIMARY KEY,
                    table_fqn VARCHAR,
                    target_column VARCHAR,
                    task_type VARCHAR,
                    model_name VARCHAR,
                    metrics_json VARCHAR,
                    hyperparams_json VARCHAR,
                    artifact_path VARCHAR,
                    created_at TIMESTAMP
                )
            """)

    def register_layer(self, layer_name: str, layer_order: Optional[int] = None, description: str = "") -> Dict[str, Any]:
        """Create or update a Medallion or custom DuckDB schema layer."""
        clean_name = sanitize_identifier(layer_name)
        if clean_name in RESERVED_SCHEMA_NAMES:
            raise ValueError(f"Layer name '{clean_name}' is reserved.")

        with self._lock:
            if layer_order is None:
                if clean_name in DEFAULT_LAYER_ORDERS:
                    resolved_order = DEFAULT_LAYER_ORDERS[clean_name]
                else:
                    max_row = self.conn.execute("SELECT COALESCE(MAX(layer_order), 3) FROM meta.custom_layers").fetchone()
                    resolved_order = int(max_row[0]) + 1
            else:
                resolved_order = max(1, int(layer_order))

            self.conn.execute(f"CREATE SCHEMA IF NOT EXISTS {clean_name}")
            now = datetime.utcnow()
            self.conn.execute(
                """
                INSERT OR REPLACE INTO meta.custom_layers (layer_name, layer_order, description, created_at)
                VALUES (?, ?, ?, ?)
                """,
                [clean_name, resolved_order, description or "", now],
            )
            return {
                "layer_name": clean_name,
                "layer_order": resolved_order,
                "description": description or "",
                "is_default": clean_name in DEFAULT_LAYER_ORDERS,
            }

    def list_layers(self) -> List[Dict[str, Any]]:
        """List all registered layers (Bronze, Silver, Gold + custom layers) sorted by layer_order."""
        with self._lock:
            df = ensure_pandas(
                self.conn.execute(
                    "SELECT layer_name, layer_order, description, created_at FROM meta.custom_layers ORDER BY layer_order ASC, layer_name ASC"
                )
            )
        layers: List[Dict[str, Any]] = []
        seen = set()
        for _, row in df.iterrows():
            name = str(row["layer_name"]).lower()
            seen.add(name)
            layers.append({
                "layer_name": name,
                "layer_order": int(row["layer_order"] or DEFAULT_LAYER_ORDERS.get(name, 4)),
                "description": str(row.get("description") or ""),
                "is_default": name in DEFAULT_LAYER_ORDERS,
            })
        for name, order in DEFAULT_LAYER_ORDERS.items():
            if name not in seen:
                layers.append({
                    "layer_name": name,
                    "layer_order": order,
                    "description": f"Default {name} Medallion layer",
                    "is_default": True,
                })
        layers.sort(key=lambda x: (x["layer_order"], x["layer_name"]))
        return layers

    def get_layer_order(self, layer_name: str) -> int:
        clean = (layer_name or "").strip().lower()
        for layer in self.list_layers():
            if layer["layer_name"] == clean:
                return int(layer["layer_order"])
        return DEFAULT_LAYER_ORDERS.get(clean, 4)

    def ingest_to_bronze(
        self,
        df: pd.DataFrame,
        table_name: str,
        source_file: str = "uploaded_file",
    ) -> Dict[str, Any]:
        """Ingest raw DataFrame into the Bronze schema with ingestion metadata."""
        tbl = sanitize_identifier(table_name)
        fqn = f"bronze.{tbl}"
        raw_df = normalize_df_for_duckdb(df.copy())
        raw_df["_ingested_at"] = datetime.utcnow()
        raw_df["_source_file"] = str(source_file)
        raw_df = normalize_df_for_duckdb(raw_df)

        with self._lock:
            self.conn.register("_tmp_bronze_df", raw_df)
            self.conn.execute(f"CREATE OR REPLACE TABLE {fqn} AS SELECT * FROM _tmp_bronze_df")
            self.conn.unregister("_tmp_bronze_df")

            audit_score = self._compute_quality_score(raw_df)
            col_lineage = {col: {"source": source_file, "rule": "raw_ingest"} for col in raw_df.columns}
            self._upsert_lineage(
                target_fqn=fqn,
                schema_name="bronze",
                table_name=tbl,
                source_fqn=f"file://{source_file}",
                transformation_type="RAW_INGESTION",
                quality_score=audit_score,
                row_count=len(raw_df),
                col_count=len(raw_df.columns),
                column_lineage=col_lineage,
                notes=f"Ingested from {source_file}",
            )

        return {
            "fqn": fqn,
            "rows": len(raw_df),
            "columns": len(raw_df.columns),
            "quality_score": audit_score,
        }

    def promote_to_silver(
        self,
        bronze_table: str,
        silver_table: Optional[str] = None,
        drop_duplicates: bool = True,
        impute_nulls: bool = True,
        flag_outliers: bool = True,
        cast_dates: bool = True,
    ) -> Dict[str, Any]:
        """Apply automated data quality cleaning and promote a Bronze table to Silver."""
        src_name = bronze_table.split(".")[-1]
        tgt_name = sanitize_identifier(silver_table) if silver_table else f"{src_name.replace('_raw', '')}_clean"
        src_fqn = f"bronze.{src_name}"
        tgt_fqn = f"silver.{tgt_name}"

        df = self.get_table_df("bronze", src_name)
        before_score = self._compute_quality_score(df)

        # Strip ingestion metadata columns from analytical cleaning while tracking silver timestamp
        meta_cols = [c for c in ("_ingested_at", "_source_file") if c in df.columns]
        work_df = df.drop(columns=meta_cols).copy()

        lineage_map: Dict[str, Dict[str, str]] = {}
        for col in work_df.columns:
            lineage_map[col] = {"source": f"{src_fqn}.{col}", "rule": "pass_through"}

        removed_dups = 0
        if drop_duplicates:
            before_len = len(work_df)
            work_df = work_df.drop_duplicates().reset_index(drop=True)
            removed_dups = before_len - len(work_df)

        if cast_dates:
            for col in work_df.columns:
                if work_df[col].dtype == object or str(work_df[col].dtype) == "str":
                    if any(k in col.lower() for k in ("date", "time", "timestamp")):
                        parsed = pd.to_datetime(work_df[col], errors="coerce")
                        if parsed.notna().sum() > len(work_df) * 0.6:
                            work_df[col] = parsed
                            lineage_map[col]["rule"] = "cast_timestamp"

        imputed_count = 0
        if impute_nulls:
            for col in work_df.columns:
                nulls = int(work_df[col].isna().sum())
                if nulls > 0:
                    if pd.api.types.is_numeric_dtype(work_df[col]):
                        fill_val = work_df[col].median()
                        work_df[col] = work_df[col].fillna(fill_val)
                        lineage_map[col]["rule"] = f"impute_median({round(float(fill_val), 2)})"
                    elif pd.api.types.is_datetime64_any_dtype(work_df[col]):
                        fill_val = work_df[col].mode().iloc[0] if not work_df[col].mode().empty else pd.Timestamp.utcnow()
                        work_df[col] = work_df[col].fillna(fill_val)
                        lineage_map[col]["rule"] = "impute_mode_date"
                    else:
                        mode_vals = work_df[col].mode()
                        fill_val = str(mode_vals.iloc[0]) if not mode_vals.empty else "Unknown"
                        work_df[col] = work_df[col].fillna(fill_val)
                        lineage_map[col]["rule"] = f"impute_mode('{fill_val}')"
                    imputed_count += nulls

        outlier_rows = 0
        if flag_outliers:
            num_cols = work_df.select_dtypes(include=[np.number]).columns.tolist()
            outlier_mask = pd.Series(False, index=work_df.index)
            for col in num_cols:
                q1 = work_df[col].quantile(0.25)
                q3 = work_df[col].quantile(0.75)
                iqr = q3 - q1
                if iqr > 0:
                    col_out = (work_df[col] < (q1 - 1.5 * iqr)) | (work_df[col] > (q3 + 1.5 * iqr))
                    outlier_mask = outlier_mask | col_out
            work_df["_is_outlier"] = outlier_mask
            outlier_rows = int(outlier_mask.sum())
            lineage_map["_is_outlier"] = {"source": "derived(IQR_1.5x)", "rule": "outlier_flag"}

        work_df["_silver_processed_at"] = datetime.utcnow()
        lineage_map["_silver_processed_at"] = {"source": "system", "rule": "audit_timestamp"}

        after_score = self._compute_quality_score(work_df)
        work_df = normalize_df_for_duckdb(work_df)

        with self._lock:
            self.conn.register("_tmp_silver_df", work_df)
            self.conn.execute(f"CREATE OR REPLACE TABLE {tgt_fqn} AS SELECT * FROM _tmp_silver_df")
            self.conn.unregister("_tmp_silver_df")

            applied_steps: List[Dict[str, Any]] = []
            if drop_duplicates:
                applied_steps.append({"id": "drop_duplicates", "params": {}})
            if cast_dates:
                applied_steps.append({"id": "parse_dates", "params": {}})
            if impute_nulls:
                applied_steps.append({"id": "impute_missing", "params": {"strategy": "median_mode"}})
            if flag_outliers:
                applied_steps.append({"id": "flag_or_remove_outliers", "params": {"mode": "flag", "iqr_multiplier": 1.5}})

            notes = (
                f"Removed {removed_dups} duplicates, imputed {imputed_count} nulls, "
                f"flagged {outlier_rows} IQR outlier rows."
            )
            self._upsert_lineage(
                target_fqn=tgt_fqn,
                schema_name="silver",
                table_name=tgt_name,
                source_fqn=src_fqn,
                transformation_type="SILVER_CLEANING",
                quality_score=after_score,
                row_count=len(work_df),
                col_count=len(work_df.columns),
                column_lineage=lineage_map,
                notes=notes,
                layer_order=2,
                transformations_applied=applied_steps,
            )

        return {
            "source": src_fqn,
            "target": tgt_fqn,
            "rows": len(work_df),
            "columns": len(work_df.columns),
            "duplicates_removed": removed_dups,
            "nulls_imputed": imputed_count,
            "outliers_flagged": outlier_rows,
            "quality_before": before_score,
            "quality_after": after_score,
            "transformations_applied": applied_steps,
        }

    def create_gold_from_sql(
        self,
        gold_table: str,
        sql_query: str,
        source_fqn: str = "silver",
        description: str = "Custom Gold SQL Aggregation",
    ) -> Dict[str, Any]:
        """Materialize a Gold-layer business table or analytical view from a SQL SELECT query."""
        tgt_name = sanitize_identifier(gold_table)
        tgt_fqn = f"gold.{tgt_name}"
        clean_sql = sql_query.strip().rstrip(";")
        applied_steps = [{"id": "sql_query", "params": {"sql": clean_sql, "description": description}}]

        with self._lock:
            self.conn.execute(f"CREATE OR REPLACE TABLE {tgt_fqn} AS {clean_sql}")
            df = ensure_pandas(self.conn.execute(f"SELECT * FROM {tgt_fqn}"))
            col_lineage = {col: {"source": source_fqn, "rule": "sql_aggregation"} for col in df.columns}
            score = self._compute_quality_score(df)

            self._upsert_lineage(
                target_fqn=tgt_fqn,
                schema_name="gold",
                table_name=tgt_name,
                source_fqn=source_fqn,
                transformation_type="GOLD_AGGREGATION",
                quality_score=score,
                row_count=len(df),
                col_count=len(df.columns),
                column_lineage=col_lineage,
                notes=f"{description}\nSQL: {clean_sql}",
                layer_order=3,
                transformations_applied=applied_steps,
            )

        return {
            "target": tgt_fqn,
            "rows": len(df),
            "columns": len(df.columns),
            "quality_score": score,
            "transformations_applied": applied_steps,
        }

    def auto_build_gold_star_schema(self, silver_table: str) -> List[Dict[str, Any]]:
        """Automatically generate a Gold aggregated summary and star-schema fact table from a Silver table."""
        src_name = silver_table.split(".")[-1]
        src_fqn = f"silver.{src_name}"
        df = self.get_table_df("silver", src_name)

        num_cols = [c for c in df.select_dtypes(include=[np.number]).columns if not c.startswith("_")]
        cat_cols = [
            c for c in df.columns
            if c not in num_cols and not c.startswith("_") and not pd.api.types.is_datetime64_any_dtype(df[c])
            and not pd.api.types.is_bool_dtype(df[c])
        ]
        # Prefer low-cardinality dimensions (2..30 distinct values)
        dim_cols = [c for c in cat_cols if 2 <= df[c].nunique() <= 30]

        results = []
        if dim_cols and num_cols:
            group_col = dim_cols[0]
            metrics = num_cols[:4]
            agg_exprs = ", ".join([f'ROUND(SUM("{m}"), 2) AS total_{sanitize_identifier(m)}, ROUND(AVG("{m}"), 2) AS avg_{sanitize_identifier(m)}' for m in metrics])
            sql = f'SELECT "{group_col}", COUNT(*) AS record_count, {agg_exprs} FROM {src_fqn} GROUP BY "{group_col}" ORDER BY record_count DESC'
            gold_name = f"{src_name.replace('_clean', '')}_kpi_by_{sanitize_identifier(group_col)}"
            res = self.create_gold_from_sql(
                gold_table=gold_name,
                sql_query=sql,
                source_fqn=src_fqn,
                description=f"Auto-aggregated KPI summary grouped by {group_col}",
            )
            results.append(res)

        # Also materialize an analytical fact view excluding internal system metadata
        clean_cols = [f'"{c}"' for c in df.columns if not c.startswith("_silver_")]
        fact_sql = f"SELECT {', '.join(clean_cols)} FROM {src_fqn}"
        fact_name = f"fact_{src_name.replace('_clean', '')}"
        res_fact = self.create_gold_from_sql(
            gold_table=fact_name,
            sql_query=fact_sql,
            source_fqn=src_fqn,
            description="Business-ready analytical fact table",
        )
        results.append(res_fact)
        return results

    def _compute_quality_score(self, df: pd.DataFrame) -> float:
        if df.empty:
            return 0.0
        total_cells = df.shape[0] * df.shape[1]
        missing = int(df.isna().sum().sum())
        completeness = (total_cells - missing) / total_cells if total_cells else 1.0
        dup_ratio = df.duplicated().sum() / len(df) if len(df) else 0.0
        score = (completeness * 0.7 + (1.0 - dup_ratio) * 0.3) * 100.0
        return round(float(score), 2)

    def _upsert_lineage(
        self,
        target_fqn: str,
        schema_name: str,
        table_name: str,
        source_fqn: str,
        transformation_type: str,
        quality_score: float,
        row_count: int,
        col_count: int,
        column_lineage: Dict[str, Any],
        notes: str,
        layer_order: Optional[int] = None,
        transformations_applied: Optional[List[Dict[str, Any]]] = None,
    ) -> None:
        resolved_order = int(layer_order) if layer_order is not None else self.get_layer_order(schema_name)
        transforms_json = json.dumps(transformations_applied or [])
        self.conn.execute(
            """
            INSERT OR REPLACE INTO meta.table_lineage
            (target_fqn, schema_name, table_name, source_fqn, transformation_type,
             quality_score, row_count, col_count, column_lineage_json, sql_or_notes,
             layer_order, transformations_applied_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                target_fqn,
                schema_name,
                table_name,
                source_fqn,
                transformation_type,
                quality_score,
                row_count,
                col_count,
                json.dumps(column_lineage),
                notes,
                resolved_order,
                transforms_json,
                datetime.utcnow(),
            ],
        )

    def resolve_table_fqn(self, table_name: str) -> str:
        """Resolve a possibly unqualified table name into schema.table using registered catalog tables."""
        cleaned = (table_name or "").strip()
        if "." in cleaned:
            s, t = cleaned.split(".", 1)
            return f"{s.strip().lower()}.{t.strip().lower()}"

        target_lower = cleaned.lower()
        cat = self.list_catalog()
        for layer_items in cat.values():
            for item in layer_items:
                if item["table"].lower() == target_lower or item["fqn"].lower() == target_lower:
                    return item["fqn"]
        return f"bronze.{sanitize_identifier(cleaned)}"

    def recommend_transformations(self, table_name: str) -> Dict[str, Any]:
        """Profile a dataset and return auto-recommended + configurable transformation steps."""
        fqn = self.resolve_table_fqn(table_name)
        schema_name, tbl_name = fqn.split(".", 1)
        df = self.get_table_df(schema_name, tbl_name)

        total_rows = len(df)
        analytical_cols = [c for c in df.columns if not c.startswith("_")]
        dup_count = int(df[analytical_cols].duplicated().sum()) if analytical_cols and not df.empty else 0

        cols_with_nulls: List[str] = []
        total_nulls = 0
        for col in analytical_cols:
            n = int(df[col].isna().sum())
            if n > 0:
                cols_with_nulls.append(col)
                total_nulls += n

        text_cols: List[str] = []
        messy_text_cols: List[str] = []
        date_candidate_cols: List[str] = []

        for col in analytical_cols:
            s = df[col]
            if pd.api.types.is_numeric_dtype(s) or pd.api.types.is_datetime64_any_dtype(s) or pd.api.types.is_bool_dtype(s):
                continue
            non_null = s.dropna().astype(str)
            if non_null.empty:
                continue
            text_cols.append(col)

            has_ws = bool((non_null != non_null.str.strip()).any())
            non_empty = non_null[non_null.str.strip() != ""]
            has_mixed_case = False
            if not non_empty.empty:
                # Flag mixed inconsistent casing (neither all lower, all upper, nor title case consistently)
                lower_n = int((non_empty == non_empty.str.lower()).sum())
                upper_n = int((non_empty == non_empty.str.upper()).sum())
                title_n = int((non_empty == non_empty.str.title()).sum())
                dominant = max(lower_n, upper_n, title_n)
                if 0 < dominant < len(non_empty):
                    has_mixed_case = True
            if has_ws or has_mixed_case:
                messy_text_cols.append(col)

            sample = non_empty.head(200)
            if len(sample) > 0:
                if any(k in col.lower() for k in ("date", "time", "timestamp", "created", "updated")):
                    parsed = pd.to_datetime(sample, errors="coerce")
                    if parsed.notna().sum() >= len(sample) * 0.6:
                        date_candidate_cols.append(col)
                else:
                    # Also detect ISO/slash date-like strings even without 'date' in column name
                    date_like_ratio = sample.str.match(r"^\d{4}[-/]\d{1,2}[-/]\d{1,2}").mean()
                    if date_like_ratio >= 0.7:
                        date_candidate_cols.append(col)

        num_cols = [c for c in analytical_cols if pd.api.types.is_numeric_dtype(df[c]) and not pd.api.types.is_bool_dtype(df[c])]
        cat_cols = [c for c in analytical_cols if c not in num_cols and c not in date_candidate_cols and not pd.api.types.is_datetime64_any_dtype(df[c])]

        outlier_cols: List[str] = []
        total_outliers = 0
        for col in num_cols:
            series = df[col].dropna()
            if len(series) < 4:
                continue
            q1 = series.quantile(0.25)
            q3 = series.quantile(0.75)
            iqr = q3 - q1
            if iqr > 0:
                out_cnt = int(((series < (q1 - 1.5 * iqr)) | (series > (q3 + 1.5 * iqr))).sum())
                if out_cnt > 0:
                    outlier_cols.append(col)
                    total_outliers += out_cnt

        recommendations = [
            {
                "id": "drop_duplicates",
                "name": "Drop Duplicate Rows",
                "description": f"Found {dup_count} exact duplicate row(s)." if dup_count > 0 else "No duplicate rows detected.",
                "recommended": dup_count > 0,
                "params": {"subset": []},
            },
            {
                "id": "impute_missing",
                "name": "Impute Missing Values",
                "description": (
                    f"Detected {total_nulls} missing cell(s) across {len(cols_with_nulls)} column(s): {', '.join(cols_with_nulls[:5])}."
                    if total_nulls > 0
                    else "No missing values detected."
                ),
                "recommended": total_nulls > 0,
                "params": {"strategy": "median_mode", "columns": cols_with_nulls},
            },
            {
                "id": "standardize_text",
                "name": "Standardize Text & Trim Whitespace",
                "description": (
                    f"Found whitespace or inconsistent casing in {', '.join(messy_text_cols[:5])}."
                    if messy_text_cols
                    else "Text columns have consistent whitespace and casing."
                ),
                "recommended": len(messy_text_cols) > 0,
                "params": {"case": "title", "trim": True, "columns": messy_text_cols or text_cols[:3]},
            },
            {
                "id": "parse_dates",
                "name": "Parse & Cast Date Strings",
                "description": (
                    f"Detected parseable date/time string column(s): {', '.join(date_candidate_cols[:5])}."
                    if date_candidate_cols
                    else "No unparsed date string columns detected."
                ),
                "recommended": len(date_candidate_cols) > 0,
                "params": {"columns": date_candidate_cols},
            },
            {
                "id": "flag_or_remove_outliers",
                "name": "IQR Outlier Handling",
                "description": (
                    f"Detected {total_outliers} IQR outlier value(s) in {', '.join(outlier_cols[:5])}."
                    if total_outliers > 0
                    else "No significant numeric IQR outliers detected."
                ),
                "recommended": total_outliers > 0,
                "params": {"mode": "flag", "iqr_multiplier": 1.5, "columns": outlier_cols},
            },
            {
                "id": "normalize_numeric",
                "name": "Normalize / Scale Numeric Columns",
                "description": f"Scale {len(num_cols)} numeric column(s) via Z-score or Min-Max (ideal for ML-ready layers).",
                "recommended": False,
                "params": {"method": "zscore", "columns": num_cols},
            },
            {
                "id": "filter_condition",
                "name": "Filter Rows by Condition",
                "description": "Keep rows matching a column comparison rule or expression.",
                "recommended": False,
                "params": {
                    "column": num_cols[0] if num_cols else (analytical_cols[0] if analytical_cols else ""),
                    "operator": ">",
                    "value": "0",
                },
            },
            {
                "id": "select_columns",
                "name": "Select / Prune Columns",
                "description": f"Choose which of the {len(df.columns)} column(s) to carry forward.",
                "recommended": False,
                "params": {"columns": analytical_cols},
            },
            {
                "id": "group_aggregate",
                "name": "Group & Aggregate Metrics",
                "description": (
                    f"Roll up numeric metrics ({', '.join(num_cols[:2])}) by dimension ({cat_cols[0]})."
                    if cat_cols and num_cols
                    else "Group records by categorical columns and compute summary aggregations."
                ),
                "recommended": False,
                "params": {
                    "group_by": cat_cols[:1],
                    "aggregations": [{"column": num_cols[0], "agg": "sum"}] if cat_cols and num_cols else [],
                },
            },
        ]

        return {
            "table": fqn,
            "row_count": total_rows,
            "column_count": len(df.columns),
            "profile": {
                "columns": df.columns.tolist(),
                "analytical_columns": analytical_cols,
                "numeric_columns": num_cols,
                "categorical_columns": cat_cols,
                "text_columns": text_cols,
                "date_candidate_columns": date_candidate_cols,
                "duplicate_rows": dup_count,
                "missing_cells": total_nulls,
                "outlier_values": total_outliers,
            },
            "recommendations": recommendations,
        }

    def transform_dataset(
        self,
        source_table: str,
        target_layer: str,
        target_table_name: Optional[str] = None,
        selected_transformations: Optional[List[Union[str, Dict[str, Any]]]] = None,
    ) -> Dict[str, Any]:
        """Apply selectable + parameterized transformations and materialize the result into target_layer."""
        src_fqn = self.resolve_table_fqn(source_table)
        src_schema, src_tbl = src_fqn.split(".", 1)

        clean_layer = sanitize_identifier(target_layer)
        if clean_layer in RESERVED_SCHEMA_NAMES:
            raise ValueError(f"Target layer '{clean_layer}' is reserved.")

        # Ensure target schema is registered in custom_layers + DuckDB
        existing_names = {l["layer_name"] for l in self.list_layers()}
        if clean_layer not in existing_names:
            self.register_layer(clean_layer)
        target_order = self.get_layer_order(clean_layer)

        tgt_tbl = sanitize_identifier(target_table_name) if target_table_name else f"{src_tbl.replace('_raw', '')}_{clean_layer}"
        tgt_fqn = f"{clean_layer}.{tgt_tbl}"

        df = self.get_table_df(src_schema, src_tbl)
        before_score = self._compute_quality_score(df)

        # Strip raw ingestion audit columns by default unless explicitly preserved
        meta_cols = [c for c in ("_ingested_at", "_source_file") if c in df.columns]
        work_df = df.drop(columns=meta_cols).copy() if meta_cols else df.copy()

        lineage_map: Dict[str, Dict[str, str]] = {
            col: {"source": f"{src_fqn}.{col}", "rule": "pass_through"}
            for col in work_df.columns
        }

        steps_applied: List[Dict[str, Any]] = []
        notes_parts: List[str] = []

        for raw_step in selected_transformations or []:
            if isinstance(raw_step, str):
                step_id = raw_step.strip().lower()
                params: Dict[str, Any] = {}
                enabled = True
            else:
                step_id = str(raw_step.get("id") or raw_step.get("type") or "").strip().lower()
                params = raw_step.get("params") or {}
                enabled = bool(raw_step.get("enabled", True))

            if not enabled or not step_id:
                continue

            if step_id == "drop_duplicates":
                subset = [c for c in (params.get("subset") or []) if c in work_df.columns] or None
                before_n = len(work_df)
                work_df = work_df.drop_duplicates(subset=subset).reset_index(drop=True)
                removed = before_n - len(work_df)
                msg = f"Removed {removed} duplicate row(s)"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "impute_missing":
                strategy = str(params.get("strategy") or "median_mode").lower()
                target_cols = [c for c in (params.get("columns") or work_df.columns.tolist()) if c in work_df.columns]
                imputed = 0
                if strategy == "drop":
                    before_n = len(work_df)
                    work_df = work_df.dropna(subset=target_cols).reset_index(drop=True)
                    imputed = before_n - len(work_df)
                    msg = f"Dropped {imputed} row(s) with missing values"
                else:
                    for col in target_cols:
                        null_cnt = int(work_df[col].isna().sum())
                        if null_cnt == 0:
                            continue
                        if pd.api.types.is_numeric_dtype(work_df[col]) and not pd.api.types.is_bool_dtype(work_df[col]):
                            if strategy == "zero":
                                fill_val = 0
                            elif strategy == "mean":
                                fill_val = work_df[col].mean()
                            else:
                                fill_val = work_df[col].median()
                            work_df[col] = work_df[col].fillna(fill_val)
                            lineage_map.setdefault(col, {"source": f"{src_fqn}.{col}"})["rule"] = f"impute_{strategy}"
                        elif pd.api.types.is_datetime64_any_dtype(work_df[col]):
                            mode_vals = work_df[col].mode()
                            fill_val = mode_vals.iloc[0] if not mode_vals.empty else pd.Timestamp.utcnow()
                            work_df[col] = work_df[col].fillna(fill_val)
                            lineage_map.setdefault(col, {"source": f"{src_fqn}.{col}"})["rule"] = "impute_mode_date"
                        else:
                            mode_vals = work_df[col].mode()
                            fill_val = str(mode_vals.iloc[0]) if not mode_vals.empty else "Unknown"
                            work_df[col] = work_df[col].fillna(fill_val)
                            lineage_map.setdefault(col, {"source": f"{src_fqn}.{col}"})["rule"] = f"impute_mode('{fill_val}')"
                        imputed += null_cnt
                    msg = f"Imputed {imputed} missing cell(s) using {strategy}"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "standardize_text":
                case_mode = str(params.get("case") or "title").lower()
                do_trim = bool(params.get("trim", True))
                target_cols = [c for c in (params.get("columns") or work_df.columns.tolist()) if c in work_df.columns]
                modified_cols = []
                for col in target_cols:
                    if pd.api.types.is_numeric_dtype(work_df[col]) or pd.api.types.is_datetime64_any_dtype(work_df[col]) or pd.api.types.is_bool_dtype(work_df[col]):
                        continue
                    mask = work_df[col].notna()
                    s = work_df.loc[mask, col].astype(str)
                    if do_trim:
                        s = s.str.strip()
                    if case_mode == "lower":
                        s = s.str.lower()
                    elif case_mode == "upper":
                        s = s.str.upper()
                    elif case_mode == "title":
                        s = s.str.title()
                    work_df.loc[mask, col] = s
                    lineage_map.setdefault(col, {"source": f"{src_fqn}.{col}"})["rule"] = f"standardize_text({case_mode})"
                    modified_cols.append(col)
                msg = f"Standardized text in {len(modified_cols)} column(s) ({case_mode})"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "parse_dates":
                target_cols = [c for c in (params.get("columns") or []) if c in work_df.columns]
                if not target_cols:
                    target_cols = [
                        c for c in work_df.columns
                        if any(k in c.lower() for k in ("date", "time", "timestamp"))
                        and not pd.api.types.is_numeric_dtype(work_df[c])
                    ]
                parsed_cols = []
                for col in target_cols:
                    parsed = pd.to_datetime(work_df[col], errors="coerce")
                    if parsed.notna().sum() > 0:
                        work_df[col] = parsed
                        lineage_map.setdefault(col, {"source": f"{src_fqn}.{col}"})["rule"] = "parse_dates"
                        parsed_cols.append(col)
                msg = f"Parsed dates in {len(parsed_cols)} column(s)"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "flag_or_remove_outliers":
                mode = str(params.get("mode") or "flag").lower()
                mult = float(params.get("iqr_multiplier", 1.5))
                cand_cols = params.get("columns") or work_df.select_dtypes(include=[np.number]).columns.tolist()
                target_cols = [c for c in cand_cols if c in work_df.columns and pd.api.types.is_numeric_dtype(work_df[c]) and not pd.api.types.is_bool_dtype(work_df[c])]
                outlier_mask = pd.Series(False, index=work_df.index)
                for col in target_cols:
                    q1 = work_df[col].quantile(0.25)
                    q3 = work_df[col].quantile(0.75)
                    iqr = q3 - q1
                    if pd.notna(iqr) and iqr > 0:
                        col_out = (work_df[col] < (q1 - mult * iqr)) | (work_df[col] > (q3 + mult * iqr))
                        outlier_mask = outlier_mask | col_out
                out_cnt = int(outlier_mask.sum())
                if mode == "remove":
                    work_df = work_df.loc[~outlier_mask].reset_index(drop=True)
                    msg = f"Removed {out_cnt} IQR outlier row(s) ({mult}x IQR)"
                else:
                    work_df["_is_outlier"] = outlier_mask
                    lineage_map["_is_outlier"] = {"source": f"derived(IQR_{mult}x)", "rule": "outlier_flag"}
                    msg = f"Flagged {out_cnt} IQR outlier row(s) ({mult}x IQR)"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "normalize_numeric":
                method = str(params.get("method") or "zscore").lower()
                cand_cols = params.get("columns") or work_df.select_dtypes(include=[np.number]).columns.tolist()
                target_cols = [
                    c for c in cand_cols
                    if c in work_df.columns and not c.startswith("_") and pd.api.types.is_numeric_dtype(work_df[c]) and not pd.api.types.is_bool_dtype(work_df[c])
                ]
                scaled_cols = []
                for col in target_cols:
                    s = work_df[col].astype(float)
                    if method == "minmax":
                        mn, mx = s.min(), s.max()
                        work_df[col] = (s - mn) / (mx - mn) if pd.notna(mx - mn) and (mx - mn) != 0 else 0.0
                    else:
                        mean_v, std_v = s.mean(), s.std(ddof=0)
                        work_df[col] = (s - mean_v) / std_v if pd.notna(std_v) and std_v != 0 else 0.0
                    lineage_map.setdefault(col, {"source": f"{src_fqn}.{col}"})["rule"] = f"normalize_{method}"
                    scaled_cols.append(col)
                msg = f"Normalized {len(scaled_cols)} numeric column(s) ({method})"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "filter_condition":
                col = str(params.get("column") or "").strip()
                op = str(params.get("operator") or "==").strip().lower()
                val = params.get("value")
                before_n = len(work_df)
                if col in work_df.columns:
                    if op == "not_null":
                        work_df = work_df[work_df[col].notna()].reset_index(drop=True)
                    elif op == "contains":
                        work_df = work_df[work_df[col].astype(str).str.contains(str(val), case=False, na=False)].reset_index(drop=True)
                    else:
                        if pd.api.types.is_numeric_dtype(work_df[col]):
                            cmp_val = float(val)
                            series = pd.to_numeric(work_df[col], errors="coerce")
                        else:
                            cmp_val = str(val)
                            series = work_df[col].astype(str)
                        if op in ("==", "="):
                            mask = series == cmp_val
                        elif op == "!=":
                            mask = series != cmp_val
                        elif op == ">":
                            mask = series > cmp_val
                        elif op == ">=":
                            mask = series >= cmp_val
                        elif op == "<":
                            mask = series < cmp_val
                        elif op == "<=":
                            mask = series <= cmp_val
                        else:
                            mask = pd.Series(True, index=work_df.index)
                        work_df = work_df.loc[mask.fillna(False)].reset_index(drop=True)
                msg = f"Filtered rows on {col} {op} {val}: {before_n} -> {len(work_df)} row(s)"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "select_columns":
                keep_cols = [c for c in (params.get("columns") or []) if c in work_df.columns]
                if keep_cols:
                    work_df = work_df[keep_cols].copy()
                    lineage_map = {k: v for k, v in lineage_map.items() if k in keep_cols}
                msg = f"Selected {len(work_df.columns)} column(s)"
                notes_parts.append(msg)
                steps_applied.append({"id": step_id, "params": params, "summary": msg})

            elif step_id == "group_aggregate":
                group_cols = [c for c in (params.get("group_by") or []) if c in work_df.columns]
                aggs = params.get("aggregations") or []
                if group_cols:
                    agg_spec: Dict[str, Tuple[str, str]] = {}
                    for item in aggs:
                        acol = str(item.get("column") or "")
                        afn = str(item.get("agg") or "sum").lower()
                        fn_map = {"sum": "sum", "avg": "mean", "mean": "mean", "count": "count", "min": "min", "max": "max"}
                        if acol in work_df.columns and afn in fn_map:
                            out_name = f"{afn}_{sanitize_identifier(acol)}"
                            agg_spec[out_name] = (acol, fn_map[afn])
                    if agg_spec:
                        grouped = work_df.groupby(group_cols, dropna=False).agg(**agg_spec).reset_index()
                    else:
                        grouped = work_df.groupby(group_cols, dropna=False).size().reset_index(name="record_count")
                    work_df = grouped
                    new_lineage: Dict[str, Dict[str, str]] = {}
                    for c in work_df.columns:
                        if c in group_cols:
                            new_lineage[c] = {"source": f"{src_fqn}.{c}", "rule": "group_by"}
                        else:
                            new_lineage[c] = {"source": src_fqn, "rule": "group_aggregate"}
                    lineage_map = new_lineage
                    msg = f"Aggregated by {', '.join(group_cols)} into {len(work_df)} group(s)"
                    notes_parts.append(msg)
                    steps_applied.append({"id": step_id, "params": params, "summary": msg})

        audit_col = f"_{clean_layer}_processed_at"
        work_df[audit_col] = datetime.utcnow()
        lineage_map[audit_col] = {"source": "system", "rule": "audit_timestamp"}

        after_score = self._compute_quality_score(work_df)
        work_df = normalize_df_for_duckdb(work_df)

        notes = "; ".join(notes_parts) if notes_parts else f"Materialized from {src_fqn}"

        with self._lock:
            self.conn.register("_tmp_transform_df", work_df)
            self.conn.execute(f"CREATE OR REPLACE TABLE {tgt_fqn} AS SELECT * FROM _tmp_transform_df")
            self.conn.unregister("_tmp_transform_df")

            desc = ensure_pandas(self.conn.execute(f"DESCRIBE {tgt_fqn}"))
            schema_cols = [
                {"column": str(r["column_name"]), "type": str(r["column_type"])}
                for _, r in desc.iterrows()
            ]

            self._upsert_lineage(
                target_fqn=tgt_fqn,
                schema_name=clean_layer,
                table_name=tgt_tbl,
                source_fqn=src_fqn,
                transformation_type=f"{clean_layer.upper()}_TRANSFORM",
                quality_score=after_score,
                row_count=len(work_df),
                col_count=len(work_df.columns),
                column_lineage=lineage_map,
                notes=notes,
                layer_order=target_order,
                transformations_applied=steps_applied,
            )

        return {
            "source": src_fqn,
            "target": tgt_fqn,
            "layer_name": clean_layer,
            "layer_order": target_order,
            "rows": len(work_df),
            "row_count": len(work_df),
            "columns": len(work_df.columns),
            "schema": schema_cols,
            "quality_before": before_score,
            "quality_after": after_score,
            "transformations_applied": steps_applied,
            "notes": notes,
        }

    def get_downstream_tables(
        self,
        table_name: str,
        registry_datasets: Optional[List[Dict[str, Any]]] = None,
    ) -> List[str]:
        """
        Recursively resolve all downstream tables/views derived from `table_name`
        using parent_table / source_fqn relationships and layer_order.
        """
        root_fqn = self.resolve_table_fqn(table_name).lower()

        children_by_parent: Dict[str, List[str]] = {}
        layer_order_map: Dict[str, int] = {}

        def _register_edge(child: Optional[str], parent: Optional[str], child_order: Optional[int] = None) -> None:
            if not child:
                return
            c = str(child).strip().lower()
            if "." not in c:
                return
            c_schema = c.split(".", 1)[0]
            order_val = int(child_order) if child_order is not None else self.get_layer_order(c_schema)
            layer_order_map[c] = order_val

            if not parent:
                return
            for p_part in str(parent).replace(";", ",").split(","):
                p = p_part.strip().lower()
                if "." in p and not p.startswith("file://") and p != c:
                    children_by_parent.setdefault(p, [])
                    if c not in children_by_parent[p]:
                        children_by_parent[p].append(c)

        with self._lock:
            lineage_df = ensure_pandas(
                self.conn.execute("SELECT target_fqn, source_fqn, layer_order FROM meta.table_lineage")
            )
            for _, row in lineage_df.iterrows():
                _register_edge(row.get("target_fqn"), row.get("source_fqn"), row.get("layer_order"))

        for reg in registry_datasets or []:
            _register_edge(reg.get("table_name"), reg.get("parent_table"), reg.get("layer_order"))

        root_schema = root_fqn.split(".", 1)[0] if "." in root_fqn else "bronze"
        layer_order_map.setdefault(root_fqn, self.get_layer_order(root_schema))

        downstream: List[str] = []
        visited = {root_fqn}
        queue: List[str] = [root_fqn]

        while queue:
            curr = queue.pop(0)
            curr_order = layer_order_map.get(curr, self.get_layer_order(curr.split(".", 1)[0]))
            for child in children_by_parent.get(curr, []):
                if child in visited:
                    continue
                child_order = layer_order_map.get(child, self.get_layer_order(child.split(".", 1)[0]))
                # Enforce forward Medallion direction so upstream sources are never traversed
                if child_order >= curr_order:
                    visited.add(child)
                    downstream.append(child)
                    queue.append(child)

        return downstream

    def delete_tables(self, table_fqns: List[str]) -> List[str]:
        """Drop specified DuckDB tables/views and purge their entries from meta.table_lineage."""
        dropped: List[str] = []
        with self._lock:
            for fqn in table_fqns:
                clean_fqn = (fqn or "").strip().lower()
                if "." not in clean_fqn:
                    continue
                schema_name, tbl_name = clean_fqn.split(".", 1)
                schema_safe = sanitize_identifier(schema_name)
                tbl_safe = sanitize_identifier(tbl_name)
                quoted = f"{schema_safe}.{tbl_safe}"
                try:
                    self.conn.execute(f"DROP VIEW IF EXISTS {quoted}")
                except Exception:
                    pass
                try:
                    self.conn.execute(f"DROP TABLE IF EXISTS {quoted}")
                except Exception:
                    pass
                self.conn.execute("DELETE FROM meta.table_lineage WHERE LOWER(target_fqn) = ?", [clean_fqn])
                dropped.append(clean_fqn)
        return dropped

    def list_catalog(self) -> Dict[str, List[Dict[str, Any]]]:
        """Return all Medallion + custom layer tables grouped by schema with row counts and audit scores."""
        layers = self.list_layers()
        catalog: Dict[str, List[Dict[str, Any]]] = {layer["layer_name"]: [] for layer in layers}
        with self._lock:
            tables_df = ensure_pandas(
                self.conn.execute(
                    """
                    SELECT table_schema, table_name
                    FROM information_schema.tables
                    WHERE table_schema NOT IN ('meta', 'main', 'temp', 'information_schema', 'pg_catalog', 'system')
                    ORDER BY table_schema, table_name
                    """
                )
            )

            lineage_df = ensure_pandas(self.conn.execute("SELECT * FROM meta.table_lineage"))
            lineage_map = {
                row["target_fqn"]: row.to_dict()
                for _, row in lineage_df.iterrows()
            } if not lineage_df.empty else {}

            for _, row in tables_df.iterrows():
                schema = str(row["table_schema"]).lower()
                tbl = str(row["table_name"])
                fqn = f"{schema}.{tbl}"
                catalog.setdefault(schema, [])
                meta = lineage_map.get(fqn, {})
                row_cnt = meta.get("row_count")
                col_cnt = meta.get("col_count")
                if row_cnt is None:
                    row_cnt = self.conn.execute(f"SELECT COUNT(*) FROM {fqn}").fetchone()[0]
                if col_cnt is None:
                    col_cnt = len(ensure_pandas(self.conn.execute(f"DESCRIBE {fqn}")))

                raw_transforms = meta.get("transformations_applied_json")
                try:
                    transforms_list = json.loads(raw_transforms) if isinstance(raw_transforms, str) and raw_transforms else []
                except Exception:
                    transforms_list = []

                catalog[schema].append({
                    "fqn": fqn,
                    "schema": schema,
                    "table": tbl,
                    "rows": int(row_cnt),
                    "columns": int(col_cnt),
                    "quality_score": meta.get("quality_score", 100.0),
                    "source_fqn": meta.get("source_fqn", "external"),
                    "transformation_type": meta.get("transformation_type", "TABLE"),
                    "layer_order": int(meta.get("layer_order") or self.get_layer_order(schema)),
                    "transformations_applied": transforms_list,
                    "notes": meta.get("sql_or_notes", ""),
                    "updated_at": meta.get("updated_at"),
                })

        return catalog

    def get_all_table_names(self) -> List[str]:
        cat = self.list_catalog()
        ordered_layers = [l["layer_name"] for l in self.list_layers()]
        names: List[str] = []
        for s in ordered_layers:
            for item in cat.get(s, []):
                names.append(item["fqn"])
        return names

    def get_table_df(self, schema: str, table: str, limit: Optional[int] = None) -> pd.DataFrame:
        fqn = f"{schema}.{table}" if "." not in table else table
        sql = f"SELECT * FROM {fqn}" + (f" LIMIT {int(limit)}" if limit else "")
        with self._lock:
            return ensure_pandas(self.conn.execute(sql))

    def profile_table(self, schema: str, table: str) -> pd.DataFrame:
        """Compute min, max, null %, distinct count, and type for every column of a table."""
        df = self.get_table_df(schema, table)
        total = len(df)
        rows = []
        for col in df.columns:
            nulls = int(df[col].isna().sum())
            null_pct = round((nulls / total) * 100, 2) if total else 0.0
            distinct = int(df[col].nunique(dropna=True))
            dtype = str(df[col].dtype)

            if pd.api.types.is_numeric_dtype(df[col]) and df[col].dtype != bool:
                min_val = round(float(df[col].min()), 4) if df[col].notna().any() else None
                max_val = round(float(df[col].max()), 4) if df[col].notna().any() else None
            else:
                non_null = df[col].dropna()
                min_val = str(non_null.min())[:32] if not non_null.empty else None
                max_val = str(non_null.max())[:32] if not non_null.empty else None

            rows.append({
                "Column": col,
                "Type": dtype,
                "Null %": null_pct,
                "Distinct": distinct,
                "Min": str(min_val) if min_val is not None else "—",
                "Max": str(max_val) if max_val is not None else "—",
            })
        return pd.DataFrame(rows)

    def get_lineage_records(self) -> pd.DataFrame:
        with self._lock:
            return ensure_pandas(
                self.conn.execute(
                    "SELECT target_fqn, source_fqn, transformation_type, quality_score, row_count, col_count, layer_order, transformations_applied_json, sql_or_notes, updated_at FROM meta.table_lineage ORDER BY updated_at DESC"
                )
            )

    def get_column_lineage(self, target_fqn: str) -> pd.DataFrame:
        with self._lock:
            row = self.conn.execute(
                "SELECT column_lineage_json FROM meta.table_lineage WHERE target_fqn = ?",
                [target_fqn],
            ).fetchone()
        if not row or not row[0]:
            return pd.DataFrame(columns=["Target Column", "Source", "Transformation Rule"])
        mapping = json.loads(row[0])
        records = [
            {"Target Column": col, "Source": info.get("source", ""), "Transformation Rule": info.get("rule", "")}
            for col, info in mapping.items()
        ]
        return pd.DataFrame(records)

    def execute_sql(self, sql: str) -> Tuple[Optional[pd.DataFrame], str]:
        """Execute SQL against DuckDB and return either a DataFrame or execution summary."""
        cleaned = sql.strip()
        if not cleaned:
            return None, "Empty SQL statement."

        with self._lock:
            res = self.conn.execute(cleaned)
            if res.description is not None:
                df = ensure_pandas(res)
                return df, f"Query returned {len(df)} row(s) x {len(df.columns)} column(s)."
            return None, "Statement executed successfully."

    def get_schema_context_prompt(
        self,
        selected_layers: Optional[List[str]] = None,
        selected_tables: Optional[List[str]] = None,
        include_samples: bool = False,
        sample_rows: int = 3,
    ) -> str:
        """Build a compact dialect-accurate schema catalog string (with optional sample rows) for LLM grounding."""
        cat = self.list_catalog()
        ordered_layers = [l["layer_name"] for l in self.list_layers()]

        layers_set = {
            l.strip().lower()
            for l in (selected_layers or [])
            if l and l.strip() and l.strip().lower() != "all"
        }
        tables_set = {
            t.strip().lower()
            for t in (selected_tables or [])
            if t and t.strip() and t.strip().lower() != "all"
        }

        scope_sig = json.dumps(
            {
                "layers": sorted(layers_set),
                "tables": sorted(tables_set),
                "samples": bool(include_samples),
                "rows": int(sample_rows) if include_samples else 0,
            },
            sort_keys=True,
        )
        cache_key = (
            _sanitize_ws_segment(self.user_id),
            _sanitize_ws_segment(self.project_id),
            scope_sig,
        )
        now = time.time()
        with _WORKSPACE_LOCK:
            cached_entry = _SCHEMA_CACHE.get(cache_key)
            if cached_entry and now < cached_entry[0]:
                return cached_entry[1]

        sections = []
        all_items = [item for schema in ordered_layers for item in cat.get(schema, [])]

        has_overlap = bool(
            layers_set
            and tables_set
            and any(item["schema"].lower() in layers_set and item["fqn"].lower() in tables_set for item in all_items)
        )

        for item in all_items:
            schema_lower = item["schema"].lower()
            fqn = item["fqn"]
            fqn_lower = fqn.lower()
            tbl_lower = item["table"].lower()

            if layers_set or tables_set:
                matches_layer = (not layers_set) or (schema_lower in layers_set)
                matches_table = (not tables_set) or (fqn_lower in tables_set) or (tbl_lower in tables_set)
                if layers_set and tables_set:
                    if has_overlap:
                        include = matches_layer and matches_table
                    else:
                        include = (schema_lower in layers_set) or (fqn_lower in tables_set) or (tbl_lower in tables_set)
                else:
                    include = matches_layer and matches_table
                if not include:
                    continue

            with self._lock:
                desc = ensure_pandas(self.conn.execute(f"DESCRIBE {fqn}"))
                cols = ", ".join([f"{r['column_name']} ({r['column_type']})" for _, r in desc.iterrows()])
                line = f"- `{fqn}` ({item['rows']:,} rows): {cols}"

                if include_samples and sample_rows > 0:
                    try:
                        s_df = ensure_pandas(self.conn.execute(f"SELECT * FROM {fqn} LIMIT {int(sample_rows)}"))
                        if not s_df.empty:
                            compact_records = []
                            for _, srow in s_df.iterrows():
                                compact_records.append({
                                    str(k): (str(v)[:36] + "..." if len(str(v)) > 36 else v)
                                    for k, v in srow.to_dict().items()
                                    if not str(k).startswith("_")
                                })
                            line += f"\n  Sample ({len(compact_records)} rows): {json.dumps(compact_records, default=str)}"
                    except Exception:
                        pass

            sections.append(line)
        result = "\n".join(sections) if sections else "No tables match the active scope."
        with _WORKSPACE_LOCK:
            _SCHEMA_CACHE[cache_key] = (time.time() + SCHEMA_CACHE_TTL_SEC, result)
        return result

    def log_workflow_run(
        self,
        run_id: str,
        pipeline_name: str,
        status: str,
        steps: List[Dict[str, Any]],
        logs: str,
        duration_sec: float,
    ) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO meta.workflow_runs
                (run_id, pipeline_name, status, steps_json, logs, duration_sec, started_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                [run_id, pipeline_name, status, json.dumps(steps), logs, duration_sec, datetime.utcnow()],
            )

    def get_workflow_runs(self) -> pd.DataFrame:
        with self._lock:
            return ensure_pandas(
                self.conn.execute(
                    "SELECT run_id, pipeline_name, status, duration_sec, started_at, logs FROM meta.workflow_runs ORDER BY started_at DESC LIMIT 50"
                )
            )

    def log_automl_experiment(
        self,
        run_id: str,
        table_fqn: str,
        target_column: str,
        task_type: str,
        model_name: str,
        metrics: Dict[str, Any],
        hyperparams: Dict[str, Any],
        artifact_path: str,
    ) -> None:
        with self._lock:
            self.conn.execute(
                """
                INSERT OR REPLACE INTO meta.automl_experiments
                (run_id, table_fqn, target_column, task_type, model_name, metrics_json, hyperparams_json, artifact_path, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                [
                    run_id,
                    table_fqn,
                    target_column,
                    task_type,
                    model_name,
                    json.dumps(metrics),
                    json.dumps(hyperparams),
                    artifact_path,
                    datetime.utcnow(),
                ],
            )

    def get_automl_experiments(self) -> pd.DataFrame:
        with self._lock:
            return ensure_pandas(
                self.conn.execute(
                    "SELECT * FROM meta.automl_experiments ORDER BY created_at DESC LIMIT 100"
                )
            )

    def seed_default_lakehouse(self, sample_csv_path: str) -> None:
        """Seed Bronze -> Silver -> Gold tables from sample_sales_data.csv if lakehouse is empty."""
        cat = self.list_catalog()
        has_any = any(len(cat[s]) > 0 for s in MEDALLION_SCHEMAS)
        if not has_any and os.path.exists(sample_csv_path):
            df = read_uploaded_file(sample_csv_path, "sample_sales_data.csv")
            self.ingest_to_bronze(df, table_name="sales_raw", source_file="sample_sales_data.csv")
            self.promote_to_silver("bronze.sales_raw", silver_table="sales_clean")
            self.auto_build_gold_star_schema("silver.sales_clean")


_WORKSPACE_LOCK = threading.RLock()
_USER_WORKSPACES: Dict[Tuple[str, str], LakehouseManager] = {}
_HYDRATED_WORKSPACES: Set[Tuple[str, str]] = set()
SCHEMA_CACHE_TTL_SEC = 60.0
_SCHEMA_CACHE: Dict[Tuple[str, str, str], Tuple[float, str]] = {}


def _sanitize_ws_segment(val: str) -> str:
    return re.sub(r"[^a-zA-Z0-9_-]", "_", str(val or "default")).strip("_") or "default"


def is_workspace_hydrated(user_id: str, project_id: str = "default") -> bool:
    key = (_sanitize_ws_segment(user_id), _sanitize_ws_segment(project_id))
    with _WORKSPACE_LOCK:
        return key in _HYDRATED_WORKSPACES


def invalidate_schema_cache(user_id: str, project_id: str = "default") -> None:
    """Clear 60s cached DuckDB schema prompts for `(user_id, project_id)` immediately on mutation."""
    su = _sanitize_ws_segment(user_id)
    sp = _sanitize_ws_segment(project_id)
    with _WORKSPACE_LOCK:
        for k in [key for key in _SCHEMA_CACHE if key[0] == su and key[1] == sp]:
            _SCHEMA_CACHE.pop(k, None)


def invalidate_workspace_cache(user_id: str, project_id: str = "default") -> None:
    """Invalidate both DuckDB schema cache and analytical LLM response TTL cache for the project."""
    invalidate_schema_cache(user_id, project_id)
    try:
        from llm_router import invalidate_project_analysis_cache
        invalidate_project_analysis_cache(project_id)
    except Exception:
        pass


def get_user_lakehouse(user_id: str, project_id: str = "default") -> LakehouseManager:
    """Return a cached, thread-safe DuckDB LakehouseManager isolated to (user_id, project_id)."""
    safe_uid = _sanitize_ws_segment(user_id)
    safe_pid = _sanitize_ws_segment(project_id)
    key = (safe_uid, safe_pid)
    with _WORKSPACE_LOCK:
        mgr = _USER_WORKSPACES.get(key)
        if mgr is None:
            mgr = LakehouseManager(user_id=safe_uid, project_id=safe_pid)
            _USER_WORKSPACES[key] = mgr
        return mgr


def close_and_delete_project_lakehouse(user_id: str, project_id: str) -> bool:
    """Close cached DuckDB connection, clear hydration/schema caches, and remove `.duckdb` from disk."""
    safe_uid = _sanitize_ws_segment(user_id)
    safe_pid = _sanitize_ws_segment(project_id)
    key = (safe_uid, safe_pid)
    removed = False
    with _WORKSPACE_LOCK:
        _HYDRATED_WORKSPACES.discard(key)
        invalidate_workspace_cache(user_id, project_id)
        mgr = _USER_WORKSPACES.pop(key, None)
        if mgr is not None:
            try:
                mgr.conn.close()
            except Exception:
                pass
            db_file = mgr.db_path
        else:
            db_file = os.path.join(tempfile.gettempdir(), "vektor_workspaces", safe_uid, f"{safe_pid}.duckdb")

        for suffix in ("", ".wal", ".tmp"):
            candidate = f"{db_file}{suffix}"
            if os.path.exists(candidate):
                try:
                    os.remove(candidate)
                    if suffix == "":
                        removed = True
                except Exception:
                    pass
    return removed


def _topological_sort_datasets(records: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """Order saved dataset metadata parents-first, preserving (layer_order, created_at) ordering."""
    ordered_base = sorted(
        records,
        key=lambda d: (int(d.get("layer_order") or 1), str(d.get("created_at") or "")),
    )
    by_name = {str(d.get("table_name", "")).lower(): d for d in ordered_base if d.get("table_name")}
    placed: List[Dict[str, Any]] = []
    visited = set()

    def _visit(rec: Dict[str, Any], stack: set) -> None:
        key = str(rec.get("table_name", "")).lower()
        if not key or key in visited or key in stack:
            return
        stack.add(key)
        parent = str(rec.get("parent_table") or "").strip().lower()
        if parent and parent in by_name:
            _visit(by_name[parent], stack)
        stack.remove(key)
        if key not in visited:
            visited.add(key)
            placed.append(rec)

    for item in ordered_base:
        _visit(item, set())
    return placed


def _infer_upload_filename(storage_path: str, table_short: str) -> str:
    base = os.path.basename(storage_path or "")
    if "_" in base and len(base.split("_", 1)[0]) == 8:
        base = base.split("_", 1)[1]
    if base and os.path.splitext(base)[1]:
        return base
    return f"{table_short}.csv"


def hydrate_project_workspace(
    user_id: str,
    project_id: str,
    metadata_store_obj: Any = None,
    force: bool = False,
) -> Dict[str, Any]:
    """
    Re-hydrate a user's isolated DuckDB workspace from Supabase Storage & PostgreSQL
    whenever the project's DuckDB file is empty or missing. Uses `_HYDRATED_WORKSPACES`
    to skip redundant Supabase queries on active sessions.
    """
    safe_uid = _sanitize_ws_segment(user_id)
    safe_pid = _sanitize_ws_segment(project_id)
    ws_key = (safe_uid, safe_pid)

    lh = get_user_lakehouse(user_id, project_id)
    if not force:
        with _WORKSPACE_LOCK:
            if ws_key in _HYDRATED_WORKSPACES:
                setattr(lh, "_hydrated", True)
                return {"hydrated": False, "reason": "already_hydrated_cached", "tables_restored": []}

    if metadata_store_obj is None:
        from db import metadata_store as metadata_store_obj  # lazy import avoids circular dependency

    _hy_log = logging.getLogger("vektor.hydration")

    with lh._lock:
        # Ensure custom layers are synced into DuckDB first
        try:
            custom_layers = metadata_store_obj.list_custom_layers(user_id, project_id=project_id)
            existing_schemas = {l["layer_name"] for l in lh.list_layers()}
            for item in custom_layers:
                lname = (item.get("layer_name") or "").strip().lower()
                if lname and lname not in existing_schemas:
                    lh.register_layer(lname, item.get("layer_order"), item.get("description") or "")
        except Exception as exc:
            _hy_log.warning("Failed to sync custom layers during hydration: %s", exc)

        existing_tables = set(t.lower() for t in lh.get_all_table_names())
        if existing_tables and not force:
            with _WORKSPACE_LOCK:
                _HYDRATED_WORKSPACES.add(ws_key)
            setattr(lh, "_hydrated", True)
            return {"hydrated": False, "reason": "already_populated", "tables_restored": []}

        datasets = metadata_store_obj.list_datasets_for_hydration(user_id, project_id=project_id)
        if not datasets:
            with _WORKSPACE_LOCK:
                _HYDRATED_WORKSPACES.add(ws_key)
            setattr(lh, "_hydrated", True)
            return {"hydrated": False, "reason": "no_saved_datasets", "tables_restored": []}

        ordered = _topological_sort_datasets(datasets)
        restored: List[str] = []
        demo_seeded = False

        for ds in ordered:
            fqn = str(ds.get("table_name") or "").strip().lower()
            if not fqn:
                continue
            if fqn in existing_tables and not force:
                continue

            layer_name = (ds.get("layer_name") or ds.get("medallion_stage") or (fqn.split(".", 1)[0] if "." in fqn else "bronze")).strip().lower()
            tbl_short = fqn.split(".", 1)[1] if "." in fqn else fqn
            layer_order = int(ds.get("layer_order") or DEFAULT_LAYER_ORDERS.get(layer_name, 4))
            parent_table = str(ds.get("parent_table") or "").strip().lower() or None
            storage_path = str(ds.get("storage_path") or "").strip()
            transforms = ds.get("transformations_applied") or []
            if isinstance(transforms, str):
                try:
                    transforms = json.loads(transforms)
                except Exception:
                    transforms = []

            if layer_name not in {l["layer_name"] for l in lh.list_layers()}:
                lh.register_layer(layer_name, layer_order)

            is_demo = any(isinstance(t, dict) and t.get("id") == "demo_seed" for t in transforms)
            if is_demo:
                if not demo_seeded:
                    from demo_seed import seed_enterprise_demo
                    seed_enterprise_demo(lh)
                    demo_seeded = True
                restored.append(fqn)
                existing_tables.add(fqn)
                continue

            if layer_name == "bronze" and not parent_table:
                if storage_path.startswith("user-datasets/") or storage_path.startswith("storage://"):
                    raw_bytes = metadata_store_obj.download_raw_object(storage_path)
                    if raw_bytes is not None:
                        fname = _infer_upload_filename(storage_path, tbl_short)
                        df = read_uploaded_file(io.BytesIO(raw_bytes), filename=fname)
                        lh.ingest_to_bronze(df, table_name=tbl_short, source_file=fname)
                        restored.append(fqn)
                        existing_tables.add(fqn)
                continue

            # Replay SQL materializations or transformation chains
            sql_step = next(
                (t for t in transforms if isinstance(t, dict) and t.get("id") == "sql_query"),
                None,
            )
            if sql_step and isinstance(sql_step.get("params"), dict) and sql_step["params"].get("sql"):
                sql_str = str(sql_step["params"]["sql"]).strip().rstrip(";")
                desc = str(sql_step["params"].get("description") or f"Restored {fqn}")
                if layer_name == "gold":
                    lh.create_gold_from_sql(
                        gold_table=tbl_short,
                        sql_query=sql_str,
                        source_fqn=parent_table or "silver",
                        description=desc,
                    )
                else:
                    lh.execute_sql(f"CREATE OR REPLACE TABLE {fqn} AS {sql_str}")
                    res_df = lh.get_table_df(layer_name, tbl_short)
                    col_lin = {col: {"source": parent_table or layer_name, "rule": "sql_aggregation"} for col in res_df.columns}
                    lh._upsert_lineage(
                        target_fqn=fqn,
                        schema_name=layer_name,
                        table_name=tbl_short,
                        source_fqn=parent_table or layer_name,
                        transformation_type=f"{layer_name.upper()}_SQL",
                        quality_score=lh._compute_quality_score(res_df),
                        row_count=len(res_df),
                        col_count=len(res_df.columns),
                        column_lineage=col_lin,
                        notes=desc,
                        layer_order=layer_order,
                        transformations_applied=transforms,
                    )
                restored.append(fqn)
                existing_tables.add(fqn)
            elif parent_table and parent_table in existing_tables:
                lh.transform_dataset(
                    source_table=parent_table,
                    target_layer=layer_name,
                    target_table_name=tbl_short,
                    selected_transformations=transforms,
                )
                restored.append(fqn)
                existing_tables.add(fqn)

        with _WORKSPACE_LOCK:
            _HYDRATED_WORKSPACES.add(ws_key)
        invalidate_schema_cache(user_id, project_id)
        setattr(lh, "_hydrated", True)
        return {"hydrated": True, "tables_restored": restored, "count": len(restored)}
