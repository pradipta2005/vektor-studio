"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Layers,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Terminal,
} from "lucide-react";
import { TopGlassNavbar } from "@/components/ui/FloatingDockNav";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { StaggerItem, StaggerReveal } from "@/components/ui/StaggerReveal";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { ScrollProgressBar } from "@/components/ui/ScrollProgressBar";

const REGION_METRICS: Record<
  string,
  { sales: string; profit: string; margin: string; orders: number; sharePct: number }
> = {
  All: { sales: "$1,581,721", profit: "$296,920", margin: "18.8%", orders: 720, sharePct: 100 },
  "North America": {
    sales: "$643,507",
    profit: "$114,935",
    margin: "17.9%",
    orders: 298,
    sharePct: 41,
  },
  Europe: { sales: "$496,394", profit: "$99,369", margin: "20.0%", orders: 215, sharePct: 31 },
  "Asia Pacific": {
    sales: "$441,820",
    profit: "$82,616",
    margin: "18.7%",
    orders: 207,
    sharePct: 28,
  },
};

export default function InteractiveGuidePage() {
  const [silverPromoted, setSilverPromoted] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("All");
  const [copilotStep, setCopilotStep] = useState<"sql" | "python">("sql");

  const activeMetric = REGION_METRICS[selectedRegion] || REGION_METRICS.All;

  return (
    <div className="dot-grid min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <ScrollProgressBar />
      <TopGlassNavbar activeSection="guide" />

      <main className="mx-auto max-w-5xl px-6 pt-32 pb-24">
        <div className="mb-14">
          <motion.span
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0, ease: [0.22, 1, 0.36, 1] }}
            className="inline-block font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]"
          >
            Interactive Product Guide
          </motion.span>
          <motion.h1
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
            className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-5xl"
          >
            From raw files to live intelligence in 4 steps.
          </motion.h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
            className="mt-4 max-w-2xl text-base text-[var(--text-secondary)]"
          >
            Explore how DataFjord processes data across Bronze, Silver, and Gold strata before
            powering Co-Pilot conversations and slicer-driven dashboards.
          </motion.p>
        </div>

        <StaggerReveal className="space-y-8">
          {/* Step 1 */}
          <StaggerItem>
            <SpotlightCard className="p-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl">
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold text-amber-600 dark:text-amber-400">
                    <Database className="h-4 w-4" /> STEP 01 &bull; INGEST TO BRONZE
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-[var(--text-primary)]">
                    Upload CSV, JSON, Parquet, or Excel — or seed Enterprise Demo data
                  </h2>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    Every uploaded file lands safely in Supabase Storage and registers inside your
                    isolated DuckDB workspace under{" "}
                    <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-xs text-amber-600 dark:text-amber-300">
                      bronze
                    </code>{" "}
                    for automatic cold-restart re-hydration.
                  </p>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 font-mono text-xs text-[var(--text-secondary)]">
                  <div>POST /api/datasets/upload</div>
                  <div className="mt-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    → bronze.enterprise_orders_raw (720 rows)
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </StaggerItem>

          {/* Step 2 Interactive Medallion Promotion */}
          <StaggerItem>
            <SpotlightCard className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-xl">
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--accent-primary)]">
                    <Layers className="h-4 w-4" /> STEP 02 &bull; PROMOTE BRONZE → SILVER → GOLD
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-[var(--text-primary)]">
                    One-click quality audit, imputation &amp; Gold aggregation
                  </h2>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    Try clicking the simulated promotion toggle to watch Silver cleansing repair
                    missing values and flag IQR outliers before materializing Gold marts.
                  </p>
                </div>
                <MagneticButton
                  variant={silverPromoted ? "secondary" : "primary"}
                  onClick={() => setSilverPromoted((prev) => !prev)}
                >
                  {silverPromoted ? (
                    <>
                      <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                      Promoted to Silver &amp; Gold
                    </>
                  ) : (
                    "Simulate Silver Promotion"
                  )}
                </MagneticButton>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-xl border border-amber-500/30 bg-[var(--bg-canvas)] p-4">
                  <div className="font-mono text-[11px] font-semibold text-amber-600 dark:text-amber-400">
                    BRONZE
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    Quality Score: 92.4%
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-muted)]">
                    11 missing cells, 3 duplicates
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-4 transition-all duration-300 ${
                    silverPromoted
                      ? "border-[var(--accent-primary)]/50 bg-[var(--accent-primary)]/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] opacity-60"
                  }`}
                >
                  <div className="font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
                    SILVER
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {silverPromoted ? "Quality Score: 100.0%" : "Pending Promotion"}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    {silverPromoted ? "0 duplicates • IQR outliers flagged" : "Click Simulate above"}
                  </div>
                </div>
                <div
                  className={`rounded-xl border p-4 transition-all duration-300 ${
                    silverPromoted
                      ? "border-emerald-500/50 bg-emerald-500/10"
                      : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] opacity-60"
                  }`}
                >
                  <div className="font-mono text-[11px] font-semibold text-emerald-600 dark:text-emerald-400">
                    GOLD
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[var(--text-primary)]">
                    {silverPromoted ? "enterprise_regional_kpis" : "Waiting for Silver"}
                  </div>
                  <div className="mt-1 text-xs text-[var(--text-secondary)]">
                    {silverPromoted ? "Star-schema KPI mart ready" : "Aggregated views"}
                  </div>
                </div>
              </div>
            </SpotlightCard>
          </StaggerItem>

          {/* Step 3 Interactive Co-Pilot Trace Preview */}
          <StaggerItem>
            <SpotlightCard className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="max-w-xl">
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold text-[var(--accent-secondary)]">
                    <Sparkles className="h-4 w-4" /> STEP 03 &bull; QUERY WITH DATAFJORD CO-PILOT
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-[var(--text-primary)]">
                    Natural language → DuckDB SQL + AST-verified Python + Plotly
                  </h2>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    Inspect the underlying execution trace behind every Co-Pilot response — never
                    unverified LLM math.
                  </p>
                </div>

                <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
                  {(["sql", "python"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => setCopilotStep(tab)}
                      className={`rounded-md px-3 py-1 font-mono text-xs font-medium uppercase transition-colors ${
                        copilotStep === tab
                          ? "bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]"
                          : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {tab} Trace
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[var(--accent-primary)]">
                    <Terminal className="h-3.5 w-3.5" />
                    {copilotStep === "sql" ? "DuckDB Execution Plan" : "AST-Guarded Python REPL"}
                  </span>
                  <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                    <ShieldCheck className="h-3.5 w-3.5" /> Verified Safe
                  </span>
                </div>
                <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
                  {copilotStep === "sql"
                    ? `SELECT region, COUNT(*) AS orders, ROUND(SUM(sales), 2) AS total_sales
FROM silver.enterprise_orders_clean
WHERE _is_outlier = FALSE
GROUP BY region ORDER BY total_sales DESC;`
                    : `fig = px.bar(df, x="region", y="total_sales", color="region",
             title="Net Sales by Region (Outliers Excluded)")
fig.update_layout(showlegend=False)`}
                </pre>
              </div>
            </SpotlightCard>
          </StaggerItem>

          {/* Step 4 Interactive Slicer Simulation */}
          <StaggerItem>
            <SpotlightCard className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                    <SlidersHorizontal className="h-4 w-4" /> STEP 04 &bull; LIVE PULSE SLICER
                    SIMULATION
                  </div>
                  <h2 className="mt-2 text-xl font-bold text-[var(--text-primary)]">
                    Real-time cross-filtering across KPIs &amp; 12 chart types
                  </h2>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {Object.keys(REGION_METRICS).map((reg) => (
                    <button
                      key={reg}
                      type="button"
                      onClick={() => setSelectedRegion(reg)}
                      className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                        selectedRegion === reg
                          ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]"
                          : "border-[var(--border-subtle)] bg-[var(--bg-canvas)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {reg}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5 grid gap-4 sm:grid-cols-4">
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[11px] uppercase text-[var(--text-muted)]">Total Revenue</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">
                    {activeMetric.sales}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[11px] uppercase text-[var(--text-muted)]">Net Profit</div>
                  <div className="mt-1 font-mono text-xl font-bold text-emerald-600 dark:text-emerald-400">
                    {activeMetric.profit}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[11px] uppercase text-[var(--text-muted)]">Profit Margin</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[var(--accent-primary)]">
                    {activeMetric.margin}
                  </div>
                </div>
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
                  <div className="text-[11px] uppercase text-[var(--text-muted)]">Orders</div>
                  <div className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">
                    {activeMetric.orders}
                  </div>
                </div>
              </div>

              <div className="mt-4">
                <div className="mb-1.5 flex items-center justify-between font-mono text-[11px] text-[var(--text-muted)]">
                  <span>Selected Segment Weight</span>
                  <span>{activeMetric.sharePct}% of global volume</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-elevated)]">
                  <motion.div
                    initial={false}
                    animate={{ width: `${activeMetric.sharePct}%` }}
                    transition={{ type: "spring", stiffness: 280, damping: 28 }}
                    className="h-full rounded-full bg-gradient-to-r from-[var(--accent-primary)] to-[var(--accent-secondary)]"
                  />
                </div>
              </div>
            </SpotlightCard>
          </StaggerItem>
        </StaggerReveal>

        <RevealOnScroll delay={0.1} className="mt-12 flex justify-center">
          <Link href="/studio">
            <MagneticButton className="px-7 py-3 text-sm">
              Launch DataFjord Now
              <ArrowRight className="h-4 w-4" />
            </MagneticButton>
          </Link>
        </RevealOnScroll>
      </main>
    </div>
  );
}
