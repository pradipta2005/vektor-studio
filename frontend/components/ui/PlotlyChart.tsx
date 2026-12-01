"use client";

import React, { useMemo } from "react";
import dynamic from "next/dynamic";
import { useTheme } from "next-themes";

const Plot = dynamic(() => import("react-plotly.js"), {
  ssr: false,
  loading: () => (
    <div className="skeleton-shimmer flex h-64 w-full items-center justify-center rounded-lg border border-[var(--border-subtle)] text-xs text-[var(--text-muted)]">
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
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";

  const { adaptedData, mergedLayout } = useMemo(() => {
    const rawLayout = (figure.layout || {}) as Record<string, unknown>;
    const rawX = (rawLayout.xaxis || {}) as Record<string, unknown>;
    const rawY = (rawLayout.yaxis || {}) as Record<string, unknown>;
    const rawLegend = (rawLayout.legend || {}) as Record<string, unknown>;
    const rawTitle = rawLayout.title;

    const primaryText = isDark ? "#E2E8F0" : "#0F172A";
    const secondaryText = isDark ? "#94A3B8" : "#475569";
    const gridColor = isDark ? "rgba(255, 255, 255, 0.07)" : "rgba(15, 23, 42, 0.08)";
    const zeroLineColor = isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(15, 23, 42, 0.16)";

    const normalizedTitle =
      typeof rawTitle === "string"
        ? { text: rawTitle, font: { color: primaryText, size: 14 } }
        : rawTitle && typeof rawTitle === "object"
        ? {
            ...(rawTitle as Record<string, unknown>),
            font: {
              ...(((rawTitle as Record<string, unknown>).font as Record<string, unknown>) || {}),
              color: primaryText,
            },
          }
        : undefined;

    const restLayout = { ...rawLayout };
    delete restLayout.template;

    const nextLayout: Record<string, unknown> = {
      ...restLayout,
      ...(normalizedTitle ? { title: normalizedTitle } : {}),
      autosize: true,
      height,
      paper_bgcolor: "rgba(0, 0, 0, 0)",
      plot_bgcolor: "rgba(0, 0, 0, 0)",
      font: {
        family: "Inter, system-ui, sans-serif",
        color: primaryText,
        size: 12,
      },
      legend: {
        ...rawLegend,
        bgcolor: "rgba(0, 0, 0, 0)",
        font: {
          ...((rawLegend.font as Record<string, unknown>) || {}),
          color: secondaryText,
          size: 11,
        },
      },
      hoverlabel: {
        bgcolor: isDark ? "#0B101D" : "#FFFFFF",
        bordercolor: isDark ? "rgba(56, 189, 248, 0.4)" : "rgba(2, 132, 199, 0.35)",
        font: {
          family: "Inter, system-ui, sans-serif",
          color: primaryText,
          size: 12,
        },
      },
      xaxis: {
        ...rawX,
        gridcolor: gridColor,
        zerolinecolor: zeroLineColor,
        linecolor: gridColor,
        tickfont: {
          ...((rawX.tickfont as Record<string, unknown>) || {}),
          color: secondaryText,
          size: 11,
        },
        title:
          typeof rawX.title === "string"
            ? { text: rawX.title, font: { color: secondaryText, size: 12 } }
            : rawX.title && typeof rawX.title === "object"
            ? {
                ...(rawX.title as Record<string, unknown>),
                font: {
                  ...(((rawX.title as Record<string, unknown>).font as Record<string, unknown>) || {}),
                  color: secondaryText,
                },
              }
            : rawX.title,
      },
      yaxis: {
        ...rawY,
        gridcolor: gridColor,
        zerolinecolor: zeroLineColor,
        linecolor: gridColor,
        tickfont: {
          ...((rawY.tickfont as Record<string, unknown>) || {}),
          color: secondaryText,
          size: 11,
        },
        title:
          typeof rawY.title === "string"
            ? { text: rawY.title, font: { color: secondaryText, size: 12 } }
            : rawY.title && typeof rawY.title === "object"
            ? {
                ...(rawY.title as Record<string, unknown>),
                font: {
                  ...(((rawY.title as Record<string, unknown>).font as Record<string, unknown>) || {}),
                  color: secondaryText,
                },
              }
            : rawY.title,
      },
      margin: (rawLayout.margin as Record<string, unknown>) || { l: 46, r: 24, t: 46, b: 42 },
    };

    const nextData = (figure.data || []).map((trace) => {
      const traceType = String(trace.type || "");
      if (traceType === "indicator") {
        const numberSpec = (trace.number as Record<string, unknown>) || {};
        const gaugeSpec = (trace.gauge as Record<string, unknown>) || {};
        return {
          ...trace,
          number: {
            ...numberSpec,
            font: { ...((numberSpec.font as Record<string, unknown>) || {}), color: primaryText },
          },
          gauge: {
            ...gaugeSpec,
            bgcolor: isDark ? "rgba(255,255,255,0.04)" : "rgba(15,23,42,0.05)",
            bordercolor: gridColor,
          },
        };
      }
      if (traceType === "pie" || traceType === "treemap" || traceType === "sunburst") {
        return {
          ...trace,
          insidetextfont: {
            ...((trace.insidetextfont as Record<string, unknown>) || {}),
          },
          outsidetextfont: {
            ...((trace.outsidetextfont as Record<string, unknown>) || {}),
            color: primaryText,
          },
        };
      }
      return trace;
    });

    return { adaptedData: nextData, mergedLayout: nextLayout };
  }, [figure, height, isDark]);

  return (
    <div className="w-full overflow-hidden rounded-lg">
      <Plot
        data={adaptedData as never}
        layout={mergedLayout as never}
        config={{ responsive: true, displaylogo: false }}
        style={{ width: "100%", height: `${height}px` }}
        useResizeHandler
      />
    </div>
  );
}
