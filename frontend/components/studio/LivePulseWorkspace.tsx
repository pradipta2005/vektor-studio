"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, Plus, SlidersHorizontal, Sparkles, Trash2 } from "lucide-react";
import {
  fetchDatasets,
  queryBI,
  type BIQueryResponse,
} from "@/lib/api";
import type { PinnedDashboardItem } from "@/components/studio/CopilotWorkspace";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { PlotlyChart } from "@/components/ui/PlotlyChart";

const CHART_TYPES = [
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
];

const AGG_OPTIONS = ["SUM", "AVG", "MEDIAN", "COUNT", "DISTINCT COUNT", "MIN", "MAX"];
const FORMAT_OPTIONS = ["Currency ($)", "Number (1,234)", "Percentage (%)", "Compact (1.2K / 3.4M)"];
const GRANULARITY_OPTIONS = ["Raw", "Day", "Week", "Month", "Quarter", "Year"];
const TOP_N_OPTIONS = ["All", "Top 5", "Top 10", "Bottom 5"];

interface KPISpec {
  id: string;
  title: string;
  measure: string;
  agg: string;
  fmt: string;
}

interface ChartSpec {
  id: string;
  title: string;
  chart_type: string;
  x_col: string;
  y_col: string;
  agg: string;
  color_col: string;
  size_col: string;
  granularity: string;
  top_n: string;
  width: "half" | "full";
}

export function LivePulseWorkspace({
  pinnedItems,
  onRemovePinned,
  onToast,
}: {
  pinnedItems: PinnedDashboardItem[];
  onRemovePinned: (id: string) => void;
  onToast: (msg: string) => void;
}) {
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>("");
  const [columns, setColumns] = useState<string[]>([]);

  const [kpis, setKpis] = useState<KPISpec[]>([]);
  const [charts, setCharts] = useState<ChartSpec[]>([]);

  // Slicers
  const [catFilters, setCatFilters] = useState<Record<string, string[]>>({});
  const [dateRange, setDateRange] = useState<{ column: string; start: string; end: string } | null>(null);
  const [numFilter, setNumFilter] = useState<{ column: string; min: number; max: number } | null>(null);

  const [biData, setBiData] = useState<BIQueryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Builders
  const [showKpiBuilder, setShowKpiBuilder] = useState(false);
  const [showChartBuilder, setShowChartBuilder] = useState(false);

  const [kbTitle, setKbTitle] = useState("Total Sales");
  const [kbMeasure, setKbMeasure] = useState("Sales");
  const [kbAgg, setKbAgg] = useState("SUM");
  const [kbFmt, setKbFmt] = useState("Currency ($)");

  const [vbTitle, setVbTitle] = useState("Revenue by Category");
  const [vbType, setVbType] = useState("Bar Chart");
  const [vbX, setVbX] = useState("Category");
  const [vbY, setVbY] = useState("Sales");
  const [vbAgg, setVbAgg] = useState("SUM");
  const [vbColor, setVbColor] = useState("None");
  const [vbSize, setVbSize] = useState("None");
  const [vbGran, setVbGran] = useState("Raw");
  const [vbTopN, setVbTopN] = useState("All");
  const [vbWidth, setVbWidth] = useState<"half" | "full">("half");

  useEffect(() => {
    (async () => {
      try {
        const res = await fetchDatasets();
        const ordered = [
          ...res.catalog.silver.map((t) => t.fqn),
          ...res.catalog.gold.map((t) => t.fqn),
          ...res.catalog.bronze.map((t) => t.fqn),
        ];
        setAvailableTables(ordered);
        if (ordered.length > 0 && !selectedTable) {
          setSelectedTable(ordered[0]);
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load tables");
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedTable) return;
    (async () => {
      try {
        const detail = await fetchDatasets(selectedTable);
        const cols = detail.selected?.profiling.map((p) => p.Column).filter((c) => !c.startsWith("_")) || [];
        setColumns(cols);
        if (cols.length > 0) {
          setKbMeasure(cols.includes("Sales") ? "Sales" : cols[0]);
          setVbX(cols.includes("Category") ? "Category" : cols[0]);
          setVbY(cols.includes("Sales") ? "Sales" : cols[cols.length - 1]);
        }
      } catch {
        // ignore
      }
    })();
  }, [selectedTable]);

  const runQuery = useCallback(async () => {
    if (!selectedTable) return;
    setLoading(true);
    try {
      const slicers: Record<string, unknown> = { categorical: catFilters };
      if (dateRange && dateRange.column) {
        slicers.date_range = dateRange;
      }
      if (numFilter && numFilter.column) {
        slicers.numeric_ranges = { [numFilter.column]: [numFilter.min, numFilter.max] };
      }

      const res = await queryBI({
        tables: [selectedTable],
        slicers,
        kpis: kpis as unknown as Record<string, unknown>[],
        charts: charts as unknown as Record<string, unknown>[],
      });
      setBiData(res);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "BI query failed");
    } finally {
      setLoading(false);
    }
  }, [selectedTable, catFilters, dateRange, numFilter, kpis, charts, onToast]);

  useEffect(() => {
    if (selectedTable) {
      runQuery();
    }
  }, [selectedTable, kpis, charts, catFilters, dateRange, numFilter, runQuery]);

  const autoGenerateStarter = () => {
    const numA = columns.includes("Sales") ? "Sales" : columns.find((c) => c.toLowerCase().includes("total")) || columns[0] || "Sales";
    const numB = columns.includes("Profit") ? "Profit" : numA;
    const catA = columns.includes("Category") ? "Category" : columns[0] || "Category";
    const catB = columns.includes("Region") ? "Region" : "None";
    const dateC = columns.find((c) => c.toLowerCase().includes("date")) || catA;

    setKpis([
      { id: "k_rev", title: `Total ${numA}`, measure: numA, agg: "SUM", fmt: "Currency ($)" },
      { id: "k_prof", title: `Total ${numB}`, measure: numB, agg: "SUM", fmt: "Currency ($)" },
      { id: "k_avg", title: `Avg ${numA}`, measure: numA, agg: "AVG", fmt: "Currency ($)" },
      { id: "k_cnt", title: "Records", measure: columns[0] || numA, agg: "COUNT", fmt: "Compact (1.2K / 3.4M)" },
    ]);

    setCharts([
      { id: "c_bar", title: `${numA} by ${catA}`, chart_type: "Bar Chart", x_col: catA, y_col: numA, agg: "SUM", color_col: catB, size_col: "None", granularity: "Raw", top_n: "Top 10", width: "half" },
      { id: "c_line", title: `${numA} Trend`, chart_type: "Line Chart", x_col: dateC, y_col: numA, agg: "SUM", color_col: "None", size_col: "None", granularity: dateC === catA ? "Raw" : "Month", top_n: "All", width: "half" },
      { id: "c_pie", title: `${numA} Share`, chart_type: "Pie / Donut Chart", x_col: catA, y_col: numA, agg: "SUM", color_col: "None", size_col: "None", granularity: "Raw", top_n: "Top 5", width: "half" },
      { id: "c_box", title: `${numB} Distribution`, chart_type: "Box / Violin Plot", x_col: catA, y_col: numB, agg: "AVG", color_col: catA, size_col: "None", granularity: "Raw", top_n: "All", width: "half" },
    ]);
    onToast("Auto-generated 4 KPIs & 4 charts!");
  };

  const exportDashboard = (ext: "json" | "md") => {
    const content =
      ext === "json"
        ? JSON.stringify({ table: selectedTable, kpis, charts }, null, 2)
        : [
            `# Live Pulse BI Report (${selectedTable})`,
            `Filtered Rows: ${biData?.filtered_rows ?? 0} / ${biData?.total_rows ?? 0}`,
            "",
            "## KPIs",
            ...(biData?.kpis.map((k) => `- **${k.title}**: ${k.formatted_value}`) || []),
            "",
            "## Charts",
            ...charts.map((c) => `- **${c.title}** (${c.chart_type})`),
          ].join("\n");

    const blob = new Blob([content], { type: ext === "json" ? "application/json" : "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `live_pulse.${ext}`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const slicerCats = Object.entries(biData?.slicer_meta.categorical || {}).slice(0, 3);
  const firstDateCol = biData?.slicer_meta.date_cols?.[0];
  const firstNumEntry = Object.entries(biData?.slicer_meta.numeric_bounds || {})[0];

  const pinnedKpis = pinnedItems.filter((p) => p.kind === "kpi");
  const pinnedCharts = pinnedItems.filter((p) => p.kind === "chart");

  return (
    <div className="space-y-5">
      {/* Top Dataset & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0D121F] p-4">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedTable}
            onChange={(e) => {
              setSelectedTable(e.target.value);
              setCatFilters({});
              setDateRange(null);
              setNumFilter(null);
            }}
            className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
          >
            {availableTables.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <MagneticButton onClick={autoGenerateStarter} className="px-3.5 py-2 text-xs">
            <Sparkles className="h-3.5 w-3.5" />
            Auto-Generate Starter Dashboard
          </MagneticButton>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setShowKpiBuilder((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/40"
          >
            <Plus className="h-3.5 w-3.5 text-sky-400" /> Add KPI Card
          </button>
          <button
            onClick={() => setShowChartBuilder((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs font-medium text-slate-200 hover:border-sky-400/40"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-400" /> Add Chart
          </button>
          <button
            onClick={() => exportDashboard("json")}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-slate-300 hover:border-white/25"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          <button
            onClick={() => exportDashboard("md")}
            className="inline-flex items-center gap-1 rounded-lg border border-white/10 px-2.5 py-2 text-xs text-slate-300 hover:border-white/25"
          >
            <Download className="h-3.5 w-3.5" /> .md
          </button>
        </div>
      </div>

      {/* Global Slicers Ribbon */}
      {biData && (
        <div className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-4">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-slate-300">
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-400" />
              Global Slicers
            </span>
            <span className="font-mono text-[11px] text-slate-400">
              Showing {biData.filtered_rows.toLocaleString()} / {biData.total_rows.toLocaleString()} rows
              {loading ? " • updating..." : ""}
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            {slicerCats.map(([col, options]) => (
              <div key={col}>
                <label className="mb-1 block text-[11px] text-slate-400">{col}</label>
                <select
                  value={catFilters[col]?.[0] || "__ALL__"}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCatFilters((prev) => ({
                      ...prev,
                      [col]: v === "__ALL__" ? [] : [v],
                    }));
                  }}
                  className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-1.5 text-xs text-slate-200 outline-none focus:border-sky-400"
                >
                  <option value="__ALL__">All ({options.length})</option>
                  {options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            ))}

            {firstDateCol && (
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">{firstDateCol} From</label>
                <input
                  type="date"
                  value={dateRange?.start || ""}
                  onChange={(e) =>
                    setDateRange({
                      column: firstDateCol,
                      start: e.target.value,
                      end: dateRange?.end || "",
                    })
                  }
                  className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-1.5 text-xs text-slate-200"
                />
              </div>
            )}

            {firstNumEntry && (
              <div>
                <label className="mb-1 block text-[11px] text-slate-400">
                  Min {firstNumEntry[0]} ({numFilter?.min ?? Math.round(firstNumEntry[1][0])})
                </label>
                <input
                  type="range"
                  min={firstNumEntry[1][0]}
                  max={firstNumEntry[1][1]}
                  value={numFilter?.min ?? firstNumEntry[1][0]}
                  onChange={(e) =>
                    setNumFilter({
                      column: firstNumEntry[0],
                      min: Number(e.target.value),
                      max: firstNumEntry[1][1],
                    })
                  }
                  className="w-full accent-sky-400"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* KPI Card Builder */}
      {showKpiBuilder && (
        <div className="grid gap-3 rounded-xl border border-sky-400/30 bg-[#0D121F] p-4 md:grid-cols-5">
          <input
            value={kbTitle}
            onChange={(e) => setKbTitle(e.target.value)}
            placeholder="Card Title"
            className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs text-slate-100"
          />
          <select
            value={kbMeasure}
            onChange={(e) => setKbMeasure(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 font-mono text-xs text-slate-100"
          >
            {columns.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={kbAgg}
            onChange={(e) => setKbAgg(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs text-slate-100"
          >
            {AGG_OPTIONS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select
            value={kbFmt}
            onChange={(e) => setKbFmt(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs text-slate-100"
          >
            {FORMAT_OPTIONS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
          <MagneticButton
            onClick={() => {
              setKpis((prev) => [
                ...prev,
                { id: `kpi_${Date.now()}`, title: kbTitle, measure: kbMeasure, agg: kbAgg, fmt: kbFmt },
              ]);
              setShowKpiBuilder(false);
            }}
          >
            Add KPI
          </MagneticButton>
        </div>
      )}

      {/* Visual & Chart Builder */}
      {showChartBuilder && (
        <div className="space-y-3 rounded-xl border border-sky-400/30 bg-[#0D121F] p-4">
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Chart Type (12 Types)</label>
              <select value={vbType} onChange={(e) => setVbType(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-2 text-xs text-slate-100">
                {CHART_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Chart Title</label>
              <input value={vbTitle} onChange={(e) => setVbTitle(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-2 text-xs text-slate-100" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">X-Axis / Dimension</label>
              <select value={vbX} onChange={(e) => setVbX(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-2 font-mono text-xs text-slate-100">
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Y-Axis / Measure</label>
              <select value={vbY} onChange={(e) => setVbY(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-2 font-mono text-xs text-slate-100">
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Aggregation</label>
              <select value={vbAgg} onChange={(e) => setVbAgg(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-2 text-xs text-slate-100">
                {AGG_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Color &amp; Size Field</label>
              <div className="flex gap-1.5">
                <select value={vbColor} onChange={(e) => setVbColor(e.target.value)} className="w-1/2 rounded-lg border border-white/10 bg-[#06080F] px-2 py-2 font-mono text-xs text-slate-100">
                  <option value="None">Color: None</option>
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={vbSize} onChange={(e) => setVbSize(e.target.value)} className="w-1/2 rounded-lg border border-white/10 bg-[#06080F] px-2 py-2 font-mono text-xs text-slate-100">
                  <option value="None">Size: None</option>
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Date Granularity</label>
              <select value={vbGran} onChange={(e) => setVbGran(e.target.value)} className="w-full rounded-lg border border-white/10 bg-[#06080F] px-2.5 py-2 text-xs text-slate-100">
                {GRANULARITY_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-400">Top-N &amp; Width</label>
              <div className="flex gap-1.5">
                <select value={vbTopN} onChange={(e) => setVbTopN(e.target.value)} className="w-1/2 rounded-lg border border-white/10 bg-[#06080F] px-2 py-2 text-xs text-slate-100">
                  {TOP_N_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <select value={vbWidth} onChange={(e) => setVbWidth(e.target.value as "half" | "full")} className="w-1/2 rounded-lg border border-white/10 bg-[#06080F] px-2 py-2 text-xs text-slate-100">
                  <option value="half">Half</option>
                  <option value="full">Full</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button onClick={() => setShowChartBuilder(false)} className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-400">
              Cancel
            </button>
            <MagneticButton
              onClick={() => {
                setCharts((prev) => [
                  ...prev,
                  {
                    id: `vis_${Date.now()}`,
                    title: vbTitle || vbType,
                    chart_type: vbType,
                    x_col: vbX,
                    y_col: vbY,
                    agg: vbAgg,
                    color_col: vbColor,
                    size_col: vbSize,
                    granularity: vbGran,
                    top_n: vbTopN,
                    width: vbWidth,
                  },
                ]);
                setShowChartBuilder(false);
              }}
            >
              Add Visual to Canvas
            </MagneticButton>
          </div>
        </div>
      )}

      {/* Hero KPI Row */}
      {((biData?.kpis.length || 0) > 0 || pinnedKpis.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {biData?.kpis.map((k) => (
            <div key={k.id} className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  {k.title}
                </span>
                <button
                  onClick={() => setKpis((prev) => prev.filter((item) => item.id !== k.id))}
                  className="text-slate-600 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-50">
                {k.formatted_value}
              </div>
            </div>
          ))}

          {pinnedKpis.map((pk) => (
            <div key={pk.id} className="rounded-xl border border-sky-400/25 bg-[#0D121F] p-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-sky-400">
                  {pk.title} &bull; Co-Pilot
                </span>
                <button onClick={() => onRemovePinned(pk.id)} className="text-slate-600 hover:text-rose-400">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-50">{pk.value}</div>
              {pk.delta && <div className="mt-1 text-xs text-slate-400">{pk.delta}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Empty Canvas Prompt */}
      {charts.length === 0 && pinnedCharts.length === 0 && kpis.length === 0 && pinnedKpis.length === 0 && (
        <div className="rounded-xl border border-dashed border-white/10 bg-[#0D121F]/60 p-10 text-center text-sm text-slate-400">
          Click <strong className="text-sky-400">Auto-Generate Starter Dashboard</strong> above, use{" "}
          <strong>+ Add KPI Card</strong> / <strong>+ Add Chart</strong>, or pin insights from{" "}
          <strong>Vektor Co-Pilot</strong>.
        </div>
      )}

      {/* Charts Grid */}
      <div className="grid gap-4 lg:grid-cols-2">
        {biData?.charts.map((ch) => {
          const spec = charts.find((s) => s.id === ch.id);
          const isFull = spec?.width === "full";
          return (
            <div
              key={ch.id}
              className={`rounded-xl border border-white/[0.08] bg-[#0D121F] p-4 ${
                isFull ? "lg:col-span-2" : ""
              }`}
            >
              <div className="mb-2 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-slate-100">{ch.title}</h4>
                  <span className="font-mono text-[10px] text-slate-500">{ch.chart_type}</span>
                </div>
                <button
                  onClick={() => setCharts((prev) => prev.filter((item) => item.id !== ch.id))}
                  className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>

              {ch.figure_json ? (
                <PlotlyChart figure={ch.figure_json} height={320} />
              ) : ch.table_records ? (
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-left font-mono text-xs">
                    <thead className="border-b border-white/[0.08] text-slate-400">
                      <tr>
                        {Object.keys(ch.table_records[0] || {}).map((k) => (
                          <th key={k} className="py-2 pr-3">{k}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/[0.05] text-slate-200">
                      {ch.table_records.map((row, rIdx) => (
                        <tr key={rIdx}>
                          {Object.values(row).map((v, cIdx) => (
                            <td key={cIdx} className="py-1.5 pr-3">{String(v)}</td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="py-10 text-center text-xs text-slate-500">No data matches current filters.</p>
              )}
            </div>
          );
        })}

        {pinnedCharts.map((pc) => (
          <div key={pc.id} className="rounded-xl border border-sky-400/25 bg-[#0D121F] p-4">
            <div className="mb-2 flex items-center justify-between">
              <div>
                <h4 className="text-sm font-semibold text-slate-100">{pc.title}</h4>
                <span className="font-mono text-[10px] text-sky-400">
                  Pinned from Co-Pilot &bull; {pc.pinnedAt}
                </span>
              </div>
              <button
                onClick={() => onRemovePinned(pc.id)}
                className="rounded p-1 text-slate-500 hover:bg-rose-500/15 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
            {pc.figure_json && <PlotlyChart figure={pc.figure_json} height={320} />}
          </div>
        ))}
      </div>
    </div>
  );
}
