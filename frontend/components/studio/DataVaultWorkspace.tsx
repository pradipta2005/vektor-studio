"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  Check,
  Database,
  Layers,
  Plus,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  UploadCloud,
  Wand2,
  X,
} from "lucide-react";
import {
  createLayer,
  deleteDatasetCascade,
  fetchDatasets,
  previewDownstream,
  recommendTransformations,
  seedDemoDatasets,
  transformDataset,
  uploadDataset,
  type DatasetsResponse,
  type DownstreamPreviewResponse,
  type LayerMeta,
  type RecommendTransformationsResponse,
} from "@/lib/api";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { WorkspaceSkeleton } from "@/components/ui/WorkspaceSkeleton";

interface EditableStep {
  id: string;
  name: string;
  description: string;
  recommended: boolean;
  enabled: boolean;
  params: Record<string, unknown>;
}

const LAYER_STYLES: Record<string, { border: string; text: string; pill: string }> = {
  bronze: {
    border: "border-t-amber-500",
    text: "text-amber-600 dark:text-amber-400",
    pill: "border-amber-300 bg-amber-50 text-amber-700 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300",
  },
  silver: {
    border: "border-t-sky-500 dark:border-t-sky-400",
    text: "text-sky-600 dark:text-sky-400",
    pill: "border-sky-300 bg-sky-50 text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300",
  },
  gold: {
    border: "border-t-emerald-500 dark:border-t-emerald-400",
    text: "text-emerald-600 dark:text-emerald-400",
    pill: "border-emerald-300 bg-emerald-50 text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300",
  },
};

function getLayerStyle(layerName: string) {
  return (
    LAYER_STYLES[layerName.toLowerCase()] || {
      border: "border-t-violet-500 dark:border-t-violet-400",
      text: "text-violet-600 dark:text-violet-400",
      pill: "border-violet-300 bg-violet-50 text-violet-700 dark:border-violet-400/30 dark:bg-violet-400/10 dark:text-violet-300",
    }
  );
}

export function DataVaultWorkspace({
  onToast,
  initialTableFqn,
}: {
  onToast: (msg: string) => void;
  initialTableFqn?: string | null;
}) {
  const [data, setData] = useState<DatasetsResponse | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | undefined>(initialTableFqn || undefined);
  const [activeTab, setActiveTab] = useState<"profiling" | "preview" | "lineage">("profiling");
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  // Add Layer Modal
  const [layerModalOpen, setLayerModalOpen] = useState(false);
  const [newLayerName, setNewLayerName] = useState("");
  const [newLayerOrder, setNewLayerOrder] = useState(4);
  const [newLayerDesc, setNewLayerDesc] = useState("");

  // Transformation Studio Drawer
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [transformLoading, setTransformLoading] = useState(false);
  const [transformSource, setTransformSource] = useState<string>("");
  const [transformProfile, setTransformProfile] = useState<RecommendTransformationsResponse | null>(null);
  const [steps, setSteps] = useState<EditableStep[]>([]);
  const [targetLayer, setTargetLayer] = useState<string>("silver");
  const [targetTableName, setTargetTableName] = useState<string>("");

  // Cascading Delete Confirmation Dialog
  const [deletePreview, setDeletePreview] = useState<DownstreamPreviewResponse | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const layers: LayerMeta[] = useMemo(
    () =>
      data?.layers?.length
        ? data.layers
        : [
            { layer_name: "bronze", layer_order: 1, description: "Raw ingested layer", is_default: true },
            { layer_name: "silver", layer_order: 2, description: "Cleaned layer", is_default: true },
            { layer_name: "gold", layer_order: 3, description: "Analytical mart", is_default: true },
          ],
    [data?.layers]
  );

  const refresh = useCallback(
    async (tbl?: string) => {
      try {
        const res = await fetchDatasets(tbl);
        setData(res);
        if (!tbl) {
          const orderedNames = (res.layers || []).map((l) => l.layer_name);
          const allTables = orderedNames.flatMap((name) => res.catalog[name] || []);
          const fallbackAll =
            allTables.length > 0
              ? allTables
              : [...(res.catalog.silver || []), ...(res.catalog.gold || []), ...(res.catalog.bronze || [])];

          if (fallbackAll.length > 0) {
            const first = fallbackAll[0].fqn;
            setSelectedTable(first);
            const detailed = await fetchDatasets(first);
            setData(detailed);
          } else {
            setSelectedTable(undefined);
          }
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load Data Vault");
      }
    },
    [onToast]
  );

  useEffect(() => {
    refresh(initialTableFqn || undefined);
    if (initialTableFqn) {
      setSelectedTable(initialTableFqn);
    }
  }, [refresh, initialTableFqn]);

  const handleSelectTable = async (fqn: string) => {
    setSelectedTable(fqn);
    setBusy("inspect");
    try {
      const res = await fetchDatasets(fqn);
      setData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Inspection failed");
    } finally {
      setBusy(null);
    }
  };

  const openTransformStudio = useCallback(
    async (sourceFqn: string, defaultTargetLayer?: string) => {
      setTransformSource(sourceFqn);
      setDrawerOpen(true);
      setTransformLoading(true);
      setTransformProfile(null);

      const srcSchema = sourceFqn.split(".")[0]?.toLowerCase() || "bronze";
      const srcTable = sourceFqn.split(".")[1] || sourceFqn;

      const currentIdx = layers.findIndex((l) => l.layer_name === srcSchema);
      const nextLayer =
        defaultTargetLayer ||
        (currentIdx >= 0 && currentIdx + 1 < layers.length
          ? layers[currentIdx + 1].layer_name
          : "gold");

      setTargetLayer(nextLayer);
      setTargetTableName(`${srcTable.replace(/_raw$/, "")}_${nextLayer}`);

      try {
        const rec = await recommendTransformations(sourceFqn);
        setTransformProfile(rec);
        setSteps(
          rec.recommendations.map((r) => ({
            id: r.id,
            name: r.name,
            description: r.description,
            recommended: r.recommended,
            enabled: r.recommended,
            params: { ...r.params },
          }))
        );
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load transformation recommendations");
        setDrawerOpen(false);
      } finally {
        setTransformLoading(false);
      }
    },
    [layers, onToast]
  );

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy("upload");
    let lastUploadedFqn: string | null = null;
    try {
      for (const file of Array.from(files)) {
        const res = await uploadDataset(file);
        lastUploadedFqn = res.fqn;
        onToast(`Ingested ${res.fqn} (${res.rows} rows)`);
      }
      await refresh(lastUploadedFqn || selectedTable);
      if (lastUploadedFqn) {
        setSelectedTable(lastUploadedFqn);
        openTransformStudio(lastUploadedFqn, "silver");
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setBusy(null);
    }
  };

  const handleDemoSeed = async () => {
    setBusy("demo");
    try {
      await seedDemoDatasets();
      onToast("Loaded Enterprise Demo Dataset across Bronze → Silver → Gold");
      await refresh();
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Demo seeding failed");
    } finally {
      setBusy(null);
    }
  };

  const handleCreateLayer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLayerName.trim()) return;
    setBusy("create-layer");
    try {
      const res = await createLayer({
        layer_name: newLayerName.trim(),
        layer_order: newLayerOrder,
        description: newLayerDesc.trim(),
      });
      onToast(`Created custom layer "${res.layer.layer_name}" (Order ${res.layer.layer_order})`);
      setLayerModalOpen(false);
      setNewLayerName("");
      setNewLayerDesc("");
      setNewLayerOrder((prev) => prev + 1);
      await refresh(selectedTable);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to create layer");
    } finally {
      setBusy(null);
    }
  };

  const updateStepParam = (stepId: string, key: string, value: unknown) => {
    setSteps((prev) =>
      prev.map((s) =>
        s.id === stepId ? { ...s, params: { ...s.params, [key]: value } } : s
      )
    );
  };

  const handleApplyTransform = async (useRecommendedOnly = false) => {
    if (!transformSource) return;
    setBusy("transform");
    try {
      const chosen = useRecommendedOnly
        ? steps.filter((s) => s.recommended)
        : steps.filter((s) => s.enabled);

      const res = await transformDataset(transformSource, {
        target_layer: targetLayer,
        target_table_name: targetTableName.trim() || undefined,
        selected_transformations: chosen.map((s) => ({
          id: s.id,
          enabled: true,
          params: s.params,
        })),
      });
      onToast(
        `Materialized ${res.target} (${res.rows} rows, ${res.quality_before}% → ${res.quality_after}% quality)`
      );
      setDrawerOpen(false);
      setSelectedTable(res.target);
      await refresh(res.target);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Transformation failed");
    } finally {
      setBusy(null);
    }
  };

  const requestDeleteConfirm = async (fqn: string) => {
    setDeleteLoading(true);
    try {
      const preview = await previewDownstream(fqn);
      setDeletePreview(preview);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to inspect downstream lineage");
    } finally {
      setDeleteLoading(false);
    }
  };

  const confirmCascadeDelete = async () => {
    if (!deletePreview) return;
    setBusy("delete");
    try {
      const res = await deleteDatasetCascade(deletePreview.target);
      onToast(`Removed ${res.deleted_tables.length} table(s): ${res.deleted_tables.join(", ")}`);
      const wipedSet = new Set(res.deleted_tables.map((t) => t.toLowerCase()));
      setDeletePreview(null);
      if (selectedTable && wipedSet.has(selectedTable.toLowerCase())) {
        await refresh();
      } else {
        await refresh(selectedTable);
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Cascading delete failed");
    } finally {
      setBusy(null);
    }
  };

  const recommendedSteps = steps.filter((s) => s.recommended);
  const optionalSteps = steps.filter((s) => !s.recommended);

  return (
    <div className="space-y-6">
      {/* Top Action & Upload Bar */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            handleUploadFiles(e.dataTransfer.files);
          }}
          className={`flex flex-col justify-between rounded-xl border border-dashed p-5 transition-colors lg:col-span-2 ${
            dragOver
              ? "border-sky-400 bg-sky-50 dark:bg-sky-400/10"
              : "border-slate-300 bg-white shadow-sm hover:border-sky-400/60 dark:border-white/15 dark:bg-[#0D121F] dark:shadow-none dark:hover:border-sky-400/40"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg border border-sky-300 bg-sky-50 p-2.5 text-sky-600 dark:border-sky-400/25 dark:bg-sky-400/10 dark:text-sky-400">
                <UploadCloud className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Ingest Raw Files to Bronze &amp; Auto-Clean
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Drag &amp; drop CSV, JSON, Parquet, or Excel — Transformation Studio opens automatically.
                </p>
              </div>
            </div>
            <label className="cursor-pointer rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 transition-colors hover:border-sky-400/60 hover:bg-slate-100 dark:border-white/15 dark:bg-[#06080F] dark:text-slate-200 dark:hover:border-sky-400/50">
              {busy === "upload" ? "Ingesting..." : "Browse Files"}
              <input
                type="file"
                multiple
                accept=".csv,.json,.parquet,.pq,.xlsx,.xls"
                className="hidden"
                onChange={(e) => handleUploadFiles(e.target.files)}
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-400">
              <Sparkles className="h-4 w-4" />
              One-Click Sandbox Data
            </div>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Seed multi-table E-Commerce Orders, Customers &amp; Inventory across Medallion stages.
            </p>
          </div>
          <MagneticButton
            onClick={handleDemoSeed}
            disabled={busy === "demo"}
            className="mt-3 w-full"
          >
            {busy === "demo" ? "Seeding Lakehouse..." : "⚡ Load Sample Enterprise Dataset"}
          </MagneticButton>
        </div>
      </div>

      {/* Horizontal Medallion & Custom Layers Pipeline Bar */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            <Layers className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            Medallion Architecture Pipeline ({layers.length} Layers)
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => refresh(selectedTable)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-700 hover:border-slate-300 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-300 dark:hover:border-white/25"
            >
              <RefreshCw className="h-3 w-3" />
              Refresh
            </button>
            <button
              onClick={() => {
                const maxOrder = layers.reduce((m, l) => Math.max(m, l.layer_order), 3);
                setNewLayerOrder(maxOrder + 1);
                setLayerModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-300 dark:hover:bg-sky-400/20"
            >
              <Plus className="h-3.5 w-3.5" /> Add Layer
            </button>
          </div>
        </div>

        <div className="flex items-stretch gap-2 overflow-x-auto pb-1">
          {layers.map((layer, idx) => {
            const tables = data?.catalog[layer.layer_name] || [];
            const totalRows = tables.reduce((acc, t) => acc + t.rows, 0);
            const style = getLayerStyle(layer.layer_name);
            const nextLayer = layers[idx + 1]?.layer_name;

            return (
              <React.Fragment key={layer.layer_name}>
                <div
                  className={`min-w-[215px] flex-1 rounded-xl border border-slate-200 border-t-2 ${style.border} bg-slate-50 p-3.5 dark:border-white/[0.08] dark:bg-[#06080F]`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`font-mono text-[11px] font-semibold uppercase ${style.text}`}>
                      {layer.layer_order}. {layer.layer_name}
                    </span>
                    <span className="font-mono text-[11px] text-slate-500">
                      {tables.length} tbls
                    </span>
                  </div>
                  <div className="mt-1.5 font-mono text-2xl font-bold text-slate-900 dark:text-slate-50">
                    <AnimatedCounter value={totalRows} />{" "}
                    <span className="text-[11px] font-normal text-slate-500">rows</span>
                  </div>
                  {layer.description && (
                    <p className="mt-1 truncate text-[11px] text-slate-500">{layer.description}</p>
                  )}
                  {tables.length > 0 && nextLayer && (
                    <button
                      onClick={() => openTransformStudio(tables[0].fqn, nextLayer)}
                      className={`mt-3 inline-flex w-full items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors hover:brightness-95 dark:hover:brightness-110 ${style.pill}`}
                    >
                      <Wand2 className="h-3 w-3" />
                      Transform → {nextLayer}
                    </button>
                  )}
                </div>

                {idx < layers.length - 1 && (
                  <div className="flex shrink-0 items-center text-slate-400 dark:text-slate-600">
                    <ArrowRight className="h-4 w-4" />
                  </div>
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {/* Schema Tree + Profiling Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none lg:col-span-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
            <Database className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
            Data Vault Schema Tree
          </div>

          <div className="max-h-[460px] space-y-4 overflow-y-auto pr-1">
            {layers.map((layer) => {
              const items = data?.catalog[layer.layer_name] || [];
              const style = getLayerStyle(layer.layer_name);
              return (
                <div key={layer.layer_name}>
                  <div className={`mb-1.5 flex items-center justify-between font-mono text-[11px] font-semibold uppercase ${style.text}`}>
                    <span>
                      {layer.layer_name} ({items.length})
                    </span>
                    <span className="text-[10px] text-slate-500 dark:text-slate-600">Order {layer.layer_order}</span>
                  </div>
                  {items.length === 0 ? (
                    <p className="px-2 text-xs text-slate-500 dark:text-slate-600">No tables yet</p>
                  ) : (
                    <div className="space-y-1">
                      {items.map((tbl) => {
                        const active = selectedTable === tbl.fqn;
                        return (
                          <div
                            key={tbl.fqn}
                            className={`group flex items-center justify-between rounded-lg px-2 py-1.5 transition-colors ${
                              active
                                ? "border border-sky-400/50 bg-sky-50 text-sky-700 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-200"
                                : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                            }`}
                          >
                            <button
                              onClick={() => handleSelectTable(tbl.fqn)}
                              className="flex min-w-0 flex-1 items-center justify-between text-left font-mono text-xs"
                            >
                              <span className="truncate">{tbl.table}</span>
                              <span className="ml-2 shrink-0 text-[11px] text-slate-500">
                                {tbl.rows}
                              </span>
                            </button>
                            <div className="ml-2 flex shrink-0 items-center gap-1">
                              <button
                                onClick={() => openTransformStudio(tbl.fqn)}
                                title={`Transform ${tbl.fqn}`}
                                className="rounded p-1 text-slate-400 hover:bg-sky-400/15 hover:text-sky-600 dark:text-slate-500 dark:hover:text-sky-300"
                              >
                                <Wand2 className="h-3 w-3" />
                              </button>
                              <button
                                onClick={() => requestDeleteConfirm(tbl.fqn)}
                                disabled={deleteLoading}
                                title={`Delete ${tbl.fqn} & downstream tables`}
                                className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400"
                              >
                                <Trash2 className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none lg:col-span-8">
          {!data || busy === "inspect" ? (
            <WorkspaceSkeleton rows={4} />
          ) : data?.selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 pb-3 dark:border-white/[0.08]">
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100">
                    {data.selected.fqn}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                    {data.selected.profiling.length} columns inspected
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => openTransformStudio(data.selected!.fqn)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300 dark:hover:bg-sky-400/20"
                  >
                    <Wand2 className="h-3.5 w-3.5" />
                    Transform
                  </button>
                  <button
                    onClick={() => requestDeleteConfirm(data.selected!.fqn)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>

                  <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-white/[0.08] dark:bg-[#06080F]">
                    {(
                      [
                        { id: "profiling", label: "Profiling" },
                        { id: "preview", label: "Sample Preview" },
                        { id: "lineage", label: "Column Lineage" },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setActiveTab(t.id)}
                        className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                          activeTab === t.id
                            ? "bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300"
                            : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="mt-4 max-h-[380px] overflow-auto">
                {activeTab === "profiling" && (
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Column</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Null %</th>
                        <th className="py-2 pr-3">Distinct</th>
                        <th className="py-2 pr-3">Min</th>
                        <th className="py-2">Max</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-200">
                      {data.selected.profiling.map((col) => (
                        <tr key={col.Column}>
                          <td className="py-2 pr-3 font-semibold text-sky-600 dark:text-sky-300">{col.Column}</td>
                          <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{col.Type}</td>
                          <td className="py-2 pr-3">{col["Null %"]}%</td>
                          <td className="py-2 pr-3">{col.Distinct}</td>
                          <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{col.Min}</td>
                          <td className="py-2 text-slate-500 dark:text-slate-400">{col.Max}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === "preview" && data.selected.preview.length > 0 && (
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                      <tr>
                        {Object.keys(data.selected.preview[0]).map((k) => (
                          <th key={k} className="whitespace-nowrap py-2 pr-4">
                            {k}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-300">
                      {data.selected.preview.slice(0, 25).map((row, i) => (
                        <tr key={i}>
                          {Object.values(row).map((val, j) => (
                            <td key={j} className="whitespace-nowrap py-1.5 pr-4">
                              {val === null || val === undefined ? "null" : String(val)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === "lineage" && (
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Target Column</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2">Transformation Rule</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-300">
                      {data.selected.column_lineage.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-3 text-sky-600 dark:text-sky-300">{row["Target Column"]}</td>
                          <td className="py-2 pr-3 text-slate-500 dark:text-slate-400">{row.Source}</td>
                          <td className="py-2 text-emerald-600 dark:text-emerald-400">{row["Transformation Rule"]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-slate-500">
              <Layers className="mb-2 h-6 w-6 text-slate-400 dark:text-slate-600" />
              Select a table from the schema tree or click &ldquo;Load Sample Enterprise Dataset&rdquo;.
            </div>
          )}
        </div>
      </div>

      {/* Add Custom Layer Modal */}
      <AnimatePresence>
        {layerModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm dark:bg-black/70"
          >
            <motion.form
              onSubmit={handleCreateLayer}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#0D121F]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Layers className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Create Custom Medallion Layer
                </div>
                <button
                  type="button"
                  onClick={() => setLayerModalOpen(false)}
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Layer Name (e.g. curated, ml_ready, finance_mart)
                  </label>
                  <input
                    required
                    value={newLayerName}
                    onChange={(e) => setNewLayerName(e.target.value)}
                    placeholder="curated"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Pipeline Position Order
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={newLayerOrder}
                    onChange={(e) => setNewLayerOrder(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Description
                  </label>
                  <input
                    value={newLayerDesc}
                    onChange={(e) => setNewLayerDesc(e.target.value)}
                    placeholder="Feature-engineered datasets ready for ML & BI"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setLayerModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                >
                  Cancel
                </button>
                <MagneticButton type="submit" disabled={busy === "create-layer"}>
                  {busy === "create-layer" ? "Creating..." : "Create Layer"}
                </MagneticButton>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Transformation Studio Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex justify-end bg-black/55 backdrop-blur-sm dark:bg-black/70"
          >
            <motion.div
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", stiffness: 320, damping: 34 }}
              className="flex h-full w-full max-w-2xl flex-col border-l border-slate-200 bg-white shadow-2xl dark:border-white/10 dark:bg-[#0D121F]"
            >
              {/* Drawer Header */}
              <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-white/[0.08]">
                <div>
                  <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                    <Sliders className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                    Transformation Studio
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-500 dark:text-slate-400">
                    Source: <span className="text-sky-600 dark:text-sky-300">{transformSource}</span>
                    {transformProfile && (
                      <>
                        {" "}
                        &bull; {transformProfile.row_count.toLocaleString()} rows &bull;{" "}
                        {transformProfile.profile.duplicate_rows} dups &bull;{" "}
                        {transformProfile.profile.missing_cells} nulls
                      </>
                    )}
                  </div>
                </div>
                <button
                  onClick={() => setDrawerOpen(false)}
                  className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Drawer Body */}
              <div className="flex-1 space-y-5 overflow-y-auto p-6">
                {/* Destination Target Configuration */}
                <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 dark:border-white/[0.08] dark:bg-[#06080F] sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Target Layer
                    </label>
                    <select
                      value={targetLayer}
                      onChange={(e) => {
                        const nextL = e.target.value;
                        setTargetLayer(nextL);
                        const base = (transformSource.split(".")[1] || transformSource).replace(/_raw$/, "");
                        setTargetTableName(`${base}_${nextL}`);
                      }}
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-100"
                    >
                      {layers.map((l) => (
                        <option key={l.layer_name} value={l.layer_name}>
                          {l.layer_order}. {l.layer_name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-medium text-slate-600 dark:text-slate-400">
                      Output Table Name
                    </label>
                    <input
                      value={targetTableName}
                      onChange={(e) => setTargetTableName(e.target.value)}
                      placeholder="sales_clean"
                      className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-100"
                    />
                  </div>
                </div>

                {transformLoading ? (
                  <div className="flex items-center justify-center py-12 text-xs text-sky-600 dark:text-sky-300">
                    <span className="mr-2 h-2.5 w-2.5 animate-ping rounded-full bg-sky-500 dark:bg-sky-400" />
                    Profiling schema &amp; generating smart recommendations...
                  </div>
                ) : (
                  <>
                    {/* Auto-Recommended Section */}
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-sky-600 dark:text-sky-300">
                        <Sparkles className="h-3.5 w-3.5" />
                        Auto-Recommended Cleanups ({recommendedSteps.length})
                      </div>
                      {recommendedSteps.length === 0 && (
                        <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-white/[0.06] dark:bg-[#06080F] dark:text-slate-400">
                          Dataset already looks clean! Choose any optional transformations below.
                        </p>
                      )}
                      {recommendedSteps.map((step) => (
                        <TransformStepCard
                          key={step.id}
                          step={step}
                          columns={transformProfile?.profile.analytical_columns || []}
                          numericCols={transformProfile?.profile.numeric_columns || []}
                          categoricalCols={transformProfile?.profile.categorical_columns || []}
                          onToggle={() =>
                            setSteps((prev) =>
                              prev.map((s) =>
                                s.id === step.id ? { ...s, enabled: !s.enabled } : s
                              )
                            )
                          }
                          onParamChange={(k, v) => updateStepParam(step.id, k, v)}
                        />
                      ))}
                    </div>

                    {/* Optional Transformations */}
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                        Optional Transformations &amp; Shaping ({optionalSteps.length})
                      </div>
                      {optionalSteps.map((step) => (
                        <TransformStepCard
                          key={step.id}
                          step={step}
                          columns={transformProfile?.profile.analytical_columns || []}
                          numericCols={transformProfile?.profile.numeric_columns || []}
                          categoricalCols={transformProfile?.profile.categorical_columns || []}
                          onToggle={() =>
                            setSteps((prev) =>
                              prev.map((s) =>
                                s.id === step.id ? { ...s, enabled: !s.enabled } : s
                              )
                            )
                          }
                          onParamChange={(k, v) => updateStepParam(step.id, k, v)}
                        />
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Drawer Footer */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 px-6 py-4 dark:border-white/[0.08]">
                <button
                  onClick={() => handleApplyTransform(true)}
                  disabled={busy === "transform" || transformLoading}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-medium text-slate-700 hover:border-sky-400/60 dark:border-white/15 dark:bg-[#06080F] dark:text-slate-200 dark:hover:border-sky-400/40"
                >
                  Accept Recommended Defaults
                </button>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setDrawerOpen(false)}
                    className="rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/[0.04]"
                  >
                    Cancel
                  </button>
                  <MagneticButton
                    onClick={() => handleApplyTransform(false)}
                    disabled={busy === "transform" || transformLoading}
                  >
                    <Check className="h-3.5 w-3.5" />
                    {busy === "transform" ? "Materializing..." : `Apply to ${targetLayer}`}
                  </MagneticButton>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cascading Delete Confirmation Modal */}
      <AnimatePresence>
        {deletePreview && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm dark:bg-black/75"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-lg rounded-2xl border border-rose-300 bg-white p-6 shadow-2xl dark:border-rose-500/30 dark:bg-[#0D121F]"
            >
              <div className="flex items-center gap-2.5 text-sm font-semibold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400" />
                Confirm Cascading Lineage Deletion
              </div>
              <p className="mt-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                Deleting <code className="font-mono text-rose-600 dark:text-rose-300">{deletePreview.target}</code> will
                permanently drop it across DuckDB and Supabase.
                {deletePreview.downstream.length > 0
                  ? " All downstream derived tables below will also be wiped:"
                  : " No downstream derived tables depend on it — upstream sources stay untouched."}
              </p>

              <div className="mt-4 max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#06080F]">
                {deletePreview.details.map((item, idx) => (
                  <div
                    key={item.fqn}
                    className="flex items-center justify-between rounded-lg px-2.5 py-1.5 font-mono text-xs"
                  >
                    <span className="flex items-center gap-2">
                      <span
                        className={`rounded px-1.5 py-0.5 text-[10px] uppercase ${
                          idx === 0
                            ? "bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300"
                            : "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300"
                        }`}
                      >
                        {idx === 0 ? "Target" : "Downstream"}
                      </span>
                      <span className="text-slate-900 dark:text-slate-100">{item.fqn}</span>
                    </span>
                    <span className="text-[11px] text-slate-500">{item.rows} rows</span>
                  </div>
                ))}
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  onClick={() => setDeletePreview(null)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmCascadeDelete}
                  disabled={busy === "delete"}
                  className="preserve-white inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-rose-500 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  {busy === "delete"
                    ? "Deleting..."
                    : `Delete ${deletePreview.all_to_delete.length} Table(s)`}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function TransformStepCard({
  step,
  columns,
  numericCols,
  categoricalCols,
  onToggle,
  onParamChange,
}: {
  step: EditableStep;
  columns: string[];
  numericCols: string[];
  categoricalCols: string[];
  onToggle: () => void;
  onParamChange: (key: string, value: unknown) => void;
}) {
  return (
    <div
      className={`rounded-xl border p-3.5 transition-colors ${
        step.enabled
          ? "border-sky-300 bg-sky-50/40 dark:border-sky-400/35 dark:bg-[#06080F]"
          : "border-slate-200 bg-slate-50/70 opacity-85 dark:border-white/[0.06] dark:bg-[#06080F]/60 dark:opacity-80"
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <label className="flex flex-1 cursor-pointer items-start gap-2.5">
          <input
            type="checkbox"
            checked={step.enabled}
            onChange={onToggle}
            className="mt-0.5 h-4 w-4 rounded accent-sky-500 dark:accent-sky-400"
          />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">{step.name}</span>
              {step.recommended && (
                <span className="rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono text-[10px] text-sky-700 dark:border-sky-400/35 dark:bg-sky-400/15 dark:text-sky-300">
                  Recommended
                </span>
              )}
            </div>
            <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-400">{step.description}</p>
          </div>
        </label>
      </div>

      {/* Inline Configurable Controls when Enabled */}
      {step.enabled && (
        <div className="mt-3 border-t border-slate-200 pt-2.5 text-xs dark:border-white/[0.06]">
          {step.id === "impute_missing" && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-slate-600 dark:text-slate-400">Strategy:</span>
              <select
                value={String(step.params.strategy || "median_mode")}
                onChange={(e) => onParamChange("strategy", e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                <option value="median_mode">Median (Numeric) / Mode (Text)</option>
                <option value="mean">Mean (Numeric) / Mode (Text)</option>
                <option value="zero">Zero-Fill Numeric</option>
                <option value="drop">Drop Rows with Nulls</option>
              </select>
            </div>
          )}

          {step.id === "standardize_text" && (
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={String(step.params.case || "title")}
                onChange={(e) => onParamChange("case", e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                <option value="title">Title Case</option>
                <option value="lower">lowercase</option>
                <option value="upper">UPPERCASE</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                <input
                  type="checkbox"
                  checked={Boolean(step.params.trim ?? true)}
                  onChange={(e) => onParamChange("trim", e.target.checked)}
                  className="accent-sky-500 dark:accent-sky-400"
                />
                Trim whitespace
              </label>
            </div>
          )}

          {step.id === "flag_or_remove_outliers" && (
            <div className="flex flex-wrap items-center gap-3">
              <select
                value={String(step.params.mode || "flag")}
                onChange={(e) => onParamChange("mode", e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                <option value="flag">Flag in _is_outlier column</option>
                <option value="remove">Remove outlier rows</option>
              </select>
              <label className="flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-400">
                IQR Multiplier:
                <select
                  value={String(step.params.iqr_multiplier ?? 1.5)}
                  onChange={(e) => onParamChange("iqr_multiplier", Number(e.target.value))}
                  className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
                >
                  <option value="1.5">1.5x (Standard)</option>
                  <option value="2.0">2.0x (Moderate)</option>
                  <option value="3.0">3.0x (Extreme Only)</option>
                </select>
              </label>
            </div>
          )}

          {step.id === "normalize_numeric" && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-600 dark:text-slate-400">Method:</span>
              <select
                value={String(step.params.method || "zscore")}
                onChange={(e) => onParamChange("method", e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                <option value="zscore">Z-Score Standardization</option>
                <option value="minmax">Min-Max [0, 1] Scaling</option>
              </select>
            </div>
          )}

          {step.id === "filter_condition" && (
            <div className="grid grid-cols-3 gap-2">
              <select
                value={String(step.params.column || columns[0] || "")}
                onChange={(e) => onParamChange("column", e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                {columns.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={String(step.params.operator || ">")}
                onChange={(e) => onParamChange("operator", e.target.value)}
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                <option value=">">&gt;</option>
                <option value=">=">&gt;=</option>
                <option value="<">&lt;</option>
                <option value="<=">&lt;=</option>
                <option value="==">==</option>
                <option value="!=">!=</option>
                <option value="contains">contains</option>
                <option value="not_null">not null</option>
              </select>
              <input
                value={String(step.params.value ?? "")}
                onChange={(e) => onParamChange("value", e.target.value)}
                placeholder="Value"
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              />
            </div>
          )}

          {step.id === "select_columns" && (
            <div className="flex flex-wrap gap-1.5">
              {columns.map((col) => {
                const selectedCols = (step.params.columns as string[]) || columns;
                const active = selectedCols.includes(col);
                return (
                  <button
                    key={col}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? selectedCols.filter((c) => c !== col)
                        : [...selectedCols, col];
                      onParamChange("columns", next);
                    }}
                    className={`rounded px-2 py-0.5 font-mono text-[11px] ${
                      active
                        ? "border border-sky-400/60 bg-sky-50 text-sky-700 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-300"
                        : "border border-slate-200 bg-white text-slate-500 dark:border-white/10 dark:bg-[#0D121F]"
                    }`}
                  >
                    {col}
                  </button>
                );
              })}
            </div>
          )}

          {step.id === "group_aggregate" && (
            <div className="grid grid-cols-3 gap-2">
              <select
                value={((step.params.group_by as string[]) || [])[0] || categoricalCols[0] || columns[0] || ""}
                onChange={(e) => onParamChange("group_by", [e.target.value])}
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                {(categoricalCols.length ? categoricalCols : columns).map((c) => (
                  <option key={c} value={c}>
                    Group: {c}
                  </option>
                ))}
              </select>
              <select
                value={
                  ((step.params.aggregations as { column: string; agg: string }[]) || [])[0]?.column ||
                  numericCols[0] ||
                  columns[0] ||
                  ""
                }
                onChange={(e) => {
                  const curAgg =
                    ((step.params.aggregations as { column: string; agg: string }[]) || [])[0]?.agg || "sum";
                  onParamChange("aggregations", [{ column: e.target.value, agg: curAgg }]);
                }}
                className="rounded border border-slate-200 bg-white px-2 py-1 font-mono text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                {(numericCols.length ? numericCols : columns).map((c) => (
                  <option key={c} value={c}>
                    Measure: {c}
                  </option>
                ))}
              </select>
              <select
                value={((step.params.aggregations as { column: string; agg: string }[]) || [])[0]?.agg || "sum"}
                onChange={(e) => {
                  const curCol =
                    ((step.params.aggregations as { column: string; agg: string }[]) || [])[0]?.column ||
                    numericCols[0] ||
                    columns[0] ||
                    "";
                  onParamChange("aggregations", [{ column: curCol, agg: e.target.value }]);
                }}
                className="rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
              >
                <option value="sum">SUM</option>
                <option value="mean">AVG</option>
                <option value="count">COUNT</option>
                <option value="min">MIN</option>
                <option value="max">MAX</option>
              </select>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
