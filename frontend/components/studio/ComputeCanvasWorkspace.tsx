"use client";

import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { ArrowDown, ArrowUp, BookOpen, Download, FilePlus2, Play, Plus, Save, Sparkles, Trash2 } from "lucide-react";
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
    content: "### Compute Canvas — Shared Python & DuckDB Kernel\nRun SQL queries and pass `df` seamlessly into Python & Plotly cells below.",
    renderedMd: true,
  },
  {
    id: "nb_2",
    lang: "SQL",
    content: "SELECT Category, Region, ROUND(SUM(Sales), 2) AS total_sales, ROUND(SUM(Profit), 2) AS total_profit\nFROM silver.sales_clean\nGROUP BY Category, Region\nORDER BY total_sales DESC;",
  },
  {
    id: "nb_3",
    lang: "Python",
    content: "# `df` holds the result from Cell 2 automatically\nfig = px.bar(df, x='Category', y='total_sales', color='Region', barmode='group', title='Sales by Category & Region')\ndf.head(10)",
  },
  {
    id: "nb_4",
    lang: "AI Prompt",
    targetAiLang: "python",
    content: "Compute profit margin percentage by Sub_Category from silver.sales_clean and plot top 8.",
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

  const loadNotebookList = useCallback(
    async (selectId?: string | null) => {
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
    },
    []
  );

  useEffect(() => {
    void loadNotebookList(initialNotebookId);
  }, [initialNotebookId, loadNotebookList]);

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
      Markdown: "#### Section Note\nDocument findings here.",
      "AI Prompt": "",
    };
    const next: NotebookCell = {
      id: `cell_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      lang,
      targetAiLang: "python",
      content: defaults[lang],
    };
    setCells((prev) => {
      if (index === undefined) return [...prev, next];
      const copy = [...prev];
      copy.splice(index + 1, 0, next);
      return copy;
    });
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

  const runSingleCell = async (cell: NotebookCell, idx: number) => {
    if (cell.lang === "Markdown") {
      updateCell(cell.id, { renderedMd: !cell.renderedMd });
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
        const execRes = await executeNotebookCell(res.target_mode as "python" | "sql", res.code, sessionId);
        newCell.result = execRes;
        setCells((prev) => {
          const copy = [...prev];
          copy.splice(idx + 1, 0, newCell);
          return copy;
        });
        onToast(`Generated & executed ${generatedLang} cell below`);
      } else {
        const mode = cell.lang === "SQL" ? "sql" : "python";
        const res = await executeNotebookCell(mode, cell.content, sessionId);
        updateCell(cell.id, { result: res });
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
    downloadFile("vektor_canvas.ipynb", JSON.stringify(nb, null, 2), "application/x-ipynb+json");
  };

  const exportPy = () => {
    const lines = ["# Vektor Studio Compute Canvas Export", ""];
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
    downloadFile("vektor_canvas.py", lines.join("\n"), "text/x-python");
  };

  return (
    <div className="space-y-4">
      {/* Saved Notebook Persistence Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0D121F] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <BookOpen className="h-4 w-4 text-sky-400" />
          <input
            type="text"
            value={notebookTitle}
            onChange={(e) => setNotebookTitle(e.target.value)}
            placeholder="Notebook title"
            className="w-48 rounded-md border border-white/10 bg-[#06080F] px-2.5 py-1 text-xs font-medium text-white outline-none focus:border-sky-400/50"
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
              className="rounded-md border border-white/10 bg-[#06080F] px-2.5 py-1 text-xs text-slate-300 outline-none focus:border-sky-400/50"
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
            onClick={handleNewNotebook}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1 text-xs text-slate-300 hover:border-white/25"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> New
          </button>
          <button
            onClick={handleSaveNotebook}
            disabled={savingNb}
            className="inline-flex items-center gap-1 rounded-md border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-500/20 disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" /> {savingNb ? "Saving..." : "Save"}
          </button>
          {activeNotebookId && (
            <button
              onClick={handleDeleteActiveNotebook}
              title="Delete saved notebook"
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-1 text-xs text-rose-300 hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Top Notebook Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-[#0D121F] px-3.5 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            onClick={() => addCell("Python")}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#06080F] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400/40"
          >
            <Plus className="h-3.5 w-3.5 text-sky-400" /> Code
          </button>
          <button
            onClick={() => addCell("SQL")}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#06080F] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-amber-400/40"
          >
            <Plus className="h-3.5 w-3.5 text-amber-400" /> SQL
          </button>
          <button
            onClick={() => addCell("Markdown")}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#06080F] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-white/30"
          >
            <Plus className="h-3.5 w-3.5 text-slate-400" /> Text
          </button>
          <button
            onClick={() => addCell("AI Prompt")}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#06080F] px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-emerald-400/40"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" /> AI Prompt
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <MagneticButton onClick={runAll} className="px-3 py-1.5 text-xs">
            <Play className="h-3 w-3" /> Run All
          </MagneticButton>
          <button
            onClick={() => setCells((prev) => prev.map((c) => ({ ...c, result: undefined })))}
            className="rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/[0.04]"
          >
            Clear Outputs
          </button>
          <button
            onClick={exportIpynb}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:border-sky-400/40"
          >
            <Download className="h-3 w-3" /> .ipynb
          </button>
          <button
            onClick={exportPy}
            className="inline-flex items-center gap-1 rounded-md border border-white/10 px-2.5 py-1.5 text-xs text-slate-300 hover:border-sky-400/40"
          >
            <Download className="h-3 w-3" /> .py
          </button>
        </div>
      </div>

      {/* Notebook Cells */}
      <div className="space-y-3">
        {cells.map((cell, idx) => (
          <motion.div
            key={cell.id}
            layout
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="rounded-xl border border-white/[0.08] bg-[#0D121F]"
          >
            {/* Cell Header */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3.5 py-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-semibold text-sky-400">
                  {cell.lang === "Markdown" ? "Md:" : cell.lang === "AI Prompt" ? "AI:" : `In [${idx + 1}]:`}
                </span>
                <select
                  value={cell.lang}
                  onChange={(e) => updateCell(cell.id, { lang: e.target.value as CellLang, renderedMd: false })}
                  className="rounded-md border border-white/10 bg-[#06080F] px-2 py-1 font-mono text-xs text-slate-200 outline-none focus:border-sky-400"
                >
                  <option value="Python">Python</option>
                  <option value="SQL">SQL</option>
                  <option value="Markdown">Markdown</option>
                  <option value="AI Prompt">AI Prompt</option>
                </select>
                {cell.result && (
                  <span className="rounded bg-[#06080F] px-2 py-0.5 font-mono text-[10px] text-slate-400">
                    {cell.result.duration_ms}ms
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() => runSingleCell(cell, idx)}
                  disabled={runningId === cell.id}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-400/15 px-2.5 py-1 text-xs font-medium text-sky-300 hover:bg-sky-400/25"
                >
                  <Play className="h-3 w-3" />
                  {runningId === cell.id
                    ? "Running..."
                    : cell.lang === "AI Prompt"
                    ? "Generate"
                    : cell.lang === "Markdown"
                    ? cell.renderedMd
                      ? "Edit"
                      : "Render"
                    : "Run"}
                </button>
                <button
                  onClick={() => moveCell(idx, -1)}
                  disabled={idx === 0}
                  className="rounded p-1 text-slate-400 hover:bg-white/[0.06] disabled:opacity-30"
                  title="Move Up"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => moveCell(idx, 1)}
                  disabled={idx === cells.length - 1}
                  className="rounded p-1 text-slate-400 hover:bg-white/[0.06] disabled:opacity-30"
                  title="Move Down"
                >
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => addCell(cell.lang === "SQL" ? "SQL" : "Python", idx)}
                  className="rounded p-1 text-slate-400 hover:bg-white/[0.06]"
                  title="Add Cell Below"
                >
                  <Plus className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => setCells((prev) => prev.filter((c) => c.id !== cell.id))}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-400"
                  title="Delete Cell"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Cell Body */}
            <div className="p-3.5">
              {cell.lang === "Markdown" && cell.renderedMd ? (
                <div className="whitespace-pre-wrap text-sm text-slate-200">{cell.content}</div>
              ) : cell.lang === "AI Prompt" ? (
                <div className="flex flex-wrap gap-2">
                  <input
                    value={cell.content}
                    onChange={(e) => updateCell(cell.id, { content: e.target.value })}
                    placeholder="Describe Python or SQL code to generate and execute below..."
                    className="flex-1 rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-sm text-slate-100 outline-none focus:border-sky-400"
                  />
                  <select
                    value={cell.targetAiLang || "python"}
                    onChange={(e) =>
                      updateCell(cell.id, { targetAiLang: e.target.value as "python" | "sql" })
                    }
                    className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 font-mono text-xs text-slate-200"
                  >
                    <option value="python">Target: Python</option>
                    <option value="sql">Target: SQL</option>
                  </select>
                </div>
              ) : (
                <textarea
                  value={cell.content}
                  onChange={(e) => updateCell(cell.id, { content: e.target.value })}
                  rows={Math.max(3, Math.min(12, cell.content.split("\n").length + 1))}
                  className="w-full rounded-lg border border-white/[0.06] bg-[#06080F] p-3 font-mono text-xs leading-relaxed text-slate-100 outline-none focus:border-sky-400/60"
                />
              )}
            </div>

            {/* Running Shimmer Output */}
            {runningId === cell.id && (
              <div className="space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 p-3.5">
                <SkeletonShimmerBar className="h-4 w-1/3" />
                <SkeletonShimmerBar className="h-20 w-full" />
              </div>
            )}

            {/* Attached Output */}
            {cell.result && (
              <div className="space-y-3 border-t border-white/[0.06] bg-[#06080F]/55 p-3.5">
                {cell.result.error ? (
                  <pre className="overflow-x-auto rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 font-mono text-xs text-rose-300">
                    {cell.result.error}
                  </pre>
                ) : (
                  cell.result.output_text && (
                    <pre className="max-h-44 overflow-auto font-mono text-xs text-slate-300">
                      {cell.result.output_text}
                    </pre>
                  )
                )}

                {cell.result.dataframe_records.length > 0 && (
                  <div className="max-h-56 overflow-auto rounded-lg border border-white/[0.06]">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-white/[0.08] bg-[#0D121F] text-slate-400">
                        <tr>
                          {cell.result.columns.map((col) => (
                            <th key={col} className="whitespace-nowrap px-3 py-2">
                              {col}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.04] text-slate-300">
                        {cell.result.dataframe_records.slice(0, 20).map((row, rIdx) => (
                          <tr key={rIdx}>
                            {cell.result!.columns.map((col) => (
                              <td key={col} className="whitespace-nowrap px-3 py-1.5">
                                {String(row[col] ?? "")}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {cell.result.figures.map((figItem, fIdx) => (
                  <PlotlyChart key={fIdx} figure={figItem.figure_json} height={320} />
                ))}
              </div>
            )}
          </motion.div>
        ))}
      </div>
    </div>
  );
}
