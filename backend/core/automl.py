from __future__ import annotations

import os
import tempfile
import uuid
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Tuple

if TYPE_CHECKING:
    import pandas as pd
    import plotly.graph_objects as go
    from sklearn.pipeline import Pipeline
    from core.lakehouse import LakehouseManager


class AutoMLTrainer:
    """Automated Scikit-learn model comparison, metric evaluation, and DuckDB experiment tracking."""

    def __init__(self, lakehouse: LakehouseManager, artifacts_dir: Optional[str] = None):
        self.lakehouse = lakehouse
        if artifacts_dir is None:
            uid = getattr(lakehouse, "user_id", "default")
            artifacts_dir = os.path.join(tempfile.gettempdir(), "vektor_workspaces", "artifacts", uid)
        self.artifacts_dir = artifacts_dir
        os.makedirs(self.artifacts_dir, exist_ok=True)

    @staticmethod
    def infer_task_type(series: pd.Series) -> str:
        import pandas as pd

        if pd.api.types.is_bool_dtype(series) or not pd.api.types.is_numeric_dtype(series):
            return "classification"
        if series.nunique(dropna=True) <= 10:
            return "classification"
        return "regression"

    def _prepare_features(self, df: pd.DataFrame, target_col: str) -> Tuple[pd.DataFrame, pd.Series, List[str], List[str]]:
        import numpy as np
        import pandas as pd

        work = df.dropna(subset=[target_col]).copy()
        y = work[target_col]
        X = work.drop(columns=[target_col])

        # Drop system audit & obvious unique ID columns
        drop_cols = []
        for col in X.columns:
            low = col.lower()
            if col.startswith("_") or low == "id" or low.endswith("_id"):
                drop_cols.append(col)
                continue
            if pd.api.types.is_datetime64_any_dtype(X[col]):
                X[f"{col}_month"] = X[col].dt.month
                X[f"{col}_dayofweek"] = X[col].dt.dayofweek
                drop_cols.append(col)
                continue
            if not pd.api.types.is_numeric_dtype(X[col]) and X[col].nunique(dropna=True) > 40:
                drop_cols.append(col)

        X = X.drop(columns=[c for c in drop_cols if c in X.columns])
        if X.empty:
            raise ValueError("No usable predictive feature columns remained after filtering IDs and high-cardinality text.")

        num_cols = X.select_dtypes(include=[np.number]).columns.tolist()
        cat_cols = [c for c in X.columns if c not in num_cols]
        return X, y, num_cols, cat_cols

    def run_experiment(
        self,
        table_fqn: str,
        target_column: str,
        task_type: Optional[str] = None,
        test_size: float = 0.2,
        random_state: int = 42,
    ) -> Dict[str, Any]:
        import joblib
        import numpy as np
        import pandas as pd
        from sklearn.compose import ColumnTransformer
        from sklearn.ensemble import (
            GradientBoostingClassifier,
            GradientBoostingRegressor,
            RandomForestClassifier,
            RandomForestRegressor,
        )
        from sklearn.impute import SimpleImputer
        from sklearn.linear_model import LinearRegression, LogisticRegression
        from sklearn.metrics import (
            accuracy_score,
            f1_score,
            mean_absolute_error,
            mean_squared_error,
            r2_score,
        )
        from sklearn.model_selection import train_test_split
        from sklearn.pipeline import Pipeline
        from sklearn.preprocessing import LabelEncoder, OneHotEncoder, StandardScaler

        schema, tbl = table_fqn.split(".", 1) if "." in table_fqn else ("silver", table_fqn)
        df = self.lakehouse.get_table_df(schema, tbl)

        if target_column not in df.columns:
            raise ValueError(f"Target column '{target_column}' not found in {table_fqn}.")

        X, y, num_cols, cat_cols = self._prepare_features(df, target_column)
        resolved_task = task_type or self.infer_task_type(y)

        label_encoder = None
        if resolved_task == "classification":
            label_encoder = LabelEncoder()
            y_encoded = label_encoder.fit_transform(y.astype(str))
            stratify_arg = y_encoded if pd.Series(y_encoded).value_counts().min() >= 2 else None
            X_train, X_test, y_train, y_test = train_test_split(
                X, y_encoded, test_size=test_size, random_state=random_state, stratify=stratify_arg
            )
            models = {
                "LogisticRegression": (
                    LogisticRegression(max_iter=500, random_state=random_state),
                    {"max_iter": 500},
                ),
                "RandomForestClassifier": (
                    RandomForestClassifier(n_estimators=100, max_depth=10, random_state=random_state),
                    {"n_estimators": 100, "max_depth": 10},
                ),
                "GradientBoostingClassifier": (
                    GradientBoostingClassifier(n_estimators=100, learning_rate=0.1, random_state=random_state),
                    {"n_estimators": 100, "learning_rate": 0.1},
                ),
            }
        else:
            y_encoded = pd.to_numeric(y, errors="coerce")
            valid_mask = y_encoded.notna()
            X, y_encoded = X.loc[valid_mask], y_encoded.loc[valid_mask]
            X_train, X_test, y_train, y_test = train_test_split(
                X, y_encoded, test_size=test_size, random_state=random_state
            )
            models = {
                "LinearRegression": (
                    LinearRegression(),
                    {"fit_intercept": True},
                ),
                "RandomForestRegressor": (
                    RandomForestRegressor(n_estimators=100, max_depth=10, random_state=random_state),
                    {"n_estimators": 100, "max_depth": 10},
                ),
                "GradientBoostingRegressor": (
                    GradientBoostingRegressor(n_estimators=100, learning_rate=0.1, random_state=random_state),
                    {"n_estimators": 100, "learning_rate": 0.1},
                ),
            }

        transformers = []
        if num_cols:
            transformers.append(
                ("num", Pipeline([("imputer", SimpleImputer(strategy="median")), ("scaler", StandardScaler())]), num_cols)
            )
        if cat_cols:
            transformers.append(
                (
                    "cat",
                    Pipeline([
                        ("imputer", SimpleImputer(strategy="most_frequent")),
                        ("ohe", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
                    ]),
                    cat_cols,
                )
            )

        preprocessor = ColumnTransformer(transformers=transformers, remainder="drop")

        leaderboard: List[Dict[str, Any]] = []
        best_score = -float("inf")
        best_run: Dict[str, Any] = {}
        best_pipeline: Optional[Pipeline] = None

        for model_name, (estimator, hyperparams) in models.items():
            pipe = Pipeline([("preprocessor", preprocessor), ("model", estimator)])
            pipe.fit(X_train, y_train)
            preds = pipe.predict(X_test)

            if resolved_task == "classification":
                acc = round(float(accuracy_score(y_test, preds)), 4)
                f1 = round(float(f1_score(y_test, preds, average="weighted", zero_division=0)), 4)
                metrics = {"Accuracy": acc, "F1_Score": f1}
                primary_score = f1
            else:
                r2 = round(float(r2_score(y_test, preds)), 4)
                rmse = round(float(np.sqrt(mean_squared_error(y_test, preds))), 4)
                mae = round(float(mean_absolute_error(y_test, preds)), 4)
                metrics = {"R2": r2, "RMSE": rmse, "MAE": mae}
                primary_score = r2

            run_id = f"run_{uuid.uuid4().hex[:8]}"
            artifact_path = os.path.join(self.artifacts_dir, f"{run_id}_{model_name}.pkl")
            joblib.dump({"pipeline": pipe, "label_encoder": label_encoder, "features": X.columns.tolist()}, artifact_path)

            self.lakehouse.log_automl_experiment(
                run_id=run_id,
                table_fqn=table_fqn,
                target_column=target_column,
                task_type=resolved_task,
                model_name=model_name,
                metrics=metrics,
                hyperparams=hyperparams,
                artifact_path=artifact_path,
            )

            row = {"Run ID": run_id, "Model": model_name, "Task": resolved_task, **metrics, "Artifact": artifact_path}
            leaderboard.append(row)

            if primary_score > best_score:
                best_score = primary_score
                best_run = row
                best_pipeline = pipe

        feature_fig = self._build_feature_importance_fig(best_pipeline, best_run.get("Model", ""))
        leaderboard_df = pd.DataFrame(leaderboard)

        return {
            "table": table_fqn,
            "target": target_column,
            "task_type": resolved_task,
            "train_rows": len(X_train),
            "test_rows": len(X_test),
            "leaderboard": leaderboard_df,
            "best_model": best_run,
            "feature_importance_fig": feature_fig,
        }

    def _build_feature_importance_fig(self, pipeline: Optional[Pipeline], model_name: str) -> Optional[go.Figure]:
        if pipeline is None:
            return None
        import numpy as np
        import pandas as pd
        import plotly.express as px
        from core.sandbox import _style_plotly_dark

        try:
            prep = pipeline.named_steps["preprocessor"]
            model = pipeline.named_steps["model"]
            feature_names = prep.get_feature_names_out()

            if hasattr(model, "feature_importances_"):
                importances = model.feature_importances_
            elif hasattr(model, "coef_"):
                coef = model.coef_
                importances = np.abs(coef[0]) if coef.ndim > 1 else np.abs(coef)
            else:
                return None

            fi_df = (
                pd.DataFrame({"Feature": [f.split("__", 1)[-1] for f in feature_names], "Importance": importances})
                .sort_values("Importance", ascending=False)
                .head(15)
                .sort_values("Importance", ascending=True)
            )

            fig = px.bar(
                fi_df,
                x="Importance",
                y="Feature",
                orientation="h",
                title=f"Top Feature Drivers — {model_name}",
                color="Importance",
                color_continuous_scale="Tealgrn",
            )
            fig.update_layout(coloraxis_showscale=False)
            return _style_plotly_dark(fig)
        except Exception:
            return None
