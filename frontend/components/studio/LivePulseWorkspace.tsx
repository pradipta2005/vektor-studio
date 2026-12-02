"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  BarChart3,
  Download,
  GripVertical,
  Image as ImageIcon,
  Maximize2,
  Minimize2,
  Palette,
  Plus,
  Save,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import {
  deleteDashboard,
  fetchDashboards,
  fetchDatasets,
  queryBI,
  saveDashboard,
  type BIQueryResponse,
  type SavedDashboard,
} from "@/lib/api";
import type { PinnedDashboardItem } from "@/components/studio/CopilotWorkspace";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { PlotlyChart } from "@/components/ui/PlotlyChart";
import { SkeletonShimmerBar } from "@/components/ui/WorkspaceSkeleton";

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

type PaletteName = "Cyber Cyan" | "Emerald" | "Amber Sunset" | "Violet" | "Slate";

const PALETTES: Record<PaletteName, string[]> = {
  "Cyber Cyan": ["#38BDF8", "#0EA5E9", "#22D3EE", "#7DD3FC", "#0284C7"],
  Emerald: ["#10B981", "#34D399", "#14B8A6", "#6EE7B7", "#059669"],
  "Amber Sunset": ["#F59E0B", "#FB923C", "#F97316", "#FBBF24", "#EF4444"],
  Violet: ["#A855F7", "#8B5CF6", "#C084FC", "#EC4899", "#6366F1"],
  Slate: ["#94A3B8", "#CBD5E1", "#64748B", "#475569", "#38BDF8"],
};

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
  x_axis_title?: string;
  y_axis_title?: string;
  palette?: PaletteName;
  show_gridlines?: boolean;
}

interface ImageCardSpec {
  id: string;
  title: string;
  caption?: string;
  image_url: string;
  width: "half" | "full";
}

type GridWidgetRef =
  | { kind: "chart"; id: string }
  | { kind: "image"; id: string }
  | { kind: "pinned"; id: string };

function reorderArray<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx || fromIdx >= list.length || toIdx >= list.length) {
    return list;
  }
  const copy = [...list];
  const [moved] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, moved);
  return copy;
}

function applyChartStyle(
  figure: { data: Record<string, unknown>[]; layout: Record<string, unknown> },
  spec?: ChartSpec
): { data: Record<string, unknown>[]; layout: Record<string, unknown> } {
  if (!spec) return figure;
  const paletteName = spec.palette || "Cyber Cyan";
  const colors = PALETTES[paletteName] || PALETTES["Cyber Cyan"];
  const showGrid = spec.show_gridlines !== false;

  const prevLayout = (figure.layout || {}) as Record<string, unknown>;
  const prevX = (prevLayout.xaxis || {}) as Record<string, unknown>;
  const prevY = (prevLayout.yaxis || {}) as Record<string, unknown>;

  const styledData = (figure.data || []).map((trace, idx) => {
    const tType = String(trace.type || "");
    const c = colors[idx % colors.length];
    if (tType === "pie" || tType === "funnelarea") {
      const marker = ((trace.marker as Record<string, unknown>) || {});
      return { ...trace, marker: { ...marker, colors } };
    }
    if (tType === "indicator") {
      const gauge = ((trace.gauge as Record<string, unknown>) || {});
      const bar = ((gauge.bar as Record<string, unknown>) || {});
      return { ...trace, gauge: { ...gauge, bar: { ...bar, color: colors[0] } } };
    }
    const nextTrace: Record<string, unknown> = { ...trace };
    if (trace.marker && typeof trace.marker === "object") {
      nextTrace.marker = { ...(trace.marker as Record<string, unknown>), color: c };
    } else if (tType === "bar" || tType === "scatter") {
      nextTrace.marker = { color: c };
    }
    if (trace.line && typeof trace.line === "object") {
      nextTrace.line = { ...(trace.line as Record<string, unknown>), color: c };
    } else if (tType === "scatter" && String(trace.mode || "").includes("lines")) {
      nextTrace.line = { color: c };
    }
    return nextTrace;
  });

  return {
    data: styledData,
    layout: {
      ...prevLayout,
      title: spec.title ? { text: spec.title } : prevLayout.title,
      colorway: colors,
      xaxis: {
        ...prevX,
        showgrid: showGrid,
        title: spec.x_axis_title ? { text: spec.x_axis_title } : prevX.title,
      },
      yaxis: {
        ...prevY,
        showgrid: showGrid,
        title: spec.y_axis_title ? { text: spec.y_axis_title } : prevY.title,
      },
    },
  };
}

export function LivePulseWorkspace({
  pinnedItems,
  onRemovePinned,
  onToast,
  initialDashboardId,
}: {
  pinnedItems: PinnedDashboardItem[];
  onRemovePinned: (id: string) => void;
  onToast: (msg: string) => void;
  initialDashboardId?: string | null;
}) {
  const [availableTables, setAvailableTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string>("");
  const [columns, setColumns] = useState<string[]>([]);

  // Dashboard CRUD & Layout state
  const [savedDashboards, setSavedDashboards] = useState<SavedDashboard[]>([]);
  const [activeDashboardId, setActiveDashboardId] = useState<string | undefined>(undefined);
  const [dashboardTitle, setDashboardTitle] = useState("Executive Pulse Board");
  const [savingDash, setSavingDash] = useState(false);

  const [kpis, setKpis] = useState<KPISpec[]>([]);
  const [charts, setCharts] = useState<ChartSpec[]>([]);
  const [imageCards, setImageCards] = useState<ImageCardSpec[]>([]);
  const [widgetOrder, setWidgetOrder] = useState<GridWidgetRef[]>([]);

  // Inline Style Popover state
  const [editingChartId, setEditingChartId] = useState<string | null>(null);

  // Drag & Drop tracking
  const [draggedKpiId, setDraggedKpiId] = useState<string | null>(null);
  const [dropKpiId, setDropKpiId] = useState<string | null>(null);
  const [draggedWidgetKey, setDraggedWidgetKey] = useState<string | null>(null);
  const [dropWidgetKey, setDropWidgetKey] = useState<string | null>(null);

  // Slicers
  const [catFilters, setCatFilters] = useState<Record<string, string[]>>({});
  const [dateRange, setDateRange] = useState<{ column: string; start: string; end: string } | null>(null);
  const [numFilter, setNumFilter] = useState<{ column: string; min: number; max: number } | null>(null);

  const [biData, setBiData] = useState<BIQueryResponse | null>(null);
  const [loading, setLoading] = useState(false);

  // Builders
  const [showKpiBuilder, setShowKpiBuilder] = useState(false);
  const [showChartBuilder, setShowChartBuilder] = useState(false);
  const [showImageBuilder, setShowImageBuilder] = useState(false);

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

  const [imgTitle, setImgTitle] = useState("Architecture / Annotation");
  const [imgCaption, setImgCaption] = useState("");
  const [imgUrl, setImgUrl] = useState("");
  const [imgWidth, setImgWidth] = useState<"half" | "full">("half");

  const refreshSavedDashboards = useCallback(async () => {
    try {
      const res = await fetchDashboards();
      const list = res.dashboards || [];
      setSavedDashboards(list);
      if (initialDashboardId) {
        const found = list.find((d) => d.id === initialDashboardId);
        if (found) {
          const cfg = found.config_json || {};
          setActiveDashboardId(found.id);
          setDashboardTitle(found.title);
          if (typeof cfg.selected_table === "string" && cfg.selected_table) {
            setSelectedTable(cfg.selected_table);
          }
          if (Array.isArray(cfg.kpis)) setKpis(cfg.kpis as KPISpec[]);
          if (Array.isArray(cfg.charts)) setCharts(cfg.charts as ChartSpec[]);
          if (Array.isArray(cfg.image_cards)) setImageCards(cfg.image_cards as ImageCardSpec[]);
          if (Array.isArray(cfg.grid_order)) setWidgetOrder(cfg.grid_order as GridWidgetRef[]);
        }
      }
    } catch {
      // ignore on first offline load
    }
  }, [initialDashboardId]);

  useEffect(() => {
    (async () => {
      try {
        const res = await fetchDatasets();
        const orderedNames = (res.layers || []).map((l) => l.layer_name);
        const ordered = orderedNames.length
          ? orderedNames.flatMap((name) => (res.catalog[name] || []).map((t) => t.fqn))
          : [
              ...(res.catalog.silver || []).map((t) => t.fqn),
              ...(res.catalog.gold || []).map((t) => t.fqn),
              ...(res.catalog.bronze || []).map((t) => t.fqn),
            ];
        setAvailableTables(ordered);
        if (ordered.length > 0 && !selectedTable) {
          const preferred = ordered.find((t) => t.startsWith("silver.") || t.startsWith("gold.")) || ordered[0];
          setSelectedTable(preferred);
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : "Failed to load tables");
      }
      await refreshSavedDashboards();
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

  // Keep unified grid widget order synchronized with charts, imageCards, and pinnedCharts
  const pinnedCharts = useMemo(() => pinnedItems.filter((p) => p.kind === "chart"), [pinnedItems]);
  const pinnedKpis = useMemo(() => pinnedItems.filter((p) => p.kind === "kpi"), [pinnedItems]);

  const resolvedWidgetOrder = useMemo<GridWidgetRef[]>(() => {
    const validKeys = new Set<string>([
      ...charts.map((c) => `chart:${c.id}`),
      ...imageCards.map((im) => `image:${im.id}`),
      ...pinnedCharts.map((pc) => `pinned:${pc.id}`),
    ]);
    const existing = widgetOrder.filter((w) => validKeys.has(`${w.kind}:${w.id}`));
    const existingKeys = new Set(existing.map((w) => `${w.kind}:${w.id}`));
    const additions: GridWidgetRef[] = [];
    for (const c of charts) {
      if (!existingKeys.has(`chart:${c.id}`)) additions.push({ kind: "chart", id: c.id });
    }
    for (const im of imageCards) {
      if (!existingKeys.has(`image:${im.id}`)) additions.push({ kind: "image", id: im.id });
    }
    for (const pc of pinnedCharts) {
      if (!existingKeys.has(`pinned:${pc.id}`)) additions.push({ kind: "pinned", id: pc.id });
    }
    return [...existing, ...additions];
  }, [charts, imageCards, pinnedCharts, widgetOrder]);

  const autoGenerateStarter = () => {
    const numA = columns.includes("Sales") ? "Sales" : columns.find((c) => c.toLowerCase().includes("total")) || columns[0] || "Sales";
    const numB = columns.includes("Profit") ? "Profit" : numA;
    const catA = columns.includes("Category") ? "Category" : columns[0] || "Category";
    const catB = columns.includes("Region") ? "Region" : "None";
    const dateC = columns.find((c) => c.toLowerCase().includes("date")) || catA;

    const newKpis: KPISpec[] = [
      { id: "k_rev", title: `Total ${numA}`, measure: numA, agg: "SUM", fmt: "Currency ($)" },
      { id: "k_prof", title: `Total ${numB}`, measure: numB, agg: "SUM", fmt: "Currency ($)" },
      { id: "k_avg", title: `Avg ${numA}`, measure: numA, agg: "AVG", fmt: "Currency ($)" },
      { id: "k_cnt", title: "Records", measure: columns[0] || numA, agg: "COUNT", fmt: "Compact (1.2K / 3.4M)" },
    ];

    const newCharts: ChartSpec[] = [
      { id: "c_bar", title: `${numA} by ${catA}`, chart_type: "Bar Chart", x_col: catA, y_col: numA, agg: "SUM", color_col: catB, size_col: "None", granularity: "Raw", top_n: "Top 10", width: "half", palette: "Cyber Cyan", show_gridlines: true },
      { id: "c_line", title: `${numA} Trend`, chart_type: "Line Chart", x_col: dateC, y_col: numA, agg: "SUM", color_col: "None", size_col: "None", granularity: dateC === catA ? "Raw" : "Month", top_n: "All", width: "half", palette: "Emerald", show_gridlines: true },
      { id: "c_pie", title: `${numA} Share`, chart_type: "Pie / Donut Chart", x_col: catA, y_col: numA, agg: "SUM", color_col: "None", size_col: "None", granularity: "Raw", top_n: "Top 5", width: "half", palette: "Amber Sunset", show_gridlines: true },
      { id: "c_box", title: `${numB} Distribution`, chart_type: "Box / Violin Plot", x_col: catA, y_col: numB, agg: "AVG", color_col: catA, size_col: "None", granularity: "Raw", top_n: "All", width: "half", palette: "Violet", show_gridlines: true },
    ];

    setKpis(newKpis);
    setCharts(newCharts);
    setWidgetOrder([
      ...newCharts.map((c): GridWidgetRef => ({ kind: "chart", id: c.id })),
      ...imageCards.map((im): GridWidgetRef => ({ kind: "image", id: im.id })),
    ]);
    onToast("Auto-generated 4 KPIs & 4 styled charts!");
  };

  const handleSaveDashboard = async () => {
    setSavingDash(true);
    try {
      const config_json = {
        selected_table: selectedTable,
        kpi_order: kpis.map((k) => k.id),
        kpis,
        charts,
        image_cards: imageCards,
        grid_order: resolvedWidgetOrder,
        slicers: {
          categorical: catFilters,
          date_range: dateRange,
          numeric_filter: numFilter,
        },
      };
      const res = await saveDashboard({
        id: activeDashboardId,
        title: dashboardTitle.trim() || "Executive Pulse Board",
        config_json,
      });
      setActiveDashboardId(res.dashboard.id);
      await refreshSavedDashboards();
      onToast(`Saved dashboard "${res.dashboard.title}"`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to save dashboard");
    } finally {
      setSavingDash(false);
    }
  };

  const handleLoadDashboard = (dashId: string) => {
    if (!dashId) {
      setActiveDashboardId(undefined);
      setDashboardTitle("Executive Pulse Board");
      return;
    }
    const found = savedDashboards.find((d) => d.id === dashId);
    if (!found) return;
    const cfg = found.config_json || {};
    setActiveDashboardId(found.id);
    setDashboardTitle(found.title);
    if (typeof cfg.selected_table === "string" && cfg.selected_table) {
      setSelectedTable(cfg.selected_table);
    }
    if (Array.isArray(cfg.kpis)) setKpis(cfg.kpis as KPISpec[]);
    if (Array.isArray(cfg.charts)) setCharts(cfg.charts as ChartSpec[]);
    if (Array.isArray(cfg.image_cards)) setImageCards(cfg.image_cards as ImageCardSpec[]);
    if (Array.isArray(cfg.grid_order)) setWidgetOrder(cfg.grid_order as GridWidgetRef[]);
    onToast(`Loaded dashboard "${found.title}"`);
  };

  const handleDeleteDashboard = async () => {
    if (!activeDashboardId) return;
    try {
      await deleteDashboard(activeDashboardId);
      setActiveDashboardId(undefined);
      setDashboardTitle("Executive Pulse Board");
      await refreshSavedDashboards();
      onToast("Deleted saved dashboard");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to delete dashboard");
    }
  };

  const readImageFileToCard = (file: File, customTitle?: string, customCaption?: string, width: "half" | "full" = "half") => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      const newCard: ImageCardSpec = {
        id: `img_${Date.now()}`,
        title: customTitle || file.name.replace(/\.[^.]+$/, ""),
        caption: customCaption || "",
        image_url: reader.result,
        width,
      };
      setImageCards((prev) => [...prev, newCard]);
      setWidgetOrder((prev) => [...prev, { kind: "image", id: newCard.id }]);
      onToast(`Added image card "${newCard.title}"`);
    };
    reader.readAsDataURL(file);
  };

  const addImageCardFromBuilder = () => {
    if (!imgUrl.trim()) {
      onToast("Provide an image URL or drop an image file first.");
      return;
    }
    const newCard: ImageCardSpec = {
      id: `img_${Date.now()}`,
      title: imgTitle.trim() || "Visual Asset",
      caption: imgCaption.trim(),
      image_url: imgUrl.trim(),
      width: imgWidth,
    };
    setImageCards((prev) => [...prev, newCard]);
    setWidgetOrder((prev) => [...prev, { kind: "image", id: newCard.id }]);
    setShowImageBuilder(false);
    setImgUrl("");
    setImgCaption("");
    onToast(`Added image card "${newCard.title}"`);
  };

  const updateChartSpec = (chartId: string, patch: Partial<ChartSpec>) => {
    setCharts((prev) => prev.map((c) => (c.id === chartId ? { ...c, ...patch } : c)));
  };

  const handleKpiDrop = (targetId: string) => {
    if (!draggedKpiId || draggedKpiId === targetId) return;
    setKpis((prev) => {
      const from = prev.findIndex((k) => k.id === draggedKpiId);
      const to = prev.findIndex((k) => k.id === targetId);
      return reorderArray(prev, from, to);
    });
    setDraggedKpiId(null);
    setDropKpiId(null);
  };

  const handleWidgetDrop = (targetKey: string) => {
    if (!draggedWidgetKey || draggedWidgetKey === targetKey) return;
    setWidgetOrder((prev) => {
      const base = prev.length > 0 ? prev : resolvedWidgetOrder;
      const from = base.findIndex((w) => `${w.kind}:${w.id}` === draggedWidgetKey);
      const to = base.findIndex((w) => `${w.kind}:${w.id}` === targetKey);
      return reorderArray(base, from, to);
    });
    setDraggedWidgetKey(null);
    setDropWidgetKey(null);
  };

  const exportDashboard = (ext: "json" | "md") => {
    const content =
      ext === "json"
        ? JSON.stringify({ title: dashboardTitle, table: selectedTable, kpis, charts, imageCards, grid_order: resolvedWidgetOrder }, null, 2)
        : [
            `# ${dashboardTitle} (${selectedTable})`,
            `Filtered Rows: ${biData?.filtered_rows ?? 0} / ${biData?.total_rows ?? 0}`,
            "",
            "## KPIs",
            ...(biData?.kpis.map((k) => `- **${k.title}**: ${k.formatted_value}`) || []),
            "",
            "## Charts",
            ...charts.map((c) => `- **${c.title}** (${c.chart_type}) [${c.palette || "Cyber Cyan"}]`),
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

  const kpiResultMap = useMemo(() => {
    const map = new Map<string, BIQueryResponse["kpis"][number]>();
    for (const item of biData?.kpis || []) {
      if (item.id) map.set(item.id, item);
    }
    return map;
  }, [biData?.kpis]);

  const chartResultMap = useMemo(() => {
    const map = new Map<string, BIQueryResponse["charts"][number]>();
    for (const item of biData?.charts || []) {
      if (item.id) map.set(item.id, item);
    }
    return map;
  }, [biData?.charts]);

  return (
    <div className="space-y-5">
      {/* Saved Dashboards & Persistence Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={activeDashboardId || ""}
            onChange={(e) => handleLoadDashboard(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200"
          >
            <option value="">+ Unsaved / New Board ({savedDashboards.length} saved)</option>
            {savedDashboards.map((d) => (
              <option key={d.id} value={d.id}>
                {d.title}
              </option>
            ))}
          </select>
          <input
            value={dashboardTitle}
            onChange={(e) => setDashboardTitle(e.target.value)}
            placeholder="Dashboard title..."
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSaveDashboard}
            disabled={savingDash}
            className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-300 dark:hover:bg-sky-400/20"
          >
            <Save className="h-3.5 w-3.5" />
            {savingDash ? "Saving..." : activeDashboardId ? "Update Board" : "Save Board"}
          </button>
          {activeDashboardId && (
            <button
              onClick={handleDeleteDashboard}
              className="inline-flex items-center gap-1 rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300 dark:hover:bg-rose-500/20"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete
            </button>
          )}
        </div>
      </div>

      {/* Top Dataset & Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
        <div className="flex flex-wrap items-center gap-3">
          <select
            value={selectedTable}
            onChange={(e) => {
              setSelectedTable(e.target.value);
              setCatFilters({});
              setDateRange(null);
              setNumFilter(null);
            }}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:border-sky-400/60 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200 dark:hover:border-sky-400/40"
          >
            <Plus className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Add KPI Card
          </button>
          <button
            onClick={() => setShowChartBuilder((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:border-sky-400/60 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200 dark:hover:border-sky-400/40"
          >
            <BarChart3 className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Add Chart
          </button>
          <button
            onClick={() => setShowImageBuilder((p) => !p)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-700 hover:border-sky-400/60 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200 dark:hover:border-sky-400/40"
          >
            <ImageIcon className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" /> Add Image Card
          </button>
          <button
            onClick={() => exportDashboard("json")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-700 hover:border-slate-300 dark:border-white/10 dark:text-slate-300 dark:hover:border-white/25"
          >
            <Download className="h-3.5 w-3.5" /> JSON
          </button>
          <button
            onClick={() => exportDashboard("md")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-2 text-xs text-slate-700 hover:border-slate-300 dark:border-white/10 dark:text-slate-300 dark:hover:border-white/25"
          >
            <Download className="h-3.5 w-3.5" /> .md
          </button>
        </div>
      </div>

      {/* Global Slicers Ribbon */}
      {biData && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
          <div className="mb-3 flex items-center justify-between text-xs">
            <span className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
              <SlidersHorizontal className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Global Slicers
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              Showing {biData.filtered_rows.toLocaleString()} / {biData.total_rows.toLocaleString()} rows
              {loading ? " • updating..." : ""}
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-5">
            {slicerCats.map(([col, options]) => (
              <div key={col}>
                <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">{col}</label>
                <select
                  value={catFilters[col]?.[0] || "__ALL__"}
                  onChange={(e) => {
                    const v = e.target.value;
                    setCatFilters((prev) => ({
                      ...prev,
                      [col]: v === "__ALL__" ? [] : [v],
                    }));
                  }}
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200"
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
                <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">{firstDateCol} From</label>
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
                  className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-800 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-200"
                />
              </div>
            )}

            {firstNumEntry && (
              <div>
                <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">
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
                  className="w-full accent-sky-500 dark:accent-sky-400"
                />
              </div>
            )}
          </div>
        </div>
      )}

      {/* KPI Card Builder */}
      {showKpiBuilder && (
        <div className="grid gap-3 rounded-xl border border-sky-300 bg-white p-4 shadow-sm dark:border-sky-400/30 dark:bg-[#0D121F] dark:shadow-none md:grid-cols-5">
          <input
            value={kbTitle}
            onChange={(e) => setKbTitle(e.target.value)}
            placeholder="Card Title"
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
          />
          <select
            value={kbMeasure}
            onChange={(e) => setKbMeasure(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
          >
            {columns.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          <select
            value={kbAgg}
            onChange={(e) => setKbAgg(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
          >
            {AGG_OPTIONS.map((a) => (
              <option key={a} value={a}>{a}</option>
            ))}
          </select>
          <select
            value={kbFmt}
            onChange={(e) => setKbFmt(e.target.value)}
            className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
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
        <div className="space-y-3 rounded-xl border border-sky-300 bg-white p-4 shadow-sm dark:border-sky-400/30 dark:bg-[#0D121F] dark:shadow-none">
          <div className="grid gap-3 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Chart Type (12 Types)</label>
              <select value={vbType} onChange={(e) => setVbType(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                {CHART_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Chart Title</label>
              <input value={vbTitle} onChange={(e) => setVbTitle(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100" />
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">X-Axis / Dimension</label>
              <select value={vbX} onChange={(e) => setVbX(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Y-Axis / Measure</label>
              <select value={vbY} onChange={(e) => setVbY(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                {columns.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Aggregation</label>
              <select value={vbAgg} onChange={(e) => setVbAgg(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                {AGG_OPTIONS.map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Color &amp; Size Field</label>
              <div className="flex gap-1.5">
                <select value={vbColor} onChange={(e) => setVbColor(e.target.value)} className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                  <option value="None">Color: None</option>
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <select value={vbSize} onChange={(e) => setVbSize(e.target.value)} className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 font-mono text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                  <option value="None">Size: None</option>
                  {columns.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Date Granularity</label>
              <select value={vbGran} onChange={(e) => setVbGran(e.target.value)} className="w-full rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                {GRANULARITY_OPTIONS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-[11px] text-slate-600 dark:text-slate-400">Top-N &amp; Width</label>
              <div className="flex gap-1.5">
                <select value={vbTopN} onChange={(e) => setVbTopN(e.target.value)} className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                  {TOP_N_OPTIONS.map((n) => <option key={n} value={n}>{n}</option>)}
                </select>
                <select value={vbWidth} onChange={(e) => setVbWidth(e.target.value as "half" | "full")} className="w-1/2 rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100">
                  <option value="half">Half</option>
                  <option value="full">Full</option>
                </select>
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button onClick={() => setShowChartBuilder(false)} className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-400 dark:hover:bg-white/[0.04]">
              Cancel
            </button>
            <MagneticButton
              onClick={() => {
                const newSpec: ChartSpec = {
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
                  palette: "Cyber Cyan",
                  show_gridlines: true,
                };
                setCharts((prev) => [...prev, newSpec]);
                setWidgetOrder((prev) => [...prev, { kind: "chart", id: newSpec.id }]);
                setShowChartBuilder(false);
              }}
            >
              Add Visual to Canvas
            </MagneticButton>
          </div>
        </div>
      )}

      {/* Image & Media Card Builder */}
      {showImageBuilder && (
        <div className="space-y-3 rounded-xl border border-sky-300 bg-white p-4 shadow-sm dark:border-sky-400/30 dark:bg-[#0D121F] dark:shadow-none">
          <div className="flex items-center justify-between text-xs font-semibold text-sky-600 dark:text-sky-300">
            <span className="flex items-center gap-1.5">
              <ImageIcon className="h-4 w-4" />
              Add Image / Architecture Diagram Card
            </span>
            <button onClick={() => setShowImageBuilder(false)} className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white">
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-3">
            <input
              value={imgTitle}
              onChange={(e) => setImgTitle(e.target.value)}
              placeholder="Card Title (e.g. Company Logo)"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
            />
            <input
              value={imgUrl}
              onChange={(e) => setImgUrl(e.target.value)}
              placeholder="Paste Image URL (https://...) or drop file below"
              className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
            />
            <div className="flex gap-2">
              <input
                value={imgCaption}
                onChange={(e) => setImgCaption(e.target.value)}
                placeholder="Optional caption..."
                className="flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
              />
              <select
                value={imgWidth}
                onChange={(e) => setImgWidth(e.target.value as "half" | "full")}
                className="rounded-lg border border-slate-200 bg-slate-50 px-2 py-2 text-xs text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100"
              >
                <option value="half">Half</option>
                <option value="full">Full</option>
              </select>
            </div>
          </div>

          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith("image/")) {
                readImageFileToCard(file, imgTitle.trim() || undefined, imgCaption.trim(), imgWidth);
                setShowImageBuilder(false);
              }
            }}
            className="flex items-center justify-between rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-3 text-xs text-slate-600 dark:border-white/15 dark:bg-[#06080F] dark:text-slate-400"
          >
            <span className="flex items-center gap-2">
              <UploadCloud className="h-4 w-4 text-sky-400" />
              Drag &amp; drop PNG, JPG, SVG, or WebP here
            </span>
            <div className="flex items-center gap-2">
              <label className="cursor-pointer rounded-md border border-white/15 px-3 py-1 text-slate-200 hover:border-sky-400/50">
                Choose Image File
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      readImageFileToCard(file, imgTitle.trim() || undefined, imgCaption.trim(), imgWidth);
                      setShowImageBuilder(false);
                    }
                  }}
                />
              </label>
              <MagneticButton onClick={addImageCardFromBuilder}>Add Image URL</MagneticButton>
            </div>
          </div>
        </div>
      )}

      {/* Drag-and-Drop Reorderable Hero KPI Row */}
      {(kpis.length > 0 || pinnedKpis.length > 0) && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {kpis.map((spec) => {
            const valObj = kpiResultMap.get(spec.id);
            const isDropTarget = dropKpiId === spec.id && draggedKpiId !== spec.id;
            return (
              <motion.div
                layout
                key={spec.id}
                draggable
                onDragStart={(e) => {
                  setDraggedKpiId(spec.id);
                  const dt = (e as unknown as React.DragEvent).dataTransfer;
                  if (dt) dt.setData("application/x-vektor-kpi", spec.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (draggedKpiId && draggedKpiId !== spec.id) setDropKpiId(spec.id);
                }}
                onDragLeave={() => setDropKpiId(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  handleKpiDrop(spec.id);
                }}
                onDragEnd={() => {
                  setDraggedKpiId(null);
                  setDropKpiId(null);
                }}
                className={`rounded-xl border bg-white p-4 shadow-sm transition-all dark:bg-[#0D121F] dark:shadow-none ${
                  isDropTarget
                    ? "border-sky-400 ring-2 ring-sky-400/50 bg-sky-50 dark:bg-sky-400/5"
                    : "border-slate-200 dark:border-white/[0.08]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    <GripVertical className="h-3.5 w-3.5 cursor-grab text-slate-400 hover:text-sky-500 dark:text-slate-600 dark:hover:text-sky-400" />
                    {spec.title}
                  </span>
                  <button
                    onClick={() => setKpis((prev) => prev.filter((item) => item.id !== spec.id))}
                    className="text-slate-400 hover:text-rose-500 dark:text-slate-600 dark:hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-slate-50">
                  {valObj?.formatted_value ?? "—"}
                </div>
              </motion.div>
            );
          })}

          {pinnedKpis.map((pk) => (
            <div key={pk.id} className="rounded-xl border border-sky-300 bg-white p-4 shadow-sm dark:border-sky-400/25 dark:bg-[#0D121F] dark:shadow-none">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium uppercase tracking-wider text-sky-600 dark:text-sky-400">
                  {pk.title} &bull; Co-Pilot
                </span>
                <button onClick={() => onRemovePinned(pk.id)} className="text-slate-400 hover:text-rose-500 dark:text-slate-600 dark:hover:text-rose-400">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              <div className="mt-2 font-mono text-2xl font-bold text-slate-900 dark:text-slate-50">{pk.value}</div>
              {pk.delta && <div className="mt-1 text-xs text-slate-600 dark:text-slate-400">{pk.delta}</div>}
            </div>
          ))}
        </div>
      )}

      {/* Empty Canvas Prompt (also accepts external image drops) */}
      {resolvedWidgetOrder.length === 0 && kpis.length === 0 && pinnedKpis.length === 0 && (
        <div
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file && file.type.startsWith("image/")) {
              readImageFileToCard(file);
            }
          }}
          className="rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-10 text-center text-sm text-slate-600 dark:border-white/10 dark:bg-[#0D121F]/60 dark:text-slate-400"
        >
          Click <strong className="text-sky-600 dark:text-sky-400">Auto-Generate Starter Dashboard</strong> above, use{" "}
          <strong>+ Add KPI Card</strong> / <strong>+ Add Chart</strong> / <strong>+ Add Image Card</strong>, or drag an image file right onto the grid.
        </div>
      )}

      {/* Unified Drag-and-Drop Dashboard Grid (Charts, Image Cards & Pinned Visuals) */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          if (e.dataTransfer.files?.length > 0) {
            const file = e.dataTransfer.files[0];
            if (file.type.startsWith("image/")) {
              e.preventDefault();
              readImageFileToCard(file);
            }
          }
        }}
        className="grid gap-4 lg:grid-cols-2"
      >
        {resolvedWidgetOrder.map((ref) => {
          const widgetKey = `${ref.kind}:${ref.id}`;
          const isDropTarget = dropWidgetKey === widgetKey && draggedWidgetKey !== widgetKey;

          if (ref.kind === "chart") {
            const spec = charts.find((s) => s.id === ref.id);
            const ch = chartResultMap.get(ref.id);
            if (!spec) return null;
            const isFull = spec.width === "full";
            const styleOpen = editingChartId === spec.id;
            const styledFigure = ch?.figure_json ? applyChartStyle(ch.figure_json, spec) : null;

            return (
              <motion.div
                layout
                key={widgetKey}
                draggable={!styleOpen}
                onDragStart={(e) => {
                  setDraggedWidgetKey(widgetKey);
                  const dt = (e as unknown as React.DragEvent).dataTransfer;
                  if (dt) dt.setData("application/x-vektor-widget", widgetKey);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (draggedWidgetKey && draggedWidgetKey !== widgetKey) setDropWidgetKey(widgetKey);
                }}
                onDragLeave={() => setDropWidgetKey(null)}
                onDrop={(e) => {
                  if (draggedWidgetKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleWidgetDrop(widgetKey);
                  }
                }}
                onDragEnd={() => {
                  setDraggedWidgetKey(null);
                  setDropWidgetKey(null);
                }}
                className={`rounded-xl border bg-white p-4 shadow-sm transition-all dark:bg-[#0D121F] dark:shadow-none ${
                  isFull ? "lg:col-span-2" : ""
                } ${
                  isDropTarget
                    ? "border-sky-400 ring-2 ring-sky-400/50 bg-sky-50 dark:bg-sky-400/5"
                    : "border-slate-200 dark:border-white/[0.08]"
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400 hover:text-sky-500 dark:text-slate-600 dark:hover:text-sky-400" />
                    <div className="min-w-0">
                      <h4 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{spec.title}</h4>
                      <span className="font-mono text-[10px] text-slate-500">
                        {spec.chart_type} &bull; {spec.palette || "Cyber Cyan"}
                      </span>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setEditingChartId(styleOpen ? null : spec.id)}
                      title="Customize Style"
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium transition-colors ${
                        styleOpen
                          ? "bg-sky-100 text-sky-700 dark:bg-sky-400/20 dark:text-sky-300"
                          : "text-slate-600 hover:bg-slate-100 hover:text-sky-600 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-sky-300"
                      }`}
                    >
                      <Palette className="h-3.5 w-3.5" />
                      Style
                    </button>
                    <button
                      onClick={() => {
                        setCharts((prev) => prev.filter((item) => item.id !== spec.id));
                        if (editingChartId === spec.id) setEditingChartId(null);
                      }}
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Inline Chart & Axis Style Customization Drawer */}
                {styleOpen && (
                  <div className="mb-3 space-y-2.5 rounded-lg border border-sky-300 bg-slate-50 p-3 text-xs dark:border-sky-400/30 dark:bg-[#06080F]">
                    <div className="grid gap-2 sm:grid-cols-3">
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-600 dark:text-slate-400">Chart Title</label>
                        <input
                          value={spec.title}
                          onChange={(e) => updateChartSpec(spec.id, { title: e.target.value })}
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-100 dark:focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-600 dark:text-slate-400">X-Axis Title</label>
                        <input
                          value={spec.x_axis_title || ""}
                          onChange={(e) => updateChartSpec(spec.id, { x_axis_title: e.target.value })}
                          placeholder={spec.x_col}
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-100 dark:focus:border-sky-400"
                        />
                      </div>
                      <div>
                        <label className="mb-1 block text-[10px] text-slate-600 dark:text-slate-400">Y-Axis Title</label>
                        <input
                          value={spec.y_axis_title || ""}
                          onChange={(e) => updateChartSpec(spec.id, { y_axis_title: e.target.value })}
                          placeholder={spec.y_col}
                          className="w-full rounded border border-slate-200 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-100 dark:focus:border-sky-400"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[10px] text-slate-600 dark:text-slate-400">Palette:</span>
                        {(Object.keys(PALETTES) as PaletteName[]).map((pal) => (
                          <button
                            key={pal}
                            type="button"
                            onClick={() => updateChartSpec(spec.id, { palette: pal })}
                            className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                              (spec.palette || "Cyber Cyan") === pal
                                ? "border-sky-400 bg-sky-50 text-sky-700 dark:bg-sky-400/15 dark:text-sky-200"
                                : "border-slate-200 bg-white text-slate-600 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-400"
                            }`}
                          >
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: PALETTES[pal][0] }}
                            />
                            {pal}
                          </button>
                        ))}
                      </div>

                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 text-[11px] text-slate-700 dark:text-slate-300">
                          <input
                            type="checkbox"
                            checked={spec.show_gridlines !== false}
                            onChange={(e) => updateChartSpec(spec.id, { show_gridlines: e.target.checked })}
                            className="accent-sky-500 dark:accent-sky-400"
                          />
                          Gridlines
                        </label>
                        <select
                          value={spec.width}
                          onChange={(e) => updateChartSpec(spec.id, { width: e.target.value as "half" | "full" })}
                          className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-800 dark:border-white/10 dark:bg-[#0D121F] dark:text-slate-200"
                        >
                          <option value="half">Half Width</option>
                          <option value="full">Full Width</option>
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {styledFigure ? (
                  <PlotlyChart figure={styledFigure} height={320} />
                ) : ch?.table_records ? (
                  <div className="max-h-72 overflow-auto">
                    <table className="w-full text-left font-mono text-xs">
                      <thead className="border-b border-slate-200 text-slate-600 dark:border-white/[0.08] dark:text-slate-400">
                        <tr>
                          {Object.keys(ch.table_records[0] || {}).map((k) => (
                            <th key={k} className="py-2 pr-3">{k}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 text-slate-800 dark:divide-white/[0.05] dark:text-slate-200">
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
                ) : loading ? (
                  <div className="space-y-2 py-4">
                    <SkeletonShimmerBar className="h-56 w-full" />
                  </div>
                ) : (
                  <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                    No data matches current filters.
                  </p>
                )}
              </motion.div>
            );
          }

          if (ref.kind === "image") {
            const card = imageCards.find((im) => im.id === ref.id);
            if (!card) return null;
            const isFull = card.width === "full";
            return (
              <motion.div
                layout
                key={widgetKey}
                draggable
                onDragStart={(e) => {
                  setDraggedWidgetKey(widgetKey);
                  const dt = (e as unknown as React.DragEvent).dataTransfer;
                  if (dt) dt.setData("application/x-vektor-widget", widgetKey);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (draggedWidgetKey && draggedWidgetKey !== widgetKey) setDropWidgetKey(widgetKey);
                }}
                onDragLeave={() => setDropWidgetKey(null)}
                onDrop={(e) => {
                  if (draggedWidgetKey) {
                    e.preventDefault();
                    e.stopPropagation();
                    handleWidgetDrop(widgetKey);
                  }
                }}
                onDragEnd={() => {
                  setDraggedWidgetKey(null);
                  setDropWidgetKey(null);
                }}
                className={`rounded-xl border bg-white p-4 shadow-sm transition-all dark:bg-[#0D121F] dark:shadow-none ${
                  isFull ? "lg:col-span-2" : ""
                } ${
                  isDropTarget
                    ? "border-sky-400 ring-2 ring-sky-400/50 bg-sky-50 dark:bg-sky-400/5"
                    : "border-slate-200 dark:border-white/[0.08]"
                }`}
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-2">
                    <GripVertical className="h-4 w-4 shrink-0 cursor-grab text-slate-400 hover:text-sky-500 dark:text-slate-600 dark:hover:text-sky-400" />
                    <div className="min-w-0">
                      <h4 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{card.title}</h4>
                      {card.caption && (
                        <p className="truncate text-[11px] text-slate-600 dark:text-slate-400">{card.caption}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() =>
                        setImageCards((prev) =>
                          prev.map((im) =>
                            im.id === card.id
                              ? { ...im, width: im.width === "full" ? "half" : "full" }
                              : im
                          )
                        )
                      }
                      title="Toggle Half/Full Width"
                      className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-sky-600 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-sky-300"
                    >
                      {isFull ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    </button>
                    <button
                      onClick={() =>
                        setImageCards((prev) => prev.filter((im) => im.id !== card.id))
                      }
                      className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                <div className="flex max-h-80 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-50 p-2 dark:border-white/[0.06] dark:bg-[#06080F]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={card.image_url}
                    alt={card.title}
                    className="max-h-72 w-auto rounded object-contain"
                  />
                </div>
              </motion.div>
            );
          }

          // Pinned Co-Pilot Chart
          const pc = pinnedCharts.find((p) => p.id === ref.id);
          if (!pc) return null;
          return (
            <motion.div
              layout
              key={widgetKey}
              draggable
              onDragStart={(e) => {
                setDraggedWidgetKey(widgetKey);
                const dt = (e as unknown as React.DragEvent).dataTransfer;
                if (dt) dt.setData("application/x-vektor-widget", widgetKey);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (draggedWidgetKey && draggedWidgetKey !== widgetKey) setDropWidgetKey(widgetKey);
              }}
              onDragLeave={() => setDropWidgetKey(null)}
              onDrop={(e) => {
                if (draggedWidgetKey) {
                  e.preventDefault();
                  e.stopPropagation();
                  handleWidgetDrop(widgetKey);
                }
              }}
              onDragEnd={() => {
                setDraggedWidgetKey(null);
                setDropWidgetKey(null);
              }}
              className={`rounded-xl border bg-white p-4 shadow-sm transition-all dark:bg-[#0D121F] dark:shadow-none ${
                isDropTarget
                  ? "border-sky-400 ring-2 ring-sky-400/50 bg-sky-50 dark:bg-sky-400/5"
                  : "border-sky-300 dark:border-sky-400/25"
              }`}
            >
              <div className="mb-2 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GripVertical className="h-4 w-4 cursor-grab text-slate-400 hover:text-sky-500 dark:text-slate-600 dark:hover:text-sky-400" />
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{pc.title}</h4>
                    <span className="font-mono text-[10px] text-sky-600 dark:text-sky-400">
                      Pinned from Co-Pilot &bull; {pc.pinnedAt}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => onRemovePinned(pc.id)}
                  className="rounded p-1 text-slate-400 hover:bg-rose-500/15 hover:text-rose-500 dark:text-slate-500 dark:hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {pc.figure_json && <PlotlyChart figure={pc.figure_json} height={320} />}
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}
