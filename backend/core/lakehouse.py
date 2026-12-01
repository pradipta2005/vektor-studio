import json
import os
import re
import tempfile
import threading
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple, Union

import duckdb
import numpy as np
import pandas as pd


MEDALLION_SCHEMAS = ("bronze", "silver", "gold")


def sanitize_identifier(name: str) -> str:
    """Convert arbitrary filenames or strings into clean SQL-safe identifiers."""
    base = os.path.splitext(str(name))[0]
    cleaned = re.sub(r"[^a-zA-Z0-9_]+", "_", base).strip("_").lower()
    if not cleaned or cleaned[0].isdigit():
        cleaned = f"tbl_{cleaned}"
    return cleaned


def read_uploaded_file(file_or_path: Union[str, Any], filename: Optional[str] = None) -> pd.DataFrame:
    """Load CSV, JSON, Parquet, or Excel files into a clean DataFrame."""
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
    out = df.copy()
    for col in out.columns:
        dtype_name = str(out[col].dtype)
        if dtype_name in ("str", "string") or isinstance(out[col].dtype, pd.StringDtype):
            out[col] = out[col].astype(object)
    return out


class LakehouseManager:
    """Persistent per-tenant DuckDB lakehouse managing Bronze, Silver, Gold layers, lineage, and metadata."""

    def __init__(self, user_id: str = "default", db_path: Optional[str] = None):
        safe_uid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(user_id or "default")).strip("_") or "default"
        self.user_id = safe_uid

        if db_path is None:
            env_path = os.getenv("LAKEHOUSE_DB_PATH")
            if env_path:
                db_path = env_path
            else:
                workspace_root = os.path.join(tempfile.gettempdir(), "vektor_workspaces")
                os.makedirs(workspace_root, exist_ok=True)
                db_path = os.path.join(workspace_root, f"{safe_uid}.duckdb")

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
                    updated_at TIMESTAMP
                )
            """)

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
            )

        return {
            "target": tgt_fqn,
            "rows": len(df),
            "columns": len(df.columns),
            "quality_score": score,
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
    ) -> None:
        self.conn.execute(
            """
            INSERT OR REPLACE INTO meta.table_lineage
            (target_fqn, schema_name, table_name, source_fqn, transformation_type,
             quality_score, row_count, col_count, column_lineage_json, sql_or_notes, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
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
                datetime.utcnow(),
            ],
        )

    def list_catalog(self) -> Dict[str, List[Dict[str, Any]]]:
        """Return all Medallion tables grouped by schema with row counts and audit scores."""
        catalog: Dict[str, List[Dict[str, Any]]] = {s: [] for s in MEDALLION_SCHEMAS}
        with self._lock:
            tables_df = ensure_pandas(
                self.conn.execute(
                    """
                    SELECT table_schema, table_name
                    FROM information_schema.tables
                    WHERE table_schema IN ('bronze', 'silver', 'gold')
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
                schema = row["table_schema"]
                tbl = row["table_name"]
                fqn = f"{schema}.{tbl}"
                meta = lineage_map.get(fqn, {})
                row_cnt = meta.get("row_count")
                col_cnt = meta.get("col_count")
                if row_cnt is None:
                    row_cnt = self.conn.execute(f"SELECT COUNT(*) FROM {fqn}").fetchone()[0]
                if col_cnt is None:
                    col_cnt = len(ensure_pandas(self.conn.execute(f"DESCRIBE {fqn}")))

                catalog[schema].append({
                    "fqn": fqn,
                    "schema": schema,
                    "table": tbl,
                    "rows": int(row_cnt),
                    "columns": int(col_cnt),
                    "quality_score": meta.get("quality_score", 100.0),
                    "source_fqn": meta.get("source_fqn", "external"),
                    "transformation_type": meta.get("transformation_type", "TABLE"),
                    "notes": meta.get("sql_or_notes", ""),
                    "updated_at": meta.get("updated_at"),
                })

        return catalog

    def get_all_table_names(self) -> List[str]:
        cat = self.list_catalog()
        return [item["fqn"] for s in MEDALLION_SCHEMAS for item in cat[s]]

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
                    "SELECT target_fqn, source_fqn, transformation_type, quality_score, row_count, col_count, sql_or_notes, updated_at FROM meta.table_lineage ORDER BY updated_at DESC"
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

    def get_schema_context_prompt(self) -> str:
        """Build a compact dialect-accurate schema catalog string for LLM grounding."""
        cat = self.list_catalog()
        sections = []
        for schema in MEDALLION_SCHEMAS:
            for item in cat[schema]:
                fqn = item["fqn"]
                with self._lock:
                    desc = ensure_pandas(self.conn.execute(f"DESCRIBE {fqn}"))
                cols = ", ".join([f"{r['column_name']} ({r['column_type']})" for _, r in desc.iterrows()])
                sections.append(f"- `{fqn}` ({item['rows']:,} rows): {cols}")
        return "\n".join(sections) if sections else "No tables ingested yet."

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
_USER_WORKSPACES: Dict[str, LakehouseManager] = {}


def get_user_lakehouse(user_id: str) -> LakehouseManager:
    """Return a cached, thread-safe DuckDB LakehouseManager isolated to user_id."""
    safe_uid = re.sub(r"[^a-zA-Z0-9_-]", "_", str(user_id or "default")).strip("_") or "default"
    with _WORKSPACE_LOCK:
        mgr = _USER_WORKSPACES.get(safe_uid)
        if mgr is None:
            mgr = LakehouseManager(user_id=safe_uid)
            _USER_WORKSPACES[safe_uid] = mgr
        return mgr
