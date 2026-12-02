"use client";

import React, { useEffect, useState } from "react";
import { Award, FlaskConical, Play } from "lucide-react";
import {
  fetchAutoMLRuns,
  fetchDatasets,
  trainAutoML,
  type AutoMLTrainResponse,
} from "@/lib/api";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { PlotlyChart } from "@/components/ui/PlotlyChart";
import { WorkspaceSkeleton } from "@/components/ui/WorkspaceSkeleton";

export function ModelFoundryWorkspace({
  onToast,
}: {
  onToast: (msg: string) => void;
}) {
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState("");
  const [columns, setColumns] = useState<string[]>([]);
  const [targetCol, setTargetCol] = useState("");
  const [taskType, setTaskType] = useState<"auto" | "regression" | "classification">("auto");
  const [training, setTraining] = useState(false);
  const [result, setResult] = useState<AutoMLTrainResponse | null>(null);
  const [runs, setRuns] = useState<Record<string, unknown>[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const [ds, r] = await Promise.all([fetchDatasets(), fetchAutoMLRuns()]);
        const layerOrder = (ds.layers || []).map((l) => l.layer_name);
        const ordered = layerOrder.length
          ? [
              ...layerOrder.filter((n) => n !== "bronze").flatMap((n) => (ds.catalog[n] || []).map((t) => t.fqn)),
              ...(ds.catalog.bronze || []).map((t) => t.fqn),
            ]
          : [
              ...(ds.catalog.silver || []).map((t) => t.fqn),
              ...(ds.catalog.gold || []).map((t) => t.fqn),
              ...(ds.catalog.bronze || []).map((t) => t.fqn),
            ];
        setTables(ordered);
        if (ordered.length > 0) setSelectedTable(ordered[0]);
        setRuns(r.runs);
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load Model Foundry");
      }
    })();
  }, [onToast]);

  useEffect(() => {
    if (!selectedTable) return;
    (async () => {
      try {
        const detail = await fetchDatasets(selectedTable);
        const cols = detail.selected?.profiling.map((p) => p.Column).filter((c) => !c.startsWith("_")) || [];
        setColumns(cols);
        if (cols.length > 0) {
          setTargetCol(cols.includes("Profit") ? "Profit" : cols[cols.length - 1]);
        }
      } catch {
        // ignore
      }
    })();
  }, [selectedTable]);

  const handleTrain = async () => {
    if (!selectedTable || !targetCol) return;
    setTraining(true);
    try {
      const res = await trainAutoML({
        table_fqn: selectedTable,
        target_column: targetCol,
        task_type: taskType === "auto" ? null : taskType,
      });
      setResult(res);
      const updated = await fetchAutoMLRuns();
      setRuns(updated.runs);
      onToast(`Best Model: ${String(res.best_model.Model || "")}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "AutoML training failed");
    } finally {
      setTraining(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid gap-5 lg:grid-cols-12">
        {/* Config Panel */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none lg:col-span-4">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
            <FlaskConical className="h-4 w-4" />
            Experiment Setup
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">Lakehouse Table</label>
            <select
              value={selectedTable}
              onChange={(e) => setSelectedTable(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
            >
              {tables.map((t) => (
                <option key={t} value={t}>{t}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">Target Column</label>
            <select
              value={targetCol}
              onChange={(e) => setTargetCol(e.target.value)}
              className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
            >
              {columns.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-medium text-slate-600 dark:text-slate-400">Task Mode</label>
            <div className="grid grid-cols-3 gap-1.5">
              {(["auto", "regression", "classification"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setTaskType(m)}
                  className={`rounded-lg border px-2 py-1.5 text-xs font-medium capitalize transition-colors ${
                    taskType === m
                      ? "border-sky-400 bg-sky-50 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400"
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <MagneticButton onClick={handleTrain} disabled={training || !targetCol} className="w-full">
            <Play className="h-3.5 w-3.5" />
            {training ? "Training Pipelines..." : "Train & Compare Models"}
          </MagneticButton>
        </div>

        {/* Leaderboard & Feature Importance */}
        <div className="space-y-4 lg:col-span-8">
          {training ? (
            <div className="vektor-card space-y-3 rounded-xl p-5">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-primary)]">
                <FlaskConical className="h-4 w-4 animate-pulse" />
                Benchmarking Scikit-learn regression &amp; classification candidates...
              </div>
              <WorkspaceSkeleton rows={3} />
            </div>
          ) : result ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 shadow-sm dark:border-emerald-400/35 dark:bg-emerald-400/5 dark:shadow-[0_0_24px_rgba(16,185,129,0.12)]">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg border border-emerald-300 bg-emerald-100 p-2 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/15 dark:text-emerald-300">
                    <Award className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-300">
                      🏆 Best Model: {String(result.best_model.Model)}
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">
                      {result.table} &rarr; {result.target} ({result.task_type.toUpperCase()}) &bull;
                      Train {result.train_rows} / Test {result.test_rows}
                    </div>
                  </div>
                </div>
              </div>

              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
                <table className="w-full text-left font-mono text-xs">
                  <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                    <tr>
                      {Object.keys(result.leaderboard[0] || {}).map((k) => (
                        <th key={k} className="py-2 pr-4">{k}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-200">
                    {result.leaderboard.map((row, idx) => {
                      const isWinner = row.Model === result.best_model.Model;
                      return (
                        <tr key={idx} className={isWinner ? "bg-emerald-50 font-semibold text-emerald-800 dark:bg-emerald-400/5 dark:text-emerald-200" : ""}>
                          {Object.values(row).map((v, j) => (
                            <td key={j} className="py-2 pr-4">{String(v)}</td>
                          ))}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {result.feature_importance_figure_json && (
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
                  <PlotlyChart figure={result.feature_importance_figure_json} height={310} />
                </div>
              )}
            </>
          ) : (
            <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/70 text-sm text-slate-500 dark:border-white/10 dark:bg-[#0D121F]/60">
              Configure a target column and click Train &amp; Compare Models to benchmark Scikit-learn models.
            </div>
          )}
        </div>
      </div>

      {/* Persistent Experiment Registry */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
          Experiment Run Registry
        </h3>
        {runs.length === 0 ? (
          <p className="text-xs text-slate-500">No AutoML experiments logged yet.</p>
        ) : (
          <div className="max-h-60 overflow-auto">
            <table className="w-full text-left font-mono text-xs">
              <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Run ID</th>
                  <th className="py-2 pr-3">Table</th>
                  <th className="py-2 pr-3">Target</th>
                  <th className="py-2 pr-3">Model</th>
                  <th className="py-2">Metrics</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-300">
                {runs.map((r, i) => (
                  <tr key={i}>
                    <td className="py-1.5 pr-3 text-sky-600 dark:text-sky-400">{String(r.run_id)}</td>
                    <td className="py-1.5 pr-3">{String(r.table_fqn)}</td>
                    <td className="py-1.5 pr-3">{String(r.target_column)}</td>
                    <td className="py-1.5 pr-3">{String(r.model_name)}</td>
                    <td className="py-1.5 text-slate-500 dark:text-slate-400">{String(r.metrics_json)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
