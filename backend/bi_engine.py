from __future__ import annotations

import json
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Tuple

if TYPE_CHECKING:
    import pandas as pd
    import plotly.graph_objects as go
    from core.lakehouse import LakehouseManager

np: Any = None
pd: Any = None
px: Any = None
go: Any = None
_style_plotly_dark: Any = None


def _ensure_bi_deps() -> None:
    global np, pd, px, go, _style_plotly_dark
    if pd is not None:
        return
    import numpy as _np
    import pandas as _pd
    import plotly.express as _px
    import plotly.graph_objects as _go
    from core.sandbox import _style_plotly_dark as _style_fn

    np = _np
    pd = _pd
    px = _px
    go = _go
    _style_plotly_dark = _style_fn


CHART_TYPES = [
    "Bar Chart",
    "Line Chart",
    "Area Chart",
    "Pie / Donut Chart",
    "Scatter / Bubble Plot",
    "Histogram / Distribution",
    "Box / Violin Plot",
    "Heatmap / Matrix",
    "Treemap / Sunburst",
    "Funnel Chart",
    "KPI Gauge / Indicator",
    "Formatted Summary Data Table",
]


def detect_column_roles(df: pd.DataFrame) -> Tuple[List[str], List[str], List[str]]:
    _ensure_bi_deps()
    date_cols: List[str] = []
    num_cols: List[str] = []
    cat_cols: List[str] = []

    for col in df.columns:
        if col.startswith("_"):
            continue
        if pd.api.types.is_datetime64_any_dtype(df[col]):
            date_cols.append(col)
        elif pd.api.types.is_bool_dtype(df[col]):
            cat_cols.append(col)
        elif pd.api.types.is_numeric_dtype(df[col]):
            num_cols.append(col)
        else:
            if any(k in col.lower() for k in ("date", "time", "day")):
                parsed = pd.to_datetime(df[col], errors="coerce")
                if parsed.notna().sum() > len(df) * 0.7:
                    date_cols.append(col)
                    continue
            if 1 <= df[col].nunique(dropna=True) <= 60:
                cat_cols.append(col)

    return cat_cols, date_cols, num_cols


def load_selected_tables(lakehouse: LakehouseManager, tables: List[str]) -> pd.DataFrame:
    _ensure_bi_deps()
    if not tables:
        return pd.DataFrame()
    s0, t0 = tables[0].split(".", 1)
    base_df = lakehouse.get_table_df(s0, t0)

    for extra in tables[1:]:
        se, te = extra.split(".", 1)
        other_df = lakehouse.get_table_df(se, te)
        shared = [
            c for c in base_df.columns
            if c in other_df.columns and not c.startswith("_") and ("id" in c.lower() or base_df[c].dtype == other_df[c].dtype)
        ]
        if shared:
            join_key = shared[0]
            other_dedup = other_df.drop_duplicates(subset=[join_key])
            overlap = [c for c in other_dedup.columns if c != join_key and c in base_df.columns]
            other_clean = other_dedup.drop(columns=overlap)
            if len(other_clean.columns) > 1:
                base_df = base_df.merge(other_clean, on=join_key, how="left")
    return base_df


def apply_slicers(df: pd.DataFrame, slicers: Dict[str, Any]) -> pd.DataFrame:
    _ensure_bi_deps()
    if df.empty or not slicers:
        return df
    work = df.copy()

    for col, values in slicers.get("categorical", {}).items():
        if values and col in work.columns:
            work = work[work[col].astype(str).isin([str(v) for v in values])]

    date_filter = slicers.get("date_range")
    if date_filter and date_filter.get("column") in work.columns:
        dcol = date_filter["column"]
        dt_series = pd.to_datetime(work[dcol], errors="coerce").dt.date
        start_d = pd.to_datetime(date_filter["start"]).date() if date_filter.get("start") else None
        end_d = pd.to_datetime(date_filter["end"]).date() if date_filter.get("end") else None
        if start_d:
            work = work[dt_series >= start_d]
        if end_d:
            work = work[dt_series <= end_d]

    for col, bounds in slicers.get("numeric_ranges", {}).items():
        if col in work.columns and isinstance(bounds, (list, tuple)) and len(bounds) == 2:
            work = work[(work[col] >= float(bounds[0])) & (work[col] <= float(bounds[1]))]

    return work


def format_metric(val: float, fmt: str) -> str:
    _ensure_bi_deps()
    if pd.isna(val):
        return "—"
    if fmt == "Currency ($)":
        return f"${val:,.2f}"
    if fmt == "Percentage (%)":
        return f"{val:.2f}%"
    if fmt == "Compact (1.2K / 3.4M)":
        abs_v = abs(val)
        if abs_v >= 1_000_000_000:
            return f"{val / 1_000_000_000:.2f}B"
        if abs_v >= 1_000_000:
            return f"{val / 1_000_000:.2f}M"
        if abs_v >= 1_000:
            return f"{val / 1_000:.1f}K"
        return f"{val:,.1f}"
    return f"{val:,.2f}" if isinstance(val, float) and not val.is_integer() else f"{int(round(val)):,}"


def compute_agg(series: pd.Series, agg: str) -> float:
    _ensure_bi_deps()
    if series.empty:
        return 0.0
    if agg == "COUNT":
        return float(series.count())
    if agg == "DISTINCT COUNT":
        return float(series.nunique(dropna=True))
    num = pd.to_numeric(series, errors="coerce").dropna()
    if num.empty:
        return 0.0
    if agg == "SUM":
        return float(num.sum())
    if agg in ("AVG", "MEAN"):
        return float(num.mean())
    if agg == "MEDIAN":
        return float(num.median())
    if agg == "MIN":
        return float(num.min())
    if agg == "MAX":
        return float(num.max())
    return float(num.sum())


def _pandas_agg(agg: str) -> str:
    return {
        "SUM": "sum",
        "AVG": "mean",
        "MEAN": "mean",
        "MEDIAN": "median",
        "COUNT": "count",
        "DISTINCT COUNT": "nunique",
        "MIN": "min",
        "MAX": "max",
    }.get(agg, "sum")


def _apply_granularity(series: pd.Series, gran: str) -> pd.Series:
    if gran == "Raw":
        return series
    dt = pd.to_datetime(series, errors="coerce")
    if dt.isna().all():
        return series
    if gran == "Day":
        return dt.dt.strftime("%Y-%m-%d")
    if gran == "Week":
        return dt.dt.to_period("W").astype(str)
    if gran == "Month":
        return dt.dt.strftime("%Y-%m")
    if gran == "Quarter":
        return dt.dt.to_period("Q").astype(str)
    if gran == "Year":
        return dt.dt.strftime("%Y")
    return series


def build_chart_json(df: pd.DataFrame, spec: Dict[str, Any]) -> Dict[str, Any]:
    """Build any of the 12 Enterprise BI visual types and return JSON-serializable figure or table."""
    _ensure_bi_deps()
    if df.empty:
        return {"id": spec.get("id"), "title": spec.get("title", ""), "chart_type": spec.get("chart_type"), "figure_json": None, "table_records": None}

    ctype = spec.get("chart_type", "Bar Chart")
    title = spec.get("title") or ctype
    x_col = spec.get("x_col")
    y_col = spec.get("y_col")
    agg = spec.get("agg", "SUM")
    color_col = spec.get("color_col")
    size_col = spec.get("size_col")
    granularity = spec.get("granularity", "Raw")
    top_n = spec.get("top_n", "All")
    orientation = spec.get("orientation", "Vertical")
    barmode = spec.get("barmode", "group")
    sub_variant = spec.get("sub_variant", "Default")
    tooltip_cols = [c for c in spec.get("tooltip_cols", []) if c in df.columns]
    target_val = float(spec.get("gauge_target", 100000.0) or 100000.0)

    work = df.copy()
    if x_col and x_col in work.columns and granularity != "Raw":
        work[x_col] = _apply_granularity(work[x_col], granularity)

    agg_fn = _pandas_agg(agg)
    has_color = bool(color_col and color_col != "None" and color_col in work.columns and color_col != x_col)
    has_size = bool(size_col and size_col != "None" and size_col in work.columns)

    fig: Optional[go.Figure] = None
    table_records: Optional[List[Dict[str, Any]]] = None

    if ctype == "KPI Gauge / Indicator" and y_col in work.columns:
        actual = compute_agg(work[y_col], agg)
        fig = go.Figure(
            go.Indicator(
                mode="gauge+number+delta",
                value=actual,
                delta={"reference": target_val},
                title={"text": f"{title} ({agg} of {y_col})"},
                gauge={
                    "axis": {"range": [0, max(target_val * 1.25, actual * 1.2, 1)]},
                    "bar": {"color": "#38BDF8"},
                    "threshold": {"line": {"color": "#F59E0B", "width": 3}, "thickness": 0.75, "value": target_val},
                },
            )
        )
    elif ctype == "Histogram / Distribution":
        col_p = y_col if (y_col and y_col in work.columns) else x_col
        if col_p and col_p in work.columns:
            fig = px.histogram(work, x=col_p, color=color_col if has_color else None, marginal="box" if sub_variant != "Rug" else "rug", title=title, hover_data=tooltip_cols or None)
    elif ctype == "Box / Violin Plot" and y_col in work.columns:
        x_arg = x_col if (x_col and x_col in work.columns) else None
        if sub_variant == "Violin":
            fig = px.violin(work, x=x_arg, y=y_col, color=color_col if has_color else x_arg, box=True, points="outliers", title=title)
        else:
            fig = px.box(work, x=x_arg, y=y_col, color=color_col if has_color else x_arg, points="outliers", title=title)
    elif ctype == "Scatter / Bubble Plot" and x_col in work.columns and y_col in work.columns:
        trend = "ols" if (sub_variant == "OLS Trendline" and len(work) >= 3 and pd.api.types.is_numeric_dtype(work[x_col])) else None
        fig = px.scatter(
            work.head(1500),
            x=x_col,
            y=y_col,
            color=color_col if has_color else None,
            size=size_col if (has_size and pd.api.types.is_numeric_dtype(work[size_col])) else None,
            trendline=trend,
            hover_data=tooltip_cols or None,
            title=title,
        )
    elif ctype == "Heatmap / Matrix" and x_col in work.columns and y_col in work.columns:
        dim2 = color_col if has_color else (size_col if has_size else None)
        if dim2 and dim2 in work.columns:
            piv = work.pivot_table(index=dim2, columns=x_col, values=y_col, aggfunc=agg_fn, fill_value=0)
            fig = px.imshow(piv, text_auto=".2s", aspect="auto", color_continuous_scale="Tealgrn", title=title)
        else:
            num_df = work.select_dtypes(include=[np.number]).corr().round(2)
            if not num_df.empty:
                fig = px.imshow(num_df, text_auto=True, color_continuous_scale="RdBu_r", title=f"{title} (Correlation)")
    elif x_col in work.columns and y_col in work.columns:
        group_cols = [x_col] + ([color_col] if has_color else [])
        grouped = work.groupby(group_cols, dropna=False)[y_col].agg(agg_fn).reset_index().rename(columns={y_col: "MeasureValue"})

        if not has_color:
            if top_n == "Top 5":
                grouped = grouped.sort_values("MeasureValue", ascending=False).head(5)
            elif top_n == "Top 10":
                grouped = grouped.sort_values("MeasureValue", ascending=False).head(10)
            elif top_n == "Bottom 5":
                grouped = grouped.sort_values("MeasureValue", ascending=True).head(5)
        elif top_n != "All":
            totals = grouped.groupby(x_col)["MeasureValue"].sum()
            keep = (totals.nlargest(5) if top_n == "Top 5" else (totals.nlargest(10) if top_n == "Top 10" else totals.nsmallest(5))).index
            grouped = grouped[grouped[x_col].isin(keep)]

        if ctype == "Formatted Summary Data Table":
            disp = grouped.rename(columns={"MeasureValue": f"{agg}({y_col})"}).sort_values(f"{agg}({y_col})", ascending=False)
            table_records = json.loads(disp.to_json(orient="records", date_format="iso"))
        elif ctype == "Bar Chart":
            if orientation == "Horizontal":
                grouped = grouped.sort_values("MeasureValue", ascending=True)
                fig = px.bar(grouped, y=x_col, x="MeasureValue", color=color_col if has_color else None, barmode=barmode, orientation="h", text_auto=".2s", title=title)
            else:
                if granularity == "Raw" and not has_color:
                    grouped = grouped.sort_values("MeasureValue", ascending=False)
                fig = px.bar(grouped, x=x_col, y="MeasureValue", color=color_col if has_color else None, barmode=barmode, text_auto=".2s", title=title)
        elif ctype == "Line Chart":
            grouped = grouped.sort_values(x_col)
            fig = px.line(grouped, x=x_col, y="MeasureValue", color=color_col if has_color else None, markers=(sub_variant != "Smooth Clean"), title=title)
        elif ctype == "Area Chart":
            grouped = grouped.sort_values(x_col)
            fig = px.area(grouped, x=x_col, y="MeasureValue", color=color_col if has_color else None, title=title)
        elif ctype == "Pie / Donut Chart":
            fig = px.pie(grouped, names=x_col, values="MeasureValue", hole=(0.48 if sub_variant != "Solid Pie" else 0.0), title=title)
        elif ctype == "Treemap / Sunburst":
            pos = grouped[grouped["MeasureValue"] > 0]
            if pos.empty:
                pos = grouped.assign(MeasureValue=grouped["MeasureValue"].abs())
            path_cols = [x_col] + ([color_col] if has_color else [])
            fig = px.sunburst(pos, path=path_cols, values="MeasureValue", title=title) if sub_variant == "Sunburst" else px.treemap(pos, path=path_cols, values="MeasureValue", title=title)
        elif ctype == "Funnel Chart":
            grouped = grouped.sort_values("MeasureValue", ascending=False)
            fig = px.funnel(grouped, x="MeasureValue", y=x_col, color=color_col if has_color else None, title=title)

    fig_json = json.loads(_style_plotly_dark(fig).to_json()) if fig is not None else None
    return {
        "id": spec.get("id"),
        "title": title,
        "chart_type": ctype,
        "figure_json": fig_json,
        "table_records": table_records,
    }
