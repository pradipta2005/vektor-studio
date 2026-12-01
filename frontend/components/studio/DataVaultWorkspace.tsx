"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ArrowRight, Database, Layers, RefreshCw, Sparkles, UploadCloud } from "lucide-react";
import {
  fetchDatasets,
  promoteDataset,
  seedDemoDatasets,
  uploadDataset,
  type DatasetsResponse,
} from "@/lib/api";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { MagneticButton } from "@/components/ui/MagneticButton";

export function DataVaultWorkspace({
  onToast,
}: {
  onToast: (msg: string) => void;
}) {
  const [data, setData] = useState<DatasetsResponse | null>(null);
  const [selectedTable, setSelectedTable] = useState<string | undefined>(undefined);
  const [activeTab, setActiveTab] = useState<"profiling" | "preview" | "lineage">("profiling");
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const refresh = useCallback(async (tbl?: string) => {
    try {
      const res = await fetchDatasets(tbl);
      setData(res);
      if (!tbl) {
        const all = [
          ...res.catalog.silver,
          ...res.catalog.gold,
          ...res.catalog.bronze,
        ];
        if (all.length > 0) {
          const first = all[0].fqn;
          setSelectedTable(first);
          const detailed = await fetchDatasets(first);
          setData(detailed);
        }
      }
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to load Data Vault");
    }
  }, [onToast]);

  useEffect(() => {
    refresh();
  }, [refresh]);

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

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setBusy("upload");
    try {
      for (const file of Array.from(files)) {
        const res = await uploadDataset(file);
        onToast(`Ingested ${res.fqn} (${res.rows} rows)`);
      }
      await refresh(selectedTable);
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

  const handlePromote = async (fqn: string, targetStage: "silver" | "gold") => {
    setBusy(`promote-${targetStage}`);
    try {
      await promoteDataset(fqn, { target_stage: targetStage });
      onToast(`Promoted ${fqn} → ${targetStage}`);
      await refresh(selectedTable);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Promotion failed");
    } finally {
      setBusy(null);
    }
  };

  const bronze = data?.catalog.bronze || [];
  const silver = data?.catalog.silver || [];
  const gold = data?.catalog.gold || [];

  const totalBronzeRows = bronze.reduce((a, b) => a + b.rows, 0);
  const totalSilverRows = silver.reduce((a, b) => a + b.rows, 0);
  const totalGoldRows = gold.reduce((a, b) => a + b.rows, 0);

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
              ? "border-sky-400 bg-sky-400/10"
              : "border-white/15 bg-[#0D121F] hover:border-sky-400/40"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="rounded-lg border border-sky-400/25 bg-sky-400/10 p-2.5 text-sky-400">
                <UploadCloud className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-slate-100">
                  Ingest Raw Files to Bronze
                </h3>
                <p className="text-xs text-slate-400">
                  Drag &amp; drop CSV, JSON, Parquet, or Excel files into your isolated DuckDB vault.
                </p>
              </div>
            </div>
            <label className="cursor-pointer rounded-lg border border-white/15 bg-[#06080F] px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/50">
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

        <div className="flex flex-col justify-between rounded-xl border border-white/[0.08] bg-[#0D121F] p-5">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-400">
              <Sparkles className="h-4 w-4" />
              One-Click Sandbox Data
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Seed multi-table E-Commerce Orders, Customers &amp; Inventory across all Medallion stages.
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

      {/* Medallion Pipeline Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        {/* Bronze */}
        <div className="rounded-xl border border-white/[0.08] border-t-2 border-t-amber-500 bg-[#0D121F] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-amber-400">BRONZE &bull; RAW</span>
            <span className="font-mono text-xs text-slate-400">{bronze.length} tables</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-50">
            <AnimatedCounter value={totalBronzeRows} />{" "}
            <span className="text-xs font-normal text-slate-500">rows</span>
          </div>
          {bronze.length > 0 && (
            <button
              onClick={() => handlePromote(bronze[0].fqn, "silver")}
              disabled={busy === "promote-silver"}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-400/30 bg-sky-400/10 px-3 py-1.5 text-xs font-medium text-sky-300 transition-colors hover:bg-sky-400/20"
            >
              Promote {bronze[0].table} → Silver
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Silver */}
        <div className="rounded-xl border border-white/[0.08] border-t-2 border-t-sky-400 bg-[#0D121F] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-sky-400">SILVER &bull; CLEANED</span>
            <span className="font-mono text-xs text-slate-400">{silver.length} tables</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-50">
            <AnimatedCounter value={totalSilverRows} />{" "}
            <span className="text-xs font-normal text-slate-500">rows</span>
          </div>
          {silver.length > 0 && (
            <button
              onClick={() => handlePromote(silver[0].fqn, "gold")}
              disabled={busy === "promote-gold"}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-emerald-400/30 bg-emerald-400/10 px-3 py-1.5 text-xs font-medium text-emerald-300 transition-colors hover:bg-emerald-400/20"
            >
              Build Gold Mart from {silver[0].table}
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Gold */}
        <div className="rounded-xl border border-white/[0.08] border-t-2 border-t-emerald-400 bg-[#0D121F] p-4">
          <div className="flex items-center justify-between">
            <span className="font-mono text-xs font-semibold text-emerald-400">GOLD &bull; ANALYTICAL</span>
            <span className="font-mono text-xs text-slate-400">{gold.length} tables</span>
          </div>
          <div className="mt-2 font-mono text-2xl font-bold text-slate-50">
            <AnimatedCounter value={totalGoldRows} />{" "}
            <span className="text-xs font-normal text-slate-500">rows</span>
          </div>
          <button
            onClick={() => refresh(selectedTable)}
            className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#06080F] px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh Catalog
          </button>
        </div>
      </div>

      {/* Schema Tree + Profiling Inspector */}
      <div className="grid gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-4 lg:col-span-4">
          <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
            <Database className="h-3.5 w-3.5 text-sky-400" />
            Data Vault Schema Tree
          </div>

          {(
            [
              { key: "bronze", label: "BRONZE", items: bronze, color: "text-amber-400" },
              { key: "silver", label: "SILVER", items: silver, color: "text-sky-400" },
              { key: "gold", label: "GOLD", items: gold, color: "text-emerald-400" },
            ] as const
          ).map((group) => (
            <div key={group.key} className="mb-4">
              <div className={`mb-1.5 font-mono text-[11px] font-semibold ${group.color}`}>
                {group.label} ({group.items.length})
              </div>
              {group.items.length === 0 ? (
                <p className="px-2 text-xs text-slate-600">No tables yet</p>
              ) : (
                <div className="space-y-1">
                  {group.items.map((tbl) => {
                    const active = selectedTable === tbl.fqn;
                    return (
                      <button
                        key={tbl.fqn}
                        onClick={() => handleSelectTable(tbl.fqn)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left font-mono text-xs transition-colors ${
                          active
                            ? "border border-sky-400/35 bg-sky-400/10 text-sky-200"
                            : "text-slate-300 hover:bg-white/[0.04]"
                        }`}
                      >
                        <span className="truncate">{tbl.table}</span>
                        <span className="ml-2 shrink-0 text-[11px] text-slate-500">
                          {tbl.rows}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-4 lg:col-span-8">
          {data?.selected ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
                <div>
                  <div className="font-mono text-sm font-semibold text-slate-100">
                    {data.selected.fqn}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-400">
                    {data.selected.profiling.length} columns inspected
                  </div>
                </div>
                <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#06080F] p-1">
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
                          ? "bg-sky-400/15 text-sky-300"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 max-h-[380px] overflow-auto">
                {activeTab === "profiling" && (
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-white/[0.08] text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Column</th>
                        <th className="py-2 pr-3">Type</th>
                        <th className="py-2 pr-3">Null %</th>
                        <th className="py-2 pr-3">Distinct</th>
                        <th className="py-2 pr-3">Min</th>
                        <th className="py-2">Max</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-200">
                      {data.selected.profiling.map((col) => (
                        <tr key={col.Column}>
                          <td className="py-2 pr-3 font-semibold text-sky-300">{col.Column}</td>
                          <td className="py-2 pr-3 text-slate-400">{col.Type}</td>
                          <td className="py-2 pr-3">{col["Null %"]}%</td>
                          <td className="py-2 pr-3">{col.Distinct}</td>
                          <td className="py-2 pr-3 text-slate-400">{col.Min}</td>
                          <td className="py-2 text-slate-400">{col.Max}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}

                {activeTab === "preview" && data.selected.preview.length > 0 && (
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-white/[0.08] text-slate-400">
                      <tr>
                        {Object.keys(data.selected.preview[0]).map((k) => (
                          <th key={k} className="whitespace-nowrap py-2 pr-4">
                            {k}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-300">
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
                    <thead className="border-b border-white/[0.08] text-slate-400">
                      <tr>
                        <th className="py-2 pr-3">Target Column</th>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2">Transformation Rule</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-300">
                      {data.selected.column_lineage.map((row, idx) => (
                        <tr key={idx}>
                          <td className="py-2 pr-3 text-sky-300">{row["Target Column"]}</td>
                          <td className="py-2 pr-3 text-slate-400">{row.Source}</td>
                          <td className="py-2 text-emerald-400">{row["Transformation Rule"]}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </>
          ) : (
            <div className="flex h-64 flex-col items-center justify-center text-center text-sm text-slate-500">
              <Layers className="mb-2 h-6 w-6 text-slate-600" />
              Select a table from the schema tree or click &ldquo;Load Sample Enterprise Dataset&rdquo;.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
