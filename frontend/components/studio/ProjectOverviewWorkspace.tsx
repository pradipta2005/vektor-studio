"use client";

import React, { useCallback, useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Code2,
  Database,
  FlaskConical,
  GitBranch,
  Layers,
  MessageSquare,
  Plus,
  RefreshCw,
  Sparkles,
  Workflow,
} from "lucide-react";
import {
  fetchProjectOverview,
  type OverviewDatasetRow,
  type ProjectOverviewResponse,
} from "@/lib/api";
import { SkeletonShimmerBar, WorkspaceSkeleton } from "@/components/ui/WorkspaceSkeleton";

export type StudioWorkspaceTarget =
  | "overview"
  | "vault"
  | "copilot"
  | "canvas"
  | "pulse"
  | "foundry"
  | "flows";

export interface WorkspaceResumeOptions {
  conversationId?: string | null;
  startNewChat?: boolean;
  dashboardId?: string | null;
  tableFqn?: string | null;
  notebookId?: string | null;
}

function formatRelativeTime(iso?: string | null): string {
  if (!iso) return "just now";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "recently";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 604800) return `${Math.floor(diffSec / 86400)}d ago`;
  return new Date(ts).toLocaleDateString();
}

function layerBadgeClass(layer?: string): string {
  const l = (layer || "").toLowerCase();
  if (l === "bronze") {
    return "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-300";
  }
  if (l === "silver") {
    return "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300";
  }
  if (l === "gold") {
    return "border-yellow-400/60 bg-yellow-50 text-yellow-700 dark:border-yellow-400/30 dark:bg-yellow-400/10 dark:text-yellow-200";
  }
  return "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-400/30 dark:bg-indigo-400/10 dark:text-indigo-300";
}

function extractTransformLabels(ds: OverviewDatasetRow): string[] {
  const arr = ds.transformations_applied || [];
  if (!Array.isArray(arr)) return [];
  return arr
    .slice(0, 3)
    .map((item) => {
      if (typeof item === "string") return item;
      if (item && typeof item === "object") {
        return String(item.summary || item.description || item.id || "transform");
      }
      return "transform";
    })
    .filter(Boolean);
}

export function ProjectOverviewWorkspace({
  projectId,
  projectName,
  projectDescription,
  onNavigate,
  onToast,
}: {
  projectId: string | null;
  projectName: string;
  projectDescription?: string;
  onNavigate: (target: StudioWorkspaceTarget, opts?: WorkspaceResumeOptions) => void;
  onToast: (msg: string) => void;
}) {
  const [overview, setOverview] = useState<ProjectOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadOverview = useCallback(
    async (isManual = false) => {
      if (!projectId) {
        setLoading(false);
        return;
      }
      if (isManual) setRefreshing(true);
      else setLoading(true);
      try {
        const res = await fetchProjectOverview(projectId);
        setOverview(res);
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load project overview");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [projectId, onToast]
  );

  useEffect(() => {
    void loadOverview(false);
  }, [loadOverview]);

  const telemetry = overview?.telemetry || {
    datasets_count: 0,
    conversations_count: 0,
    messages_count: 0,
    dashboards_count: 0,
    notebooks_count: 0,
    automl_runs_count: 0,
    workflows_count: 0,
    custom_layers_count: 0,
  };

  const restoredTables = overview?.hydration?.tables_restored || [];

  const statsStrip = [
    {
      label: "Datasets & Layers",
      value: telemetry.datasets_count,
      sub: `${overview?.layers?.length || 3} Medallion stages`,
      icon: Database,
      accent: "text-sky-600 dark:text-sky-400",
    },
    {
      label: "Co-Pilot Threads",
      value: telemetry.conversations_count,
      sub: `${telemetry.messages_count} persisted msgs`,
      icon: Sparkles,
      accent: "text-indigo-600 dark:text-indigo-400",
    },
    {
      label: "Saved Dashboards",
      value: telemetry.dashboards_count,
      sub: "Live Pulse BI boards",
      icon: BarChart3,
      accent: "text-emerald-600 dark:text-emerald-400",
    },
    {
      label: "Compute & Flows",
      value: telemetry.notebooks_count + telemetry.workflows_count,
      sub: `${telemetry.notebooks_count} nb · ${telemetry.automl_runs_count} ML · ${telemetry.workflows_count} DAGs`,
      icon: Workflow,
      accent: "text-amber-600 dark:text-amber-300",
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header Banner */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
        className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200/90 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#0B101D]"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-400/25 dark:bg-emerald-400/10 dark:text-emerald-300">
              <CheckCircle2 className="h-3 w-3" /> Supabase Persisted
            </span>
            {overview?.hydration?.hydrated && restoredTables.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-sky-300/80 bg-sky-50 px-2.5 py-0.5 text-[11px] font-medium text-sky-700 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-300">
                Re-hydrated {restoredTables.length} table{restoredTables.length === 1 ? "" : "s"}
              </span>
            )}
          </div>
          <h2 className="mt-2 truncate text-xl font-semibold tracking-tight text-slate-900 dark:text-white">
            {overview?.project?.name || projectName || "Active Workspace"}
          </h2>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {overview?.project?.description ||
              projectDescription ||
              "Jump straight back into any saved Co-Pilot thread, BI board, Medallion table, notebook, or DAG pipeline."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => onNavigate("copilot", { startNewChat: true })}
            className="preserve-white inline-flex items-center gap-1.5 rounded-lg bg-sky-600 px-3 py-1.5 text-xs font-medium text-white shadow-sm transition-colors hover:bg-sky-500"
          >
            <Plus className="h-3.5 w-3.5" /> New Co-Pilot Analysis
          </button>
          <button
            onClick={() => onNavigate("vault")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-500/10 dark:text-sky-200 dark:hover:bg-sky-500/20"
          >
            <Database className="h-3.5 w-3.5" /> Open Data Vault
          </button>
          <button
            onClick={() => void loadOverview(true)}
            disabled={refreshing || loading}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-100 disabled:opacity-50 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-300 dark:hover:border-white/25 dark:hover:bg-[#0B101D]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
            Sync
          </button>
        </div>
      </motion.div>

      {/* Telemetry Strip */}
      <div className="grid grid-cols-1 divide-y divide-slate-200 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm dark:divide-white/[0.06] dark:border-white/[0.08] dark:bg-[#0D121F] sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
        {statsStrip.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className="px-4 py-3.5">
              <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                <span>{stat.label}</span>
                <Icon className={`h-4 w-4 ${stat.accent}`} />
              </div>
              <div className="mt-1.5 text-2xl font-semibold tabular-nums tracking-tight text-slate-900 dark:text-white">
                {loading ? "—" : stat.value}
              </div>
              <div className="mt-0.5 text-[11px] text-slate-500">{stat.sub}</div>
            </div>
          );
        })}
      </div>

      {/* Main 2-Column Resume Grid: Conversations + BI Dashboards */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Recent Co-Pilot Conversations */}
        <section className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <MessageSquare className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Recent Co-Pilot Conversations</h3>
            </div>
            <button
              onClick={() => onNavigate("copilot", { startNewChat: true })}
              className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              + New Chat
            </button>
          </div>

          {loading ? (
            <WorkspaceSkeleton rows={3} />
          ) : (overview?.conversations?.length || 0) === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 py-8 text-center dark:border-white/10">
              <Sparkles className="mb-2 h-5 w-5 text-slate-400 dark:text-slate-500" />
              <p className="text-xs text-slate-600 dark:text-slate-400">No Co-Pilot conversations yet in this project.</p>
              <button
                onClick={() => onNavigate("copilot", { startNewChat: true })}
                className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100 dark:border-indigo-400/40 dark:bg-indigo-500/10 dark:text-indigo-200 dark:hover:bg-indigo-500/20"
              >
                Start First Analysis <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {overview!.conversations.slice(0, 5).map((conv) => (
                <div
                  key={conv.id}
                  className="group flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/90 px-3 py-2.5 transition-colors hover:border-indigo-400/50 dark:border-white/[0.06] dark:bg-[#06080F]/80 dark:hover:border-indigo-400/35"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-xs font-medium text-slate-900 dark:text-white">{conv.title || "Untitled Thread"}</span>
                      <span className="shrink-0 rounded bg-slate-200/80 px-1.5 py-0.5 text-[10px] tabular-nums text-slate-700 dark:bg-white/[0.06] dark:text-slate-300">
                        {conv.message_count ?? 0} msgs
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">
                      {conv.last_message_preview || "Click to inspect conversation artifacts and SQL"}
                    </p>
                    <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                      <Clock className="h-2.5 w-2.5" />
                      <span>Updated {formatRelativeTime(conv.last_message_at || conv.updated_at)}</span>
                    </div>
                  </div>
                  <button
                    onClick={() => onNavigate("copilot", { conversationId: conv.id })}
                    className="inline-flex shrink-0 items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-medium text-indigo-700 transition-colors hover:bg-indigo-100 dark:border-indigo-400/35 dark:bg-indigo-500/10 dark:text-indigo-200 dark:hover:bg-indigo-500/25"
                  >
                    Resume Chat <ArrowRight className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Saved BI Dashboards */}
        <section className="flex flex-col rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Saved BI Dashboards</h3>
            </div>
            <button
              onClick={() => onNavigate("pulse")}
              className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
            >
              Open Live Pulse
            </button>
          </div>

          {loading ? (
            <WorkspaceSkeleton rows={3} />
          ) : (overview?.dashboards?.length || 0) === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 py-8 text-center dark:border-white/10">
              <BarChart3 className="mb-2 h-5 w-5 text-slate-400 dark:text-slate-500" />
              <p className="text-xs text-slate-600 dark:text-slate-400">No saved BI dashboards yet.</p>
              <button
                onClick={() => onNavigate("pulse")}
                className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-400/35 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
              >
                Build Dashboard in Live Pulse <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              {overview!.dashboards.slice(0, 5).map((dash) => {
                const cfg = dash.config_json || {};
                const tblCount = Array.isArray(cfg.tables) ? cfg.tables.length : 0;
                const chartCount = Array.isArray(cfg.charts) ? cfg.charts.length : 0;
                const kpiCount = Array.isArray(cfg.kpis) ? cfg.kpis.length : 0;
                return (
                  <div
                    key={dash.id}
                    className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-slate-50/90 px-3 py-2.5 transition-colors hover:border-emerald-400/50 dark:border-white/[0.06] dark:bg-[#06080F]/80 dark:hover:border-emerald-400/35"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium text-slate-900 dark:text-white">{dash.title}</div>
                      <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        {tblCount} table{tblCount === 1 ? "" : "s"} · {kpiCount} KPI{kpiCount === 1 ? "" : "s"} · {chartCount} chart{chartCount === 1 ? "" : "s"}
                      </div>
                      <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500">
                        <Clock className="h-2.5 w-2.5" />
                        <span>Saved {formatRelativeTime(dash.updated_at)}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => onNavigate("pulse", { dashboardId: dash.id })}
                      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 transition-colors hover:bg-emerald-100 dark:border-emerald-400/35 dark:bg-emerald-500/10 dark:text-emerald-200 dark:hover:bg-emerald-500/25"
                    >
                      Open Dashboard <ArrowRight className="h-3 w-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Medallion Data Vault Lineage & Transformations */}
      <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F]">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Layers className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Medallion Vault & Transformation Lineage</h3>
          </div>
          <button
            onClick={() => onNavigate("vault")}
            className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400"
          >
            Manage Layers & Transforms
          </button>
        </div>

        {loading ? (
          <SkeletonShimmerBar className="h-24 w-full" />
        ) : (overview?.datasets?.length || 0) === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-200 py-8 text-center dark:border-white/10">
            <Database className="mb-2 h-5 w-5 text-slate-400 dark:text-slate-500" />
            <p className="text-xs text-slate-600 dark:text-slate-400">
              No datasets registered in this project yet. Upload CSV/Parquet or seed the enterprise demo.
            </p>
            <button
              onClick={() => onNavigate("vault")}
              className="mt-2.5 inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-400/40 dark:bg-sky-500/10 dark:text-sky-200 dark:hover:bg-sky-500/20"
            >
              Go to Data Vault <ArrowRight className="h-3 w-3" />
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 text-[11px] text-slate-600 dark:border-white/[0.06] dark:text-slate-400">
                  <th className="py-2 pr-3 font-medium">Table</th>
                  <th className="py-2 pr-3 font-medium">Layer</th>
                  <th className="py-2 pr-3 font-medium">Parent Lineage</th>
                  <th className="py-2 pr-3 font-medium">Rows</th>
                  <th className="py-2 pr-3 font-medium">Transformations Applied</th>
                  <th className="py-2 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.04]">
                {overview!.datasets.map((ds) => {
                  const stage = ds.layer_name || ds.medallion_stage || "bronze";
                  const transforms = extractTransformLabels(ds);
                  return (
                    <tr key={ds.id || ds.table_name} className="hover:bg-slate-50 dark:hover:bg-white/[0.02]">
                      <td className="py-2.5 pr-3 font-mono text-[11px] font-medium text-slate-900 dark:text-white">
                        {ds.table_name}
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${layerBadgeClass(
                            stage
                          )}`}
                        >
                          {stage}
                        </span>
                      </td>
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                        {ds.parent_table || "raw upload"}
                      </td>
                      <td className="py-2.5 pr-3 tabular-nums text-slate-700 dark:text-slate-300">
                        {(ds.row_count ?? 0).toLocaleString()}
                      </td>
                      <td className="py-2.5 pr-3">
                        {transforms.length === 0 ? (
                          <span className="text-[11px] text-slate-500">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {transforms.map((t, idx) => (
                              <span
                                key={`${ds.table_name}_${idx}`}
                                className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-700 dark:bg-white/[0.06] dark:text-slate-300"
                              >
                                {t}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        <button
                          onClick={() => onNavigate("vault", { tableFqn: ds.table_name })}
                          className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-500/10 dark:text-sky-200 dark:hover:bg-sky-500/20"
                        >
                          Inspect <ArrowRight className="h-3 w-3" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Bottom Row: Notebooks, AutoML Runs, Saved Flows */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        {/* Saved Notebooks */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="h-4 w-4 text-sky-600 dark:text-sky-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Notebooks</h3>
            </div>
            <button onClick={() => onNavigate("canvas")} className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
              Open Canvas
            </button>
          </div>
          {(overview?.notebooks?.length || 0) === 0 ? (
            <p className="text-xs text-slate-500">No saved notebooks yet. Save any session from Compute Canvas.</p>
          ) : (
            <div className="space-y-2">
              {overview!.notebooks.slice(0, 4).map((nb) => (
                <button
                  key={nb.id}
                  onClick={() => onNavigate("canvas", { notebookId: nb.id })}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-left transition-colors hover:border-sky-400/50 dark:border-white/[0.06] dark:bg-[#06080F]/80 dark:hover:border-sky-400/35"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-900 dark:text-white">{nb.title}</div>
                    <div className="text-[10px] text-slate-500">
                      {Array.isArray(nb.cells_json) ? nb.cells_json.length : 0} cells · {formatRelativeTime(nb.updated_at)}
                    </div>
                  </div>
                  <Code2 className="h-3.5 w-3.5 shrink-0 text-sky-600 dark:text-sky-400" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* AutoML Runs */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-amber-600 dark:text-amber-300" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">AutoML Models</h3>
            </div>
            <button onClick={() => onNavigate("foundry")} className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
              Open Foundry
            </button>
          </div>
          {(overview?.automl_runs?.length || 0) === 0 ? (
            <p className="text-xs text-slate-500">No models trained yet in this project.</p>
          ) : (
            <div className="space-y-2">
              {overview!.automl_runs.slice(0, 4).map((run) => (
                <button
                  key={run.id}
                  onClick={() => onNavigate("foundry")}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-left transition-colors hover:border-amber-400/50 dark:border-white/[0.06] dark:bg-[#06080F]/80 dark:hover:border-amber-400/35"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-900 dark:text-white">
                      {run.best_model} → <span className="font-mono text-amber-600 dark:text-amber-300">{run.target_column}</span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {String(run.metrics_json?.table_fqn || "dataset")} · {formatRelativeTime(run.created_at)}
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </section>

        {/* Saved Flow Pipelines */}
        <section className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F]">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <GitBranch className="h-4 w-4 text-indigo-500 dark:text-indigo-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-white">Saved Flow Pipelines</h3>
            </div>
            <button onClick={() => onNavigate("flows")} className="text-xs font-medium text-sky-600 hover:underline dark:text-sky-400">
              Open Flow Engine
            </button>
          </div>
          {(overview?.workflows?.length || 0) === 0 ? (
            <p className="text-xs text-slate-500">No saved DAG workflows yet.</p>
          ) : (
            <div className="space-y-2">
              {overview!.workflows.slice(0, 4).map((wf) => (
                <button
                  key={wf.id}
                  onClick={() => onNavigate("flows")}
                  className="flex w-full items-center justify-between rounded-lg border border-slate-200/80 bg-slate-50/90 px-3 py-2 text-left transition-colors hover:border-indigo-400/50 dark:border-white/[0.06] dark:bg-[#06080F]/80 dark:hover:border-indigo-400/35"
                >
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-900 dark:text-white">{wf.name}</div>
                    <div className="text-[10px] text-slate-500">
                      {Array.isArray(wf.steps_json) ? wf.steps_json.length : 0} stages · {wf.last_run_status || "SAVED"}
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
