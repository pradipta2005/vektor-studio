from __future__ import annotations

import ast
import io
import json
import sys
import time
from dataclasses import dataclass, field
from typing import TYPE_CHECKING, Any, Dict, List, Optional, Tuple

if TYPE_CHECKING:
    import pandas as pd
    import plotly.graph_objects as go
    import matplotlib.pyplot as plt

ensure_pandas: Any = None
matplotlib: Any = None
plt: Any = None
np: Any = None
pd: Any = None
px: Any = None
go: Any = None
pio: Any = None
scipy: Any = None
stats: Any = None


def _ensure_sandbox_libs() -> None:
    """Lazy-load heavy scientific & visualization libraries only when sandbox executes."""
    global ensure_pandas, matplotlib, plt, np, pd, px, go, pio, scipy, stats
    if pd is not None:
        return
    from core.lakehouse import ensure_pandas as _ensure_pandas
    import matplotlib as _matplotlib
    _matplotlib.use("Agg")
    import matplotlib.pyplot as _plt
    import numpy as _np
    import pandas as _pd
    import plotly.express as _px
    import plotly.graph_objects as _go
    import plotly.io as _pio
    import scipy as _scipy
    from scipy import stats as _stats

    _pio.renderers.default = "json"
    _go.Figure.show = lambda self, *args, **kwargs: None
    _plt.show = lambda *args, **kwargs: None

    ensure_pandas = _ensure_pandas
    matplotlib = _matplotlib
    plt = _plt
    np = _np
    pd = _pd
    px = _px
    go = _go
    pio = _pio
    scipy = _scipy
    stats = _stats


class CodeGuardrail:
    """Static AST and pattern validator blocking OS, file-system, network, and dunder escapes."""

    FORBIDDEN_MODULES = {
        "os", "sys", "subprocess", "shutil", "pathlib", "socket",
        "builtins", "importlib", "requests", "urllib", "http", "pty",
        "commands", "winreg", "ctypes", "inspect", "multiprocessing",
        "threading", "signal", "platform", "tempfile", "pickle", "marshal",
    }

    FORBIDDEN_FUNCTIONS = {
        "open", "eval", "exec", "compile", "__import__",
        "globals", "locals", "getattr", "setattr", "delattr",
        "exit", "quit", "breakpoint", "input",
    }

    FORBIDDEN_ATTRIBUTES = {
        "__subclasses__", "__globals__", "__code__", "__bases__",
        "__builtins__", "__class__", "__import__", "__dict__",
    }

    @classmethod
    def validate(cls, code: str) -> Tuple[bool, Optional[str]]:
        for dunder in cls.FORBIDDEN_ATTRIBUTES:
            if dunder in code:
                return False, f"Access to restricted attribute '{dunder}' is blocked by security policy."

        try:
            tree = ast.parse(code)
        except SyntaxError:
            # Let runtime execution return the exact syntax error for self-correction
            return True, None

        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root = alias.name.split(".")[0]
                    if root in cls.FORBIDDEN_MODULES:
                        return False, f"Importing module '{alias.name}' is blocked by security policy."
            elif isinstance(node, ast.ImportFrom):
                if node.module:
                    root = node.module.split(".")[0]
                    if root in cls.FORBIDDEN_MODULES:
                        return False, f"Importing from '{node.module}' is blocked by security policy."
            elif isinstance(node, ast.Attribute):
                if node.attr in cls.FORBIDDEN_ATTRIBUTES:
                    return False, f"Attribute '{node.attr}' is prohibited by security policy."
            elif isinstance(node, ast.Call):
                if isinstance(node.func, ast.Name) and node.func.id in cls.FORBIDDEN_FUNCTIONS:
                    return False, f"Built-in call '{node.func.id}()' is prohibited."
                elif isinstance(node.func, ast.Attribute) and node.func.attr in cls.FORBIDDEN_FUNCTIONS:
                    return False, f"Method call '{node.func.attr}()' is prohibited."

        return True, None


class ChartCollector:
    """Collects Plotly and Matplotlib figures generated during an execution cycle."""

    def __init__(self):
        self.figures: List[Dict[str, Any]] = []

    def add_plotly(self, fig: go.Figure) -> None:
        if fig is not None:
            self.figures.append({"type": "plotly", "fig": fig})

    def add_matplotlib(self, fig: plt.Figure) -> None:
        if fig is not None:
            self.figures.append({"type": "matplotlib", "fig": fig})

    def get_figures(self) -> List[Dict[str, Any]]:
        return self.figures

    def clear(self) -> None:
        self.figures.clear()


def _style_plotly_dark(fig: go.Figure) -> go.Figure:
    """Apply clean transparent theme-neutral defaults to Plotly figures."""
    try:
        fig.update_layout(
            paper_bgcolor="rgba(0,0,0,0)",
            plot_bgcolor="rgba(0,0,0,0)",
            margin=dict(l=42, r=24, t=48, b=38),
            font=dict(family="Inter, -apple-system, sans-serif", size=12),
            title_font=dict(size=14),
            legend=dict(bgcolor="rgba(0,0,0,0)"),
        )
    except Exception:
        pass
    return fig


@dataclass
class SandboxResult:
    output_text: str
    figures: List[Dict[str, Any]] = field(default_factory=list)
    dataframe: Optional[pd.DataFrame] = None
    table_data: List[Dict[str, Any]] = field(default_factory=list)
    has_chart: bool = False
    error: Optional[str] = None
    blocked: bool = False
    duration_ms: int = 0


class SafePythonSandbox:
    """AST-guarded in-memory Python execution sandbox for Agent REPL and Notebook cells."""

    def __init__(
        self,
        lakehouse: Any = None,
        df: Optional[pd.DataFrame] = None,
        shared_namespace: Optional[Dict[str, Any]] = None,
    ):
        self.lakehouse = lakehouse
        self.df = df
        self.chart_collector = ChartCollector()
        self.namespace: Dict[str, Any] = shared_namespace if shared_namespace is not None else {}
        self._ensure_base_bindings()

    def _ensure_base_bindings(self) -> None:
        _ensure_sandbox_libs()

        def load_table(fqn: str) -> pd.DataFrame:
            if self.lakehouse is None:
                raise RuntimeError("Lakehouse backend is not attached.")
            schema, tbl = fqn.split(".", 1) if "." in fqn else ("gold", fqn)
            return ensure_pandas(self.lakehouse.get_table_df(schema, tbl))

        def sql_query(query: str) -> pd.DataFrame:
            if self.lakehouse is None:
                raise RuntimeError("Lakehouse backend is not attached.")
            res_df, msg = self.lakehouse.execute_sql(query)
            if res_df is None:
                return pd.DataFrame({"status": [msg]})
            return ensure_pandas(res_df)

        base = {
            "pd": pd,
            "np": np,
            "scipy": scipy,
            "stats": stats,
            "px": px,
            "go": go,
            "plt": plt,
            "load_table": load_table,
            "sql": sql_query,
            "ensure_pandas": ensure_pandas,
        }
        for k, v in base.items():
            self.namespace.setdefault(k, v)
        if self.df is not None:
            self.namespace["df"] = self.df

    def reset(self, df: Optional[pd.DataFrame] = None) -> None:
        if df is not None:
            self.df = df
        self.namespace.clear()
        self._ensure_base_bindings()
        self.chart_collector.clear()

    def execute_detailed(self, code: str) -> SandboxResult:
        t0 = time.perf_counter()
        is_safe, violation = CodeGuardrail.validate(code)
        if not is_safe:
            msg = f"Security Policy Violation: {violation}\nOnly in-memory analytical libraries (pandas, numpy, scipy, plotly) are allowed."
            return SandboxResult(output_text=msg, error=violation, blocked=True, duration_ms=int((time.perf_counter() - t0) * 1000))

        self.chart_collector.clear()
        self._ensure_base_bindings()
        # Reset 'fig' before execution so stale figures from earlier cells aren't re-captured
        self.namespace.pop("fig", None)

        stdout_buf = io.StringIO()
        orig_stdout = sys.stdout
        plt.close("all")

        captured_result = None
        result_df: Optional[pd.DataFrame] = None

        try:
            sys.stdout = stdout_buf
            parsed = ast.parse(code)

            if not parsed.body:
                return SandboxResult(output_text="Empty code block.")

            if isinstance(parsed.body[-1], ast.Expr):
                if len(parsed.body) > 1:
                    preceding = ast.Module(body=parsed.body[:-1], type_ignores=[])
                    exec(compile(preceding, "<sandbox>", "exec"), self.namespace)
                last_expr = ast.Expression(body=parsed.body[-1].value)
                captured_result = eval(compile(last_expr, "<sandbox>", "eval"), self.namespace)
            else:
                exec(compile(parsed, "<sandbox>", "exec"), self.namespace)

        except Exception as exc:
            sys.stdout = orig_stdout
            err_msg = f"{type(exc).__name__}: {exc}"
            if isinstance(exc, KeyError) and "df" in self.namespace and isinstance(self.namespace["df"], pd.DataFrame):
                err_msg += f"\nHint: Available columns in `df`: {self.namespace['df'].columns.tolist()}"
            return SandboxResult(output_text=f"Execution Error: {err_msg}", error=err_msg)
        finally:
            sys.stdout = orig_stdout

        # Capture Plotly figure assigned to `fig` or returned directly
        fig_obj = self.namespace.get("fig")
        has_chart = False
        if fig_obj is not None and (isinstance(fig_obj, go.Figure) or hasattr(fig_obj, "data")):
            self.chart_collector.add_plotly(_style_plotly_dark(fig_obj))
            has_chart = True
        elif isinstance(captured_result, go.Figure):
            self.chart_collector.add_plotly(_style_plotly_dark(captured_result))
            has_chart = True

        # Capture Matplotlib figures if any
        if plt.get_fignums():
            for num in plt.get_fignums():
                self.chart_collector.add_matplotlib(plt.figure(num))
                has_chart = True
            plt.close("all")

        stdout_text = stdout_buf.getvalue().strip()
        parts: List[str] = []
        if stdout_text:
            parts.append(stdout_text)

        table_records: List[Dict[str, Any]] = []
        if captured_result is not None:
            if isinstance(captured_result, pd.DataFrame):
                result_df = captured_result
                table_records = json.loads(
                    captured_result.head(200).to_json(orient="records", date_format="iso")
                )
            elif isinstance(captured_result, pd.Series):
                result_df = captured_result.to_frame()
                table_records = json.loads(
                    result_df.head(200).to_json(orient="records", date_format="iso")
                )
            elif isinstance(captured_result, go.Figure):
                # Interactive chart is returned cleanly via structured `figures` and `has_chart`
                pass
            else:
                parts.append(str(captured_result))

        if parts:
            output_text = "\n".join(parts)
        elif result_df is not None or has_chart:
            output_text = ""
        else:
            output_text = "Executed successfully (no stdout)."

        return SandboxResult(
            output_text=output_text,
            figures=list(self.chart_collector.get_figures()),
            dataframe=result_df,
            table_data=table_records,
            has_chart=has_chart,
            duration_ms=int((time.perf_counter() - t0) * 1000),
        )

    def execute(self, code: str) -> str:
        """String-returning wrapper for LangChain/LangGraph tool invocation."""
        res = self.execute_detailed(code)
        chunks: List[str] = [res.output_text] if res.output_text else []
        if res.dataframe is not None and not res.dataframe.empty:
            chunks.append(res.dataframe.to_string(max_rows=20, max_cols=10))
        if res.has_chart:
            chunks.append(f"[{len(res.figures)} interactive chart(s) generated]")
        return "\n".join(chunks) if chunks else "Executed successfully (no stdout)."
