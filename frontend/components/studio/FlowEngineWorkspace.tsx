"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Database,
  GitBranch,
  GripVertical,
  Layers,
  Play,
  Plus,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
} from "lucide-react";
import {
  deleteWorkflow,
  executeSavedWorkflow,
  fetchDatasets,
  fetchWorkflowRuns,
  fetchWorkflows,
  runWorkflowPipeline,
  saveWorkflow,
  type CatalogTableMeta,
  type LayerMeta,
  type SavedWorkflow,
  type WorkflowRunResponse,
} from "@/lib/api";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { WorkspaceSkeleton } from "@/components/ui/WorkspaceSkeleton";

interface BuilderStepCard {
  id: string;
  kind:
    | "quality_check"
    | "drop_duplicates"
    | "impute_missing"
    | "standardize_text"
    | "parse_dates"
    | "flag_or_remove_outliers"
    | "normalize_numeric";
  title: string;
  summary: string;
  params: Record<string, unknown>;
}

const STEP_LIBRARY: Omit<BuilderStepCard, "id">[] = [
  {
    kind: "quality_check",
    title: "Source Integrity Check",
    summary: "Verify the input dataset exists and inspect schema readability before processing.",
    params: {},
  },
  {
    kind: "drop_duplicates",
    title: "Remove Duplicate Rows",
    summary: "Keep only unique rows and drop exact duplicate records.",
    params: {},
  },
  {
    kind: "impute_missing",
    title: "Fill Missing Values",
    summary: "Fill numeric nulls with column median and text nulls with most frequent value.",
    params: { strategy: "median_mode" },
  },
  {
    kind: "standardize_text",
    title: "Standardize Text & Whitespace",
    summary: "Trim leading/trailing spaces and normalize category names to Title Case.",
    params: { case: "title", trim: true },
  },
  {
    kind: "parse_dates",
    title: "Parse Date Strings",
    summary: "Convert date/time text columns into native DuckDB timestamps.",
    params: {},
  },
  {
    kind: "flag_or_remove_outliers",
    title: "Flag Numeric Outliers (1.5x IQR)",
    summary: "Detect statistical outliers using interquartile range and mark `_is_outlier`.",
    params: { mode: "flag", iqr_multiplier: 1.5 },
  },
  {
    kind: "normalize_numeric",
    title: "Normalize Numeric Features",
    summary: "Scale numeric columns via Z-Score standardization for ML & comparison.",
    params: { method: "zscore" },
  },
];

const DEFAULT_CARDS: BuilderStepCard[] = [
  { ...STEP_LIBRARY[0], id: "card_q1" },
  { ...STEP_LIBRARY[1], id: "card_d2" },
  { ...STEP_LIBRARY[2], id: "card_i3" },
  { ...STEP_LIBRARY[5], id: "card_o4" },
];

function renderInlineCode(text: string): React.ReactNode {
  const parts = text.split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <code
          key={idx}
          className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-800 dark:bg-slate-800 dark:text-sky-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

export function FlowEngineWorkspace({
  onToast,
}: {
  onToast: (msg: string) => void;
}) {
  // Catalog metadata for pickers
  const [layers, setLayers] = useState<LayerMeta[]>([]);
  const [tables, setTables] = useState<CatalogTableMeta[]>([]);

  // Saved Flows state
  const [savedFlows, setSavedFlows] = useState<SavedWorkflow[]>([]);
  const [activeFlowId, setActiveFlowId] = useState<string | undefined>(undefined);
  const [flowName, setFlowName] = useState("Customer_Sales_Silver_Flow");

  // Stage 1: Source
  const [sourceLayer, setSourceLayer] = useState("bronze");
  const [sourceTable, setSourceTable] = useState("");

  // Stage 2: Visual Steps
  const [stepCards, setStepCards] = useState<BuilderStepCard[]>(DEFAULT_CARDS);
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [dropCardId, setDropCardId] = useState<string | null>(null);

  // Stage 3: Destination + Alert Toggle
  const [targetLayer, setTargetLayer] = useState("silver");
  const [targetTableName, setTargetTableName] = useState("sales_flow_clean");
  const [anomalyEnabled, setAnomalyEnabled] = useState(true);
  const [anomalyThreshold, setAnomalyThreshold] = useState(1);

  // Execution state
  const [saving, setSaving] = useState(false);
  const [running, setRunning] = useState(false);
  const [stageStatuses, setStageStatuses] = useState<Record<string, string>>({
    source: "READY",
    steps: "READY",
    destination: "READY",
  });
  const [lastRun, setLastRun] = useState<WorkflowRunResponse | null>(null);
  const [history, setHistory] = useState<Record<string, unknown>[]>([]);

  const loadAll = useCallback(async () => {
    try {
      const [dsRes, wfRes, runRes] = await Promise.all([
        fetchDatasets(),
        fetchWorkflows(),
        fetchWorkflowRuns(),
      ]);
      const lList = dsRes.layers || [
        { layer_name: "bronze", layer_order: 1, description: "" },
        { layer_name: "silver", layer_order: 2, description: "" },
        { layer_name: "gold", layer_order: 3, description: "" },
      ];
      setLayers(lList);
      const flatTables = lList.flatMap((l) => dsRes.catalog[l.layer_name] || []);
      setTables(flatTables);

      if (flatTables.length === 0) {
        setSourceTable("");
      } else if (!flatTables.some((t) => t.fqn === sourceTable)) {
        const firstBronze = flatTables.find((t) => t.schema === "bronze") || flatTables[0];
        setSourceLayer(firstBronze.schema);
        setSourceTable(firstBronze.fqn);
        setTargetTableName(`${firstBronze.table.replace(/_raw$/, "")}_clean`);
      }

      setSavedFlows(wfRes.workflows || []);
      setHistory(runRes.runs || []);
    } catch {
      // ignore on cold start
    }
  }, [sourceTable]);

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const sourceTablesInLayer = useMemo(() => {
    const filtered = tables.filter((t) => t.schema.toLowerCase() === sourceLayer.toLowerCase());
    return filtered.length > 0 ? filtered : tables;
  }, [tables, sourceLayer]);

  const buildBackendSteps = () => {
    const backendSteps: { name: string; type: string; config: Record<string, unknown> }[] = [];
    const hasQualityCheck = stepCards.some((c) => c.kind === "quality_check");
    if (hasQualityCheck) {
      backendSteps.push({
        name: "Verify Input Dataset",
        type: "INGEST_BRONZE",
        config: { source_table: sourceTable },
      });
    }

    const transforms = stepCards
      .filter((c) => c.kind !== "quality_check")
      .map((c) => ({ id: c.kind, enabled: true, params: c.params }));

    const cleanTargetName =
      targetTableName.trim() || `${(sourceTable.split(".")[1] || sourceTable).replace(/_raw$/, "")}_${targetLayer}`;

    backendSteps.push({
      name: `Materialize ${targetLayer}.${cleanTargetName}`,
      type: "CUSTOM_TRANSFORM",
      config: {
        source_table: sourceTable,
        target_layer: targetLayer,
        target_table: cleanTargetName,
        transformations: transforms,
      },
    });

    if (anomalyEnabled) {
      const targetFqn = `${targetLayer}.${cleanTargetName}`;
      backendSteps.push({
        name: "Anomaly Quality Gate",
        type: "ANOMALY_ALERT",
        config: {
          sql_condition: `SELECT COUNT(*) FROM ${targetFqn}`,
          threshold: anomalyThreshold,
        },
      });
    }

    return backendSteps;
  };

  const loadSavedFlow = (wfId: string) => {
    if (!wfId) {
      setActiveFlowId(undefined);
      setFlowName("New_Medallion_Flow");
      setStepCards(DEFAULT_CARDS);
      return;
    }
    const wf = savedFlows.find((w) => w.id === wfId);
    if (!wf) return;
    setActiveFlowId(wf.id);
    setFlowName(wf.name);

    const parsedCards: BuilderStepCard[] = [];
    let foundSource = sourceTable;
    let foundTargetLayer = targetLayer;
    let foundTargetTable = targetTableName;
    let foundAnomaly = false;
    let foundThreshold = 1;

    for (const s of wf.steps_json || []) {
      const cfg = (s.config || {}) as Record<string, unknown>;
      if (s.type === "INGEST_BRONZE") {
        if (typeof cfg.source_table === "string") foundSource = cfg.source_table;
        parsedCards.push({ ...STEP_LIBRARY[0], id: `card_q_${Date.now()}_${parsedCards.length}` });
      } else if (s.type === "CUSTOM_TRANSFORM" || s.type === "SILVER_CLEAN") {
        if (typeof cfg.source_table === "string") foundSource = cfg.source_table;
        if (typeof cfg.target_layer === "string") foundTargetLayer = cfg.target_layer;
        if (typeof cfg.target_table === "string") foundTargetTable = cfg.target_table;
        const trs = Array.isArray(cfg.transformations) ? cfg.transformations : [];
        for (const tr of trs) {
          const tid = typeof tr === "string" ? tr : String((tr as Record<string, unknown>).id || "");
          const libMatch = STEP_LIBRARY.find((l) => l.kind === tid);
          if (libMatch) {
            parsedCards.push({ ...libMatch, id: `card_${tid}_${parsedCards.length}` });
          }
        }
      } else if (s.type === "ANOMALY_ALERT") {
        foundAnomaly = true;
        foundThreshold = Number(cfg.threshold ?? 1);
      }
    }

    setSourceTable(foundSource);
    if (foundSource.includes(".")) setSourceLayer(foundSource.split(".")[0]);
    setTargetLayer(foundTargetLayer);
    setTargetTableName(foundTargetTable);
    setAnomalyEnabled(foundAnomaly);
    setAnomalyThreshold(foundThreshold);
    setStepCards(parsedCards.length > 0 ? parsedCards : DEFAULT_CARDS);
    setStageStatuses({ source: "READY", steps: "READY", destination: "READY" });
    onToast(`Loaded flow "${wf.name}"`);
  };

  const handleSaveFlow = async () => {
    setSaving(true);
    try {
      const res = await saveWorkflow({
        id: activeFlowId,
        name: flowName.trim() || "Medallion_Flow",
        steps: buildBackendSteps(),
      });
      setActiveFlowId(res.workflow.id);
      await loadAll();
      onToast(`Saved flow "${res.workflow.name}"`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save flow");
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFlow = async () => {
    if (!activeFlowId) return;
    try {
      await deleteWorkflow(activeFlowId);
      setActiveFlowId(undefined);
      setFlowName("New_Medallion_Flow");
      await loadAll();
      onToast("Deleted saved flow");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to delete flow");
    }
  };

  const handleRunFlow = async () => {
    if (!sourceTable) {
      onToast("Select a source dataset before running the flow.");
      return;
    }
    setRunning(true);
    setStageStatuses({ source: "RUNNING", steps: "RUNNING", destination: "RUNNING" });
    try {
      let res: WorkflowRunResponse;
      if (activeFlowId) {
        // Save latest visual edits before executing
        await saveWorkflow({
          id: activeFlowId,
          name: flowName.trim() || "Medallion_Flow",
          steps: buildBackendSteps(),
        });
        res = await executeSavedWorkflow(activeFlowId);
      } else {
        res = await runWorkflowPipeline(flowName.trim() || "Medallion_Flow", buildBackendSteps());
      }
      setLastRun(res);

      const hasFailed = res.status === "FAILED";
      const hasAlert = res.steps.some((s) => s.status === "ALERT");
      setStageStatuses({
        source: res.steps[0]?.status === "FAILED" ? "FAILED" : "SUCCEEDED",
        steps: hasFailed ? "FAILED" : "SUCCEEDED",
        destination: hasFailed ? "FAILED" : hasAlert ? "ALERT" : "SUCCEEDED",
      });
      await loadAll();
      onToast(`Flow "${flowName}" finished: ${res.status}`);
    } catch (err) {
      setStageStatuses({ source: "FAILED", steps: "FAILED", destination: "FAILED" });
      onToast(err instanceof Error ? err.message : "Pipeline execution failed");
    } finally {
      setRunning(false);
    }
  };

  const addStepCard = (template: Omit<BuilderStepCard, "id">) => {
    setStepCards((prev) => [
      ...prev,
      { ...template, id: `card_${template.kind}_${Date.now()}` },
    ]);
  };

  const moveCard = (index: number, delta: -1 | 1) => {
    const nextIdx = index + delta;
    if (nextIdx < 0 || nextIdx >= stepCards.length) return;
    setStepCards((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(nextIdx, 0, moved);
      return copy;
    });
  };

  const handleCardDrop = (targetId: string) => {
    if (!dragCardId || dragCardId === targetId) return;
    setStepCards((prev) => {
      const from = prev.findIndex((c) => c.id === dragCardId);
      const to = prev.findIndex((c) => c.id === targetId);
      if (from < 0 || to < 0) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(from, 1);
      copy.splice(to, 0, moved);
      return copy;
    });
    setDragCardId(null);
    setDropCardId(null);
  };

  const statusBadgeClass = (st: string) =>
    st === "SUCCEEDED"
      ? "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/40 dark:bg-emerald-400/10 dark:text-emerald-300"
      : st === "ALERT"
      ? "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/40 dark:bg-amber-400/10 dark:text-amber-300"
      : st === "FAILED"
      ? "border-rose-300 bg-rose-50 text-rose-700 dark:border-rose-500/40 dark:bg-rose-500/10 dark:text-rose-300"
      : st === "RUNNING"
      ? "border-sky-300 bg-sky-50 text-sky-700 animate-pulse dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-300"
      : "border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400";

  return (
    <div className="space-y-6">
      {/* Top Toolbar: Saved Flows, Flow Name, Save / Run / Delete */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
        <div className="flex flex-wrap items-center gap-2.5">
          <GitBranch className="h-4 w-4 text-sky-600 dark:text-sky-400" />
          <select
            value={activeFlowId || ""}
            onChange={(e) => loadSavedFlow(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200"
          >
            <option value="">+ New Draft Flow ({savedFlows.length} saved)</option>
            {savedFlows.map((wf) => (
              <option key={wf.id} value={wf.id}>
                {wf.name} {wf.last_run_status ? `(${wf.last_run_status})` : ""}
              </option>
            ))}
          </select>
          <input
            value={flowName}
            onChange={(e) => setFlowName(e.target.value)}
            placeholder="Flow Name..."
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSaveFlow}
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-300 dark:hover:bg-sky-400/20"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? "Saving..." : activeFlowId ? "Save Changes" : "Save Flow"}
          </button>
          {activeFlowId && (
            <button
              onClick={handleDeleteFlow}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Flow
            </button>
          )}
          <MagneticButton onClick={handleRunFlow} disabled={running || !sourceTable}>
            <Play className="h-3.5 w-3.5" />
            {running ? "Running Flow..." : "Run Flow"}
          </MagneticButton>
        </div>
      </div>

      {/* Live 3-Stage Animated Pipeline Summary Diagram */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
        <div className="flex min-w-[680px] items-center justify-between gap-3">
          {/* Stage 1 Pill */}
          <div className={`w-56 shrink-0 rounded-xl border p-3.5 ${statusBadgeClass(stageStatuses.source)}`}>
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span>1. SOURCE</span>
              <span>{stageStatuses.source}</span>
            </div>
            <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {sourceTable || "Select a dataset..."}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">Layer: {sourceLayer}</div>
          </div>

          <div className="relative h-0.5 flex-1 bg-slate-200 dark:bg-slate-800">
            <motion.span
              animate={{ x: ["0%", "100%"], opacity: [0.2, 1, 0.2] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: "linear" }}
              className="absolute -top-1 h-2.5 w-2.5 rounded-full bg-sky-400 shadow-[0_0_10px_#38BDF8]"
            />
          </div>

          {/* Stage 2 Pill */}
          <div className={`w-60 shrink-0 rounded-xl border p-3.5 ${statusBadgeClass(stageStatuses.steps)}`}>
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span>2. STEPS</span>
              <span>{stageStatuses.steps}</span>
            </div>
            <div className="mt-1 text-xs font-semibold text-slate-900 dark:text-slate-100">
              {stepCards.length} Transformation Step(s)
            </div>
            <div className="mt-0.5 truncate text-[11px] text-slate-600 dark:text-slate-400">
              {stepCards.map((c) => c.title).join(" → ")}
            </div>
          </div>

          <div className="relative h-0.5 flex-1 bg-slate-200 dark:bg-slate-800">
            <motion.span
              animate={{ x: ["0%", "100%"], opacity: [0.2, 1, 0.2] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: "linear", delay: 0.4 }}
              className="absolute -top-1 h-2.5 w-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#10B981]"
            />
          </div>

          {/* Stage 3 Pill */}
          <div className={`w-56 shrink-0 rounded-xl border p-3.5 ${statusBadgeClass(stageStatuses.destination)}`}>
            <div className="flex items-center justify-between font-mono text-[10px]">
              <span>3. DESTINATION</span>
              <span>{stageStatuses.destination}</span>
            </div>
            <div className="mt-1 truncate font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
              {targetLayer}.{targetTableName || "output"}
            </div>
            <div className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
              {anomalyEnabled ? `Alert Gate >= ${anomalyThreshold}` : "No Alert Gate"}
            </div>
          </div>
        </div>
      </div>

      {/* Visual 3-Stage Pipeline Builder */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* STAGE 1: SOURCE */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none lg:col-span-3">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            <Database className="h-4 w-4" />
            Stage 1 &bull; Source
          </div>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Input Layer</label>
              <div className="flex flex-wrap gap-1.5">
                {layers.map((l) => (
                  <button
                    key={l.layer_name}
                    type="button"
                    onClick={() => {
                      setSourceLayer(l.layer_name);
                      const match = tables.find((t) => t.schema === l.layer_name);
                      if (match) setSourceTable(match.fqn);
                    }}
                    className={`rounded-md border px-2 py-1 font-mono text-[11px] uppercase ${
                      sourceLayer === l.layer_name
                        ? "border-amber-400/60 bg-amber-50 text-amber-700 dark:border-amber-400/40 dark:bg-amber-400/15 dark:text-amber-300"
                        : "border-slate-200 bg-slate-50 text-slate-600 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400"
                    }`}
                  >
                    {l.layer_name}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Input Dataset</label>
              <select
                value={sourceTablesInLayer.some((t) => t.fqn === sourceTable) ? sourceTable : ""}
                onChange={(e) => {
                  const val = e.target.value;
                  setSourceTable(val);
                  const base = (val.split(".")[1] || val).replace(/_raw$/, "");
                  setTargetTableName(`${base}_${targetLayer}`);
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
              >
                <option value="" disabled>
                  Select a dataset...
                </option>
                {sourceTablesInLayer.map((t) => (
                  <option key={t.fqn} value={t.fqn}>
                    {t.fqn} ({t.rows} rows)
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* STAGE 2: TRANSFORMATION & QUALITY STEPS */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-400">
              <Sparkles className="h-4 w-4" />
              Stage 2 &bull; Transformation &amp; Quality Steps
            </div>
            <span className="font-mono text-[11px] text-slate-500">
              Drag cards or use arrows to reorder
            </span>
          </div>

          <div className="space-y-2">
            {stepCards.map((card, idx) => {
              const isDrop = dropCardId === card.id && dragCardId !== card.id;
              return (
                <motion.div
                  layout
                  key={card.id}
                  draggable
                  onDragStart={() => setDragCardId(card.id)}
                  onDragOver={(e) => {
                    e.preventDefault();
                    if (dragCardId && dragCardId !== card.id) setDropCardId(card.id);
                  }}
                  onDragLeave={() => setDropCardId(null)}
                  onDrop={(e) => {
                    e.preventDefault();
                    handleCardDrop(card.id);
                  }}
                  onDragEnd={() => {
                    setDragCardId(null);
                    setDropCardId(null);
                  }}
                  className={`flex items-center justify-between gap-3 rounded-xl border bg-slate-50 p-3 transition-all dark:bg-[#06080F] ${
                    isDrop ? "border-sky-400 ring-2 ring-sky-400/50" : "border-slate-200 dark:border-white/[0.08]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-2.5">
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400 hover:text-sky-500 dark:text-slate-600 dark:hover:text-sky-400" />
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                          #{idx + 1}
                        </span>
                        <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{card.title}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">
                        {renderInlineCode(card.summary)}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveCard(idx, -1)}
                      disabled={idx === 0}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-30 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveCard(idx, 1)}
                      disabled={idx === stepCards.length - 1}
                      className="rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 disabled:opacity-30 dark:hover:bg-white/[0.06] dark:hover:text-slate-200"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setStepCards((prev) => prev.filter((c) => c.id !== card.id))}
                      className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </motion.div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5 border-t border-slate-200 pt-3 dark:border-white/[0.06]">
            {STEP_LIBRARY.map((tmpl) => (
              <button
                key={tmpl.kind}
                type="button"
                onClick={() => addStepCard(tmpl)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] text-slate-700 hover:border-sky-400/60 hover:text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-300 dark:hover:border-sky-400/40 dark:hover:text-white"
              >
                <Plus className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                {tmpl.title}
              </button>
            ))}
          </div>
        </div>

        {/* STAGE 3: DESTINATION */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none lg:col-span-3">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-400">
            <Layers className="h-4 w-4" />
            Stage 3 &bull; Destination
          </div>

          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Target Layer</label>
              <select
                value={targetLayer}
                onChange={(e) => {
                  const nextL = e.target.value;
                  setTargetLayer(nextL);
                  const base = (sourceTable.split(".")[1] || sourceTable).replace(/_raw$/, "");
                  setTargetTableName(`${base}_${nextL}`);
                }}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
              >
                {layers
                  .filter((l) => l.layer_name !== "bronze")
                  .map((l) => (
                    <option key={l.layer_name} value={l.layer_name}>
                      {l.layer_order}. {l.layer_name}
                    </option>
                  ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Output Table Name</label>
              <input
                value={targetTableName}
                onChange={(e) => setTargetTableName(e.target.value)}
                placeholder="sales_clean"
                className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
              />
            </div>

            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#06080F]">
              <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={anomalyEnabled}
                  onChange={(e) => setAnomalyEnabled(e.target.checked)}
                  className="accent-amber-500 dark:accent-amber-400"
                />
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500 dark:text-amber-400" />
                Enable Row Alert Gate
              </label>
              {anomalyEnabled && (
                <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-400">
                  <span>Alert if rows &gt;=</span>
                  <input
                    type="number"
                    min={1}
                    value={anomalyThreshold}
                    onChange={(e) => setAnomalyThreshold(Number(e.target.value))}
                    className="w-20 rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-100"
                  />
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Running Shimmer Execution Indicator */}
      {running && (
        <div className="vektor-card space-y-2.5 rounded-xl p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent-primary)]">
            <GitBranch className="h-3.5 w-3.5 animate-pulse" />
            Executing Medallion DAG pipeline &amp; persisting run telemetry...
          </div>
          <WorkspaceSkeleton rows={2} compact />
        </div>
      )}

      {/* Latest Execution Step Badges & Logs */}
      {lastRun && (
        <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs">
            <span className="flex items-center gap-2 text-slate-800 dark:text-slate-200">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              Latest Run: {lastRun.run_id} ({lastRun.status})
            </span>
            <span className="text-slate-500 dark:text-slate-400">{lastRun.duration_sec}s</span>
          </div>

          <div className="grid gap-2 md:grid-cols-3">
            {lastRun.steps.map((st, i) => (
              <div
                key={i}
                className={`rounded-lg border p-3 text-xs ${statusBadgeClass(st.status)}`}
              >
                <div className="flex items-center justify-between font-mono text-[10px] font-semibold">
                  <span>{st.name}</span>
                  <span>{st.status}</span>
                </div>
                <p className="mt-1 text-[11px] text-slate-700 dark:text-slate-300">{st.message}</p>
              </div>
            ))}
          </div>

          <pre className="overflow-x-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 dark:border-transparent dark:bg-[#06080F] dark:text-slate-300">
            {lastRun.logs}
          </pre>
        </div>
      )}

      {/* Persistent Run History & Saved Flows */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
          <h3 className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            Saved Workflows ({savedFlows.length})
          </h3>
          {savedFlows.length === 0 ? (
            <p className="text-xs text-slate-500">Click &ldquo;Save Flow&rdquo; above to persist reusable pipelines.</p>
          ) : (
            <div className="space-y-2">
              {savedFlows.map((wf) => (
                <div
                  key={wf.id}
                  className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs dark:border-white/[0.06] dark:bg-[#06080F]"
                >
                  <button
                    onClick={() => loadSavedFlow(wf.id)}
                    className="flex items-center gap-2 text-left font-medium text-slate-800 hover:text-sky-600 dark:text-slate-200 dark:hover:text-sky-300"
                  >
                    <ArrowRight className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                    <span>{wf.name}</span>
                  </button>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    {wf.last_run_status || "SAVED"}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            Pipeline Run History
          </h3>
          {history.length === 0 ? (
            <p className="text-xs text-slate-500">No workflow runs recorded yet.</p>
          ) : (
            <table className="w-full text-left font-mono text-xs">
              <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Run ID</th>
                  <th className="py-2 pr-3">Pipeline</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-300">
                {history.slice(0, 12).map((h, i) => (
                  <tr key={i}>
                    <td className="py-1.5 pr-3 text-sky-600 dark:text-sky-400">{String(h.run_id)}</td>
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
    </div>
  );
}
