"use client";

import React, { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { GitBranch, Play, Plus, Trash2 } from "lucide-react";
import {
  fetchWorkflowRuns,
  runWorkflowPipeline,
  type WorkflowRunResponse,
} from "@/lib/api";
import { MagneticButton } from "@/components/ui/MagneticButton";

interface StageItem {
  id: string;
  name: string;
  type: "INGEST_BRONZE" | "SILVER_CLEAN" | "GOLD_SQL" | "ANOMALY_ALERT";
  config: Record<string, unknown>;
  status?: string;
}

const DEFAULT_STAGES: StageItem[] = [
  { id: "st_1", name: "Bronze Ingest Check", type: "INGEST_BRONZE", config: { source_table: "bronze.sales_raw" }, status: "READY" },
  { id: "st_2", name: "Silver Cleaning Rules", type: "SILVER_CLEAN", config: { source_table: "bronze.sales_raw", target_table: "sales_clean" }, status: "READY" },
  { id: "st_3", name: "Gold KPI Transform", type: "GOLD_SQL", config: { target_table: "gold_flow_summary", sql: "SELECT Category, COUNT(*) AS orders, ROUND(SUM(Sales), 2) AS sales FROM silver.sales_clean GROUP BY Category" }, status: "READY" },
  { id: "st_4", name: "Anomaly Alert Gate", type: "ANOMALY_ALERT", config: { sql_condition: "SELECT COUNT(*) FROM silver.sales_clean WHERE Profit < 0 OR _is_outlier = TRUE", threshold: 1 }, status: "READY" },
];

export function FlowEngineWorkspace({
  onToast,
}: {
  onToast: (msg: string) => void;
}) {
  const [pipelineName, setPipelineName] = useState("Medallion_Daily_Flow");
  const [stages, setStages] = useState<StageItem[]>(DEFAULT_STAGES);
  const [running, setRunning] = useState(false);
  const [lastRun, setLastRun] = useState<WorkflowRunResponse | null>(null);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);

  const loadHistory = async () => {
    try {
      const res = await fetchWorkflowRuns();
      setHistory(res.runs);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    loadHistory();
  }, []);

  const triggerRun = async () => {
    setRunning(true);
    setStages((prev) => prev.map((s) => ({ ...s, status: "RUNNING" })));
    try {
      const res = await runWorkflowPipeline(
        pipelineName,
        stages.map((s) => ({ name: s.name, type: s.type, config: s.config }))
      );
      setLastRun(res);
      setStages((prev) =>
        prev.map((s, idx) => ({
          ...s,
          status: res.steps[idx]?.status || s.status,
        }))
      );
      await loadHistory();
      onToast(`Flow "${pipelineName}" finished: ${res.status}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Pipeline failed");
    } finally {
      setRunning(false);
    }
  };

  const addStage = (type: StageItem["type"]) => {
    const defaults: Record<StageItem["type"], { name: string; config: Record<string, unknown> }> = {
      INGEST_BRONZE: { name: "Verify Bronze", config: { source_table: "bronze.sales_raw" } },
      SILVER_CLEAN: { name: "Silver Clean", config: { source_table: "bronze.sales_raw", target_table: "sales_clean" } },
      GOLD_SQL: { name: "Gold Transform", config: { target_table: "gold_custom", sql: "SELECT Region, ROUND(SUM(Sales), 2) AS sales FROM silver.sales_clean GROUP BY Region" } },
      ANOMALY_ALERT: { name: "Anomaly Alert", config: { sql_condition: "SELECT COUNT(*) FROM silver.sales_clean WHERE Profit < 0", threshold: 1 } },
    };
    setStages((prev) => [
      ...prev,
      { id: `st_${Date.now()}`, type, ...defaults[type], status: "READY" },
    ]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0D121F] p-4">
        <div className="flex items-center gap-3">
          <GitBranch className="h-4 w-4 text-sky-400" />
          <input
            value={pipelineName}
            onChange={(e) => setPipelineName(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-1.5 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => addStage("GOLD_SQL")}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#06080F] px-3 py-1.5 text-xs text-slate-200 hover:border-sky-400/40"
          >
            <Plus className="h-3.5 w-3.5 text-sky-400" /> Add Gold Stage
          </button>
          <button
            onClick={() => setStages(DEFAULT_STAGES)}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-400 hover:text-white"
          >
            Reset DAG
          </button>
          <MagneticButton onClick={triggerRun} disabled={running}>
            <Play className="h-3.5 w-3.5" />
            {running ? "Executing DAG..." : "Run Pipeline"}
          </MagneticButton>
        </div>
      </div>

      {/* Visual Node Pipeline with Animated Pulse Connectors */}
      <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#0D121F] p-6">
        <div className="flex min-w-[720px] items-center justify-between gap-2">
          {stages.map((stItem, idx) => {
            const stColor =
              stItem.status === "SUCCEEDED"
                ? "border-emerald-400/50 text-emerald-300"
                : stItem.status === "ALERT"
                ? "border-amber-400/50 text-amber-300"
                : stItem.status === "FAILED"
                ? "border-rose-500/50 text-rose-300"
                : "border-sky-400/35 text-sky-300";

            return (
              <React.Fragment key={stItem.id}>
                <div className={`relative w-48 shrink-0 rounded-xl border bg-[#06080F] p-3.5 ${stColor}`}>
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[10px] font-semibold">
                      STAGE {idx + 1}
                    </span>
                    <button
                      onClick={() => setStages((prev) => prev.filter((s) => s.id !== stItem.id))}
                      className="text-slate-600 hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="mt-1.5 text-xs font-semibold text-slate-100">
                    {stItem.name}
                  </div>
                  <div className="mt-1 font-mono text-[10px] text-slate-500">{stItem.type}</div>
                  <div className="mt-2 font-mono text-[10px] font-semibold">
                    {stItem.status || "READY"}
                  </div>
                </div>

                {idx < stages.length - 1 && (
                  <div className="relative h-0.5 flex-1 bg-slate-800">
                    <motion.span
                      animate={{ x: ["0%", "100%"], opacity: [0.2, 1, 0.2] }}
                      transition={{ duration: 1.6, repeat: Infinity, ease: "linear" }}
                      className="absolute -top-1 h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_#38BDF8]"
                    />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Latest Execution Logs */}
      {lastRun && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-4">
          <div className="mb-2 flex items-center justify-between font-mono text-xs">
            <span className="text-slate-200">
              Latest Run: {lastRun.run_id} ({lastRun.status})
            </span>
            <span className="text-slate-400">{lastRun.duration_sec}s</span>
          </div>
          <pre className="overflow-x-auto rounded-lg bg-[#06080F] p-3 font-mono text-xs text-slate-300">
            {lastRun.logs}
          </pre>
        </div>
      )}

      {/* Persistent Run History */}
      <div className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-4">
        <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
          Pipeline Run History
        </h3>
        {history.length === 0 ? (
          <p className="text-xs text-slate-500">No workflow runs recorded yet.</p>
        ) : (
          <table className="w-full text-left font-mono text-xs">
            <thead className="border-b border-white/[0.08] text-slate-400">
              <tr>
                <th className="py-2 pr-3">Run ID</th>
                <th className="py-2 pr-3">Pipeline</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2">Duration</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.05] text-slate-300">
              {history.map((h, i) => (
                <tr key={i}>
                  <td className="py-1.5 pr-3 text-sky-400">{String(h.run_id)}</td>
                  <td className="py-1.5 pr-3">{String(h.pipeline_name)}</td>
                  <td className="py-1.5 pr-3">{String(h.status)}</td>
                  <td className="py-1.5">{String(h.duration_sec)}s</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
