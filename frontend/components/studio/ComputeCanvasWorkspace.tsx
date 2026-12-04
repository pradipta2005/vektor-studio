"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { motion } from "framer-motion";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Download,
  FilePlus2,
  Pencil,
  Play,
  Plus,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  aiGenerateNotebookCode,
  deleteNotebook,
  executeNotebookCell,
  fetchNotebooks,
  saveNotebook,
  type NotebookCellData,
  type NotebookExecuteResponse,
  type SavedNotebook,
} from "@/lib/api";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { PlotlyChart } from "@/components/ui/PlotlyChart";
import { SkeletonShimmerBar } from "@/components/ui/WorkspaceSkeleton";

const NotebookCodeEditor = dynamic(
  () => import("@/components/studio/NotebookCodeEditor").then((m) => m.NotebookCodeEditor),
  {
    ssr: false,
    loading: () => <SkeletonShimmerBar className="h-24 w-full" />,
  }
);

type CellLang = "Python" | "SQL" | "Markdown" | "AI Prompt";

interface NotebookCell {
  id: string;
  lang: CellLang;
  targetAiLang?: "python" | "sql";
  content: string;
  result?: NotebookExecuteResponse;
  renderedMd?: boolean;
}

const INITIAL_CELLS: NotebookCell[] = [
  {
    id: "nb_1",
    lang: "Markdown",
    content:
      "### Compute Canvas — Shared Python & DuckDB Kernel\nRun SQL queries and pass `df` seamlessly into Python & Plotly cells below. Press **Shift + Enter** inside any cell to execute and advance.",
    renderedMd: true,
  },
  {
    id: "nb_2",
    lang: "SQL",
    content:
      "SELECT Category, Region, ROUND(SUM(Sales), 2) AS total_sales, ROUND(SUM(Profit), 2) AS total_profit\nFROM silver.sales_clean\nGROUP BY Category, Region\nORDER BY total_sales DESC;",
  },
  {
    id: "nb_3",
    lang: "Python",
    content:
      "# `df` holds the result from In [1] automatically\nfig = px.bar(df, x='Category', y='total_sales', color='Region', barmode='group', title='Sales by Category & Region')\ndf.head(10)",
  },
  {
    id: "nb_4",
    lang: "AI Prompt",
    targetAiLang: "python",
    content:
      "Compute profit margin percentage by Sub_Category from silver.sales_clean and plot top 8.",
  },
];

function deserializeCells(rows: NotebookCellData[]): NotebookCell[] {
  if (!Array.isArray(rows) || rows.length === 0) return INITIAL_CELLS;
  return rows.map((r, i) => {
    const rawLang = (r.lang || r.type || "python").toLowerCase();
    let lang: CellLang = "Python";
    if (rawLang === "sql") lang = "SQL";
    else if (rawLang === "markdown") lang = "Markdown";
    else if (rawLang === "ai prompt" || rawLang === "ai_prompt") lang = "AI Prompt";
    return {
      id: r.id || `cell_${Date.now()}_${i}`,
      lang,
      targetAiLang: r.targetAiLang === "sql" ? "sql" : "python",
      content: r.code ?? "",
      renderedMd: r.renderedMd ?? lang === "Markdown",
    };
  });
}

function sanitizeOutputText(
  rawText: string | undefined,
  hasTable: boolean,
  hasFigures: boolean
): string {
  if (!rawText) return "";
  const cleanedLines = rawText
    .split("\n")
    .filter((line) => {
      const trimmed = line.trim();
      if (!trimmed) return false;
      if (trimmed.includes("[Interactive chart captured for display]")) return false;
      if (/^\[Plotly Figure ['"].*['"] generated\]$/.test(trimmed)) return false;
      if ((hasTable || hasFigures) && trimmed === "Executed successfully (no stdout).") return false;
      if (hasTable && /^Returned\s+\d+\s+rows?\.?$/i.test(trimmed)) return false;
      return true;
    });
  return cleanedLines.join("\n").trim();
}

function PaginatedResultTable({
  columns,
  records,
}: {
  columns: string[];
  records: Record<string, unknown>[];
}) {
  const PAGE_SIZE = 10;
  const [page, setPage] = useState(0);
  const totalPages = Math.max(1, Math.ceil(records.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const slice = records.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  useEffect(() => {
    setPage(0);
  }, [records]);

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1322]">
      <div className="max-h-72 overflow-auto">
        <table className="w-full text-left font-mono text-xs">
          <thead className="sticky top-0 z-10 border-b border-slate-200 bg-slate-100/95 text-slate-700 dark:border-slate-800 dark:bg-[#0D1322] dark:text-slate-300">
            <tr>
              {columns.map((col) => (
                <th key={col} className="whitespace-nowrap px-3 py-2 font-semibold">
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200/80 bg-white text-slate-800 dark:divide-slate-800 dark:bg-[#0D1322] dark:text-slate-200">
            {slice.map((row, rIdx) => (
              <tr
                key={`${safePage}_${rIdx}`}
                className="transition-colors hover:bg-slate-50 dark:hover:bg-white/[0.03]"
              >
                {columns.map((col) => (
                  <td key={col} className="whitespace-nowrap px-3 py-1.5">
                    {row[col] === null || row[col] === undefined ? (
                      <span className="text-slate-400 dark:text-slate-600">null</span>
                    ) : (
                      String(row[col])
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#090D16] dark:text-slate-400">
        <span>
          {records.length.toLocaleString()} rows &times; {columns.length} cols
        </span>
        {totalPages > 1 && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={safePage === 0}
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0D1322] dark:text-slate-300"
            >
              <ChevronLeft className="h-3 w-3" /> Prev
            </button>
            <span>
              Page {safePage + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={safePage >= totalPages - 1}
              onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
              className="inline-flex items-center gap-0.5 rounded border border-slate-200 bg-white px-2 py-0.5 text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-[#0D1322] dark:text-slate-300"
            >
              Next <ChevronRight className="h-3 w-3" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function ComputeCanvasWorkspace({
  onToast,
  initialNotebookId,
}: {
  onToast: (msg: string) => void;
  initialNotebookId?: string | null;
}) {
  const [cells, setCells] = useState<NotebookCell[]>(INITIAL_CELLS);
  const [savedNotebooks, setSavedNotebooks] = useState<SavedNotebook[]>([]);
  const [activeNotebookId, setActiveNotebookId] = useState<string | null>(null);
  const [notebookTitle, setNotebookTitle] = useState<string>("Compute Notebook");
  const [savingNb, setSavingNb] = useState(false);
  const [sessionId] = useState(() => `nb_${Date.now()}`);
  const [runningId, setRunningId] = useState<string | null>(null);

  const focusRegistryRef = useRef<Map<string, () => void>>(new Map());
  const registerCellFocus = useCallback((cellId: string, fn: (() => void) | null) => {
    if (fn) focusRegistryRef.current.set(cellId, fn);
    else focusRegistryRef.current.delete(cellId);
  }, []);

  const loadNotebookList = useCallback(async (selectId?: string | null) => {
    try {
      const res = await fetchNotebooks();
      const list = res.notebooks || [];
      setSavedNotebooks(list);
      if (selectId) {
        const found = list.find((n) => n.id === selectId);
        if (found) {
          setActiveNotebookId(found.id);
          setNotebookTitle(found.title);
          setCells(deserializeCells(found.cells_json));
        }
      }
    } catch {
      // Ignore silent list failures when no notebooks saved yet
    }
  }, []);

  useEffect(() => {
    void loadNotebookList(initialNotebookId);
  }, [initialNotebookId, loadNotebookList]);

  // Sequential In [n] numbering strictly for executable Python & SQL cells
  const execIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    let seq = 0;
    for (const c of cells) {
      if (c.lang === "Python" || c.lang === "SQL") {
        seq += 1;
        map.set(c.id, seq);
      }
    }
    return map;
  }, [cells]);

  const handleSaveNotebook = async () => {
    const cleanTitle = notebookTitle.trim() || "Untitled Notebook";
    setSavingNb(true);
    try {
      const payloadCells: NotebookCellData[] = cells.map((c) => ({
        id: c.id,
        type: c.lang.toLowerCase(),
        code: c.content,
        lang: c.lang,
        targetAiLang: c.targetAiLang,
        renderedMd: c.renderedMd,
      }));
      const res = await saveNotebook({
        id: activeNotebookId || undefined,
        title: cleanTitle,
        cells_json: payloadCells,
      });
      setActiveNotebookId(res.notebook.id);
      setNotebookTitle(res.notebook.title);
      await loadNotebookList(null);
      onToast(`Saved notebook "${res.notebook.title}" to Supabase`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save notebook");
    } finally {
      setSavingNb(false);
    }
  };

  const handleNewNotebook = () => {
    setActiveNotebookId(null);
    setNotebookTitle("Untitled Notebook");
    setCells(INITIAL_CELLS);
  };

  const handleDeleteActiveNotebook = async () => {
    if (!activeNotebookId) return;
    try {
      await deleteNotebook(activeNotebookId);
      setActiveNotebookId(null);
      setNotebookTitle("Compute Notebook");
      setCells(INITIAL_CELLS);
      await loadNotebookList(null);
      onToast("Deleted saved notebook");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Delete failed");
    }
  };

  const updateCell = (id: string, patch: Partial<NotebookCell>) => {
    setCells((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const addCell = (lang: CellLang, index?: number) => {
    const defaults: Record<CellLang, string> = {
      Python: "df.head()",
      SQL: "SELECT * FROM silver.sales_clean LIMIT 20;",
      Markdown: "#### Section Note\nDocument analytical findings here.",
      "AI Prompt": "",
    };
    const next: NotebookCell = {
      id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      lang,
      targetAiLang: "python",
      content: defaults[lang],
      renderedMd: false,
    };
    setCells((prev) => {
      if (index === undefined) return [...prev, next];
      const copy = [...prev];
      copy.splice(index + 1, 0, next);
      return copy;
    });
    setTimeout(() => {
      focusRegistryRef.current.get(next.id)?.();
    }, 60);
  };

  const moveCell = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= cells.length) return;
    setCells((prev) => {
      const copy = [...prev];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      return copy;
    });
  };

  const advanceFocus = (currentIdx: number) => {
    const nextCell = cells[currentIdx + 1];
    if (!nextCell) return;
    setTimeout(() => {
      focusRegistryRef.current.get(nextCell.id)?.();
    }, 40);
  };

  const runSingleCell = async (cell: NotebookCell, idx: number, shouldAdvance = false) => {
    if (cell.lang === "Markdown") {
      updateCell(cell.id, { renderedMd: !cell.renderedMd });
      if (shouldAdvance) advanceFocus(idx);
      return;
    }

    setRunningId(cell.id);
    try {
      if (cell.lang === "AI Prompt") {
        const res = await aiGenerateNotebookCode(cell.content, cell.targetAiLang || "python");
        const generatedLang: CellLang = res.target_mode === "sql" ? "SQL" : "Python";
        const newCell: NotebookCell = {
          id: `cell_${Date.now()}`,
          lang: generatedLang,
          content: res.code,
        };
        const execRes = await executeNotebookCell(
          res.target_mode as "python" | "sql",
          res.code,
          sessionId
        );
        newCell.result = execRes;
        setCells((prev) => {
          const copy = [...prev];
          copy.splice(idx + 1, 0, newCell);
          return copy;
        });
        onToast(`Generated & executed ${generatedLang} cell below`);
        if (shouldAdvance) {
          setTimeout(() => {
            focusRegistryRef.current.get(newCell.id)?.();
          }, 80);
        }
      } else {
        const mode = cell.lang === "SQL" ? "sql" : "python";
        const res = await executeNotebookCell(mode, cell.content, sessionId);
        updateCell(cell.id, { result: res });
        if (shouldAdvance) advanceFocus(idx);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Cell execution failed");
    } finally {
      setRunningId(null);
    }
  };

  const runAll = async () => {
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.lang === "Python" || c.lang === "SQL") {
        await runSingleCell(c, i);
      }
    }
  };

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportIpynb = () => {
    const nb = {
      nbformat: 4,
      nbformat_minor: 5,
      metadata: { kernelspec: { display_name: "Python 3", language: "python", name: "python3" } },
      cells: cells.map((c) => {
        if (c.lang === "Markdown" || c.lang === "AI Prompt") {
          return {
            cell_type: "markdown",
            metadata: {},
            source: c.lang === "AI Prompt" ? [`**AI Prompt:** ${c.content}`] : [c.content],
          };
        }
        const src = c.lang === "SQL" ? `df = sql(${JSON.stringify(c.content)})` : c.content;
        return {
          cell_type: "code",
          execution_count: null,
          metadata: {},
          outputs: c.result?.output_text
            ? [{ output_type: "stream", name: "stdout", text: [c.result.output_text] }]
            : [],
          source: [src],
        };
      }),
    };
    downloadFile("datafjord_canvas.ipynb", JSON.stringify(nb, null, 2), "application/x-ipynb+json");
  };

  const exportPy = () => {
    const lines = ["# DataFjord Compute Canvas Export", ""];
    cells.forEach((c, idx) => {
      lines.push(`# %% [${idx + 1}] ${c.lang}`);
      if (c.lang === "Markdown" || c.lang === "AI Prompt") {
        c.content.split("\n").forEach((l) => lines.push(`# ${l}`));
      } else if (c.lang === "SQL") {
        lines.push(`df = sql(${JSON.stringify(c.content)})`);
      } else {
        lines.push(c.content);
      }
      lines.push("");
    });
    downloadFile("datafjord_canvas.py", lines.join("\n"), "text/x-python");
  };

  return (
    <div className="space-y-4">
      {/* Saved Notebook Persistence Bar */}
      <div className="vektor-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" />
          <input
            type="text"
            value={notebookTitle}
            onChange={(e) => setNotebookTitle(e.target.value)}
            placeholder="Notebook title"
            className="w-48 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs font-medium text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
          />
          {savedNotebooks.length > 0 && (
            <select
              value={activeNotebookId || ""}
              onChange={(e) => {
                const picked = savedNotebooks.find((n) => n.id === e.target.value);
                if (picked) {
                  setActiveNotebookId(picked.id);
                  setNotebookTitle(picked.title);
                  setCells(deserializeCells(picked.cells_json));
                }
              }}
              className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1 text-xs text-[var(--text-secondary)] outline-none focus:border-[var(--accent-primary)]"
            >
              <option value="">Load saved notebook ({savedNotebooks.length})</option>
              {savedNotebooks.map((nb) => (
                <option key={nb.id} value={nb.id}>
                  {nb.title}
                </option>
              ))}
            </select>
          )}
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleNewNotebook}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> New
          </button>
          <button
            type="button"
            onClick={handleSaveNotebook}
            disabled={savingNb}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {savingNb ? "Saving..." : "Save"}
          </button>
          {activeNotebookId && (
            <button
              type="button"
              onClick={handleDeleteActiveNotebook}
              title="Delete saved notebook"
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-xs text-rose-500 hover:bg-rose-500/20 dark:text-rose-300"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Top Notebook Toolbar */}
      <div className="vektor-card flex flex-wrap items-center justify-between gap-2 rounded-xl px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => addCell("Python")}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--accent-primary)]/50"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--accent-primary)]" /> Code
          </button>
          <button
            type="button"
            onClick={() => addCell("SQL")}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-amber-500/50"
          >
            <Plus className="h-3.5 w-3.5 text-amber-500" /> SQL
          </button>
          <button
            type="button"
            onClick={() => addCell("Markdown")}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <Plus className="h-3.5 w-3.5 text-[var(--text-muted)]" /> Text
          </button>
          <button
            type="button"
            onClick={() => addCell("AI Prompt")}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-emerald-500/50"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-500" /> AI Prompt
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <span className="hidden font-mono text-[11px] text-[var(--text-muted)] lg:inline">
            Shift + Enter to run &amp; advance
          </span>
          <MagneticButton onClick={runAll} className="px-3 py-1.5 text-xs">
            <Play className="h-3 w-3" /> Run All
          </MagneticButton>
          <button
            type="button"
            onClick={() => setCells((prev) => prev.map((c) => ({ ...c, result: undefined })))}
            className="rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            Clear Outputs
          </button>
          <button
            type="button"
            onClick={exportIpynb}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/40 hover:text-[var(--text-primary)]"
          >
            <Download className="h-3 w-3" /> .ipynb
          </button>
          <button
            type="button"
            onClick={exportPy}
            className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1.5 text-xs text-[var(--text-secondary)] hover:border-[var(--accent-primary)]/40 hover:text-[var(--text-primary)]"
          >
            <Download className="h-3 w-3" /> .py
          </button>
        </div>
      </div>

      {/* Notebook Cells */}
      <div className="space-y-3">
        {cells.map((cell, idx) => {
          const isRenderedMarkdown = cell.lang === "Markdown" && Boolean(cell.renderedMd);
          const execSeq = execIndexMap.get(cell.id);
          const tableRows =
            (cell.result?.table_data && cell.result.table_data.length > 0
              ? cell.result.table_data
              : cell.result?.dataframe_records) || [];
          const hasTable = tableRows.length > 0 && (cell.result?.columns?.length || 0) > 0;
          const hasFigures = (cell.result?.figures?.length || 0) > 0;
          const cleanedStdout = sanitizeOutputText(cell.result?.output_text, hasTable, hasFigures);

          if (isRenderedMarkdown) {
            return (
              <motion.div
                key={cell.id}
                layout
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
                onDoubleClick={() => updateCell(cell.id, { renderedMd: false })}
                title="Double-click to edit Markdown"
                className="group relative rounded-xl border border-transparent px-4 py-3 transition-colors hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]/75"
              >
                {/* Hover-only floating toolbar for editorial Markdown */}
                <div className="pointer-events-none absolute top-2 right-2 z-20 flex items-center gap-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 opacity-0 shadow-md transition-opacity duration-150 group-hover:pointer-events-auto group-hover:opacity-100 focus-within:pointer-events-auto focus-within:opacity-100">
                  <button
                    type="button"
                    onClick={() => updateCell(cell.id, { renderedMd: false })}
                    className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/10"
                    title="Edit Markdown"
                  >
                    <Pencil className="h-3 w-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCell(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                    title="Move Up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCell(idx, 1)}
                    disabled={idx === cells.length - 1}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                    title="Move Down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addCell("Python", idx)}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    title="Add Code Cell Below"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCells((prev) => prev.filter((c) => c.id !== cell.id))}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-rose-500/15 hover:text-rose-500"
                    title="Delete Cell"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>

                {/* Rich Editorial Markdown Prose */}
                <div className="max-w-none text-sm leading-relaxed text-[var(--text-secondary)]">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      h1: ({ children }) => (
                        <h1 className="mt-1 mb-3 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
                          {children}
                        </h1>
                      ),
                      h2: ({ children }) => (
                        <h2 className="mt-1 mb-2.5 text-xl font-bold tracking-tight text-[var(--text-primary)]">
                          {children}
                        </h2>
                      ),
                      h3: ({ children }) => (
                        <h3 className="mt-0.5 mb-2 text-lg font-bold tracking-tight text-[var(--text-primary)]">
                          {children}
                        </h3>
                      ),
                      h4: ({ children }) => (
                        <h4 className="mt-0.5 mb-1.5 text-base font-semibold text-[var(--text-primary)]">
                          {children}
                        </h4>
                      ),
                      p: ({ children }) => (
                        <p className="mb-2 last:mb-0 leading-relaxed text-[var(--text-secondary)]">
                          {children}
                        </p>
                      ),
                      strong: ({ children }) => (
                        <strong className="font-semibold text-[var(--text-primary)]">{children}</strong>
                      ),
                      ul: ({ children }) => (
                        <ul className="mb-2 ml-5 list-disc space-y-1 text-[var(--text-secondary)]">
                          {children}
                        </ul>
                      ),
                      ol: ({ children }) => (
                        <ol className="mb-2 ml-5 list-decimal space-y-1 text-[var(--text-secondary)]">
                          {children}
                        </ol>
                      ),
                      li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                      blockquote: ({ children }) => (
                        <blockquote className="my-2 border-l-2 border-[var(--accent-primary)] pl-3.5 italic text-[var(--text-secondary)]">
                          {children}
                        </blockquote>
                      ),
                      a: ({ href, children }) => (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-[var(--accent-primary)] underline-offset-2 hover:underline"
                        >
                          {children}
                        </a>
                      ),
                      code: ({ className, children }) => {
                        const isBlock = Boolean(className);
                        return isBlock ? (
                          <code className="block overflow-x-auto rounded-lg border border-[var(--border-subtle)] bg-slate-50 p-3 font-mono text-xs text-slate-800 dark:bg-[#090D16] dark:text-slate-200">
                            {children}
                          </code>
                        ) : (
                          <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[var(--accent-primary)]">
                            {children}
                          </code>
                        );
                      },
                      table: ({ children }) => (
                        <div className="my-2 overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0D1322]">
                          <table className="w-full text-left text-xs">{children}</table>
                        </div>
                      ),
                      thead: ({ children }) => (
                        <thead className="border-b border-slate-200 bg-slate-100/80 text-slate-700 dark:border-slate-800 dark:bg-[#090D16] dark:text-slate-300">
                          {children}
                        </thead>
                      ),
                      th: ({ children }) => (
                        <th className="px-3 py-2 font-semibold">{children}</th>
                      ),
                      td: ({ children }) => (
                        <td className="border-t border-slate-200/70 px-3 py-1.5 text-slate-800 dark:border-slate-800 dark:text-slate-200">
                          {children}
                        </td>
                      ),
                    }}
                  >
                    {cell.content}
                  </ReactMarkdown>
                </div>
              </motion.div>
            );
          }

          return (
            <motion.div
              key={cell.id}
              layout
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              className="vektor-card overflow-hidden rounded-xl"
            >
              {/* Cell Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-semibold text-[var(--accent-primary)]">
                    {cell.lang === "AI Prompt"
                      ? "AI:"
                      : execSeq !== undefined
                      ? `In [${execSeq}]:`
                      : "Text:"}
                  </span>
                  <select
                    value={cell.lang}
                    onChange={(e) =>
                      updateCell(cell.id, {
                        lang: e.target.value as CellLang,
                        renderedMd: false,
                      })
                    }
                    className="rounded-md border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-1 font-mono text-xs text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  >
                    <option value="Python">Python</option>
                    <option value="SQL">SQL</option>
                    <option value="Markdown">Markdown</option>
                    <option value="AI Prompt">AI Prompt</option>
                  </select>
                  {cell.result && (
                    <span className="rounded bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                      {cell.result.duration_ms}ms
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => runSingleCell(cell, idx)}
                    disabled={runningId === cell.id}
                    className="inline-flex items-center gap-1 rounded-md bg-[var(--accent-primary)]/15 px-2.5 py-1 text-xs font-medium text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/25"
                  >
                    <Play className="h-3 w-3" />
                    {runningId === cell.id
                      ? "Running..."
                      : cell.lang === "AI Prompt"
                      ? "Generate"
                      : cell.lang === "Markdown"
                      ? "Render"
                      : "Run"}
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCell(idx, -1)}
                    disabled={idx === 0}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                    title="Move Up"
                  >
                    <ArrowUp className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCell(idx, 1)}
                    disabled={idx === cells.length - 1}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] disabled:opacity-30"
                    title="Move Down"
                  >
                    <ArrowDown className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => addCell(cell.lang === "SQL" ? "SQL" : "Python", idx)}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                    title="Add Cell Below"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCells((prev) => prev.filter((c) => c.id !== cell.id))}
                    className="rounded p-1 text-[var(--text-secondary)] hover:bg-rose-500/15 hover:text-rose-500"
                    title="Delete Cell"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Cell Body */}
              <div className="p-3.5">
                {cell.lang === "Markdown" ? (
                  <textarea
                    ref={(el) => registerCellFocus(cell.id, el ? () => el.focus() : null)}
                    value={cell.content}
                    onChange={(e) => updateCell(cell.id, { content: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && e.shiftKey) {
                        e.preventDefault();
                        updateCell(cell.id, { renderedMd: true });
                        advanceFocus(idx);
                      }
                    }}
                    rows={Math.max(3, Math.min(12, cell.content.split("\n").length + 1))}
                    placeholder="Write Markdown notes (# Headings, **bold**, tables, `code`) — press Shift+Enter to render"
                    className="w-full rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-900 outline-none focus:border-[var(--accent-primary)] dark:border-white/[0.08] dark:bg-[#06080F] dark:text-slate-100"
                  />
                ) : cell.lang === "AI Prompt" ? (
                  <div className="flex flex-wrap gap-2">
                    <input
                      ref={(el) => registerCellFocus(cell.id, el ? () => el.focus() : null)}
                      value={cell.content}
                      onChange={(e) => updateCell(cell.id, { content: e.target.value })}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" && e.shiftKey) {
                          e.preventDefault();
                          void runSingleCell(cell, idx, true);
                        }
                      }}
                      placeholder="Describe Python or SQL code to generate and execute below..."
                      className="flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-[var(--accent-primary)] dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
                    />
                    <select
                      value={cell.targetAiLang || "python"}
                      onChange={(e) =>
                        updateCell(cell.id, { targetAiLang: e.target.value as "python" | "sql" })
                      }
                      className="rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200"
                    >
                      <option value="python">Target: Python</option>
                      <option value="sql">Target: SQL</option>
                    </select>
                  </div>
                ) : (
                  <NotebookCodeEditor
                    value={cell.content}
                    language={cell.lang === "SQL" ? "sql" : "python"}
                    onChange={(nextVal) => updateCell(cell.id, { content: nextVal })}
                    onShiftEnter={() => {
                      void runSingleCell(cell, idx, true);
                    }}
                    registerFocus={(fn) => registerCellFocus(cell.id, fn)}
                  />
                )}
              </div>

              {/* Running Shimmer Output */}
              {runningId === cell.id && (
                <div className="space-y-2 border-t border-slate-200 bg-slate-50 p-3.5 dark:border-white/[0.06] dark:bg-[#090D16]">
                  <SkeletonShimmerBar className="h-4 w-1/3" />
                  <SkeletonShimmerBar className="h-20 w-full" />
                </div>
              )}

              {/* Attached Output */}
              {cell.result &&
                (cell.result.error || cleanedStdout || hasTable || hasFigures) && (
                  <div className="space-y-3 border-t border-slate-200 bg-slate-50 p-3.5 dark:border-white/[0.06] dark:bg-[#090D16]">
                    {cell.result.error ? (
                      <pre className="overflow-x-auto rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-600 dark:text-rose-300">
                        {cell.result.error}
                      </pre>
                    ) : (
                      cleanedStdout && (
                        <pre className="max-h-48 overflow-auto rounded-lg border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0D1322] dark:text-slate-200">
                          {cleanedStdout}
                        </pre>
                      )
                    )}

                    {hasTable && (
                      <PaginatedResultTable
                        columns={cell.result.columns}
                        records={tableRows}
                      />
                    )}

                    {hasFigures &&
                      cell.result.figures.map((figItem, fIdx) => (
                        <div
                          key={fIdx}
                          className="overflow-hidden rounded-lg border border-slate-200 bg-white p-2 dark:border-slate-800 dark:bg-[#0D1322]"
                        >
                          <PlotlyChart figure={figItem.figure_json} height={330} />
                        </div>
                      ))}
                  </div>
                )}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
