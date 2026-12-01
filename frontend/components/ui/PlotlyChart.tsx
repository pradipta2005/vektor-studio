"use client";

import React from "react";
import dynamic from "next/dynamic";

const Plot = dynamic(() => import("react-plotly.js"), {
  ssr: false,
  loading: () => (
    <div className="flex h-64 w-full items-center justify-center rounded-lg border border-white/[0.06] bg-[#06080F]/60 text-xs text-slate-500">
      Rendering interactive Plotly canvas...
    </div>
  ),
});

interface PlotlyChartProps {
  figure: {
    data: Record<string, unknown>[];
    layout?: Record<string, unknown>;
  };
  height?: number;
}

export function PlotlyChart({ figure, height = 340 }: PlotlyChartProps) {
  const mergedLayout: Record<string, unknown> = {
    ...(figure.layout || {}),
    autosize: true,
    height,
    paper_bgcolor: "rgba(13, 18, 31, 0)",
    plot_bgcolor: "rgba(6, 8, 15, 0.55)",
    font: {
      family: "Inter, system-ui, sans-serif",
      color: "#CBD5E1",
      size: 12,
    },
    margin: { l: 44, r: 24, t: 46, b: 40 },
  };

  return (
    <div className="w-full overflow-hidden rounded-lg">
      <Plot
        data={figure.data as never}
        layout={mergedLayout as never}
        config={{ responsive: true, displaylogo: false }}
        style={{ width: "100%", height: `${height}px` }}
        useResizeHandler
      />
    </div>
  );
}
