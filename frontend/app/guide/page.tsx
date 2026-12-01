"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight, CheckCircle2, Database, Layers, SlidersHorizontal, Sparkles } from "lucide-react";
import { TopGlassNavbar } from "@/components/ui/FloatingDockNav";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { SpotlightCard } from "@/components/ui/SpotlightCard";

const REGION_METRICS: Record<string, { sales: string; profit: string; margin: string; orders: number }> = {
  All: { sales: "$1,581,721", profit: "$296,920", margin: "18.8%", orders: 720 },
  "North America": { sales: "$643,507", profit: "$114,935", margin: "17.9%", orders: 298 },
  Europe: { sales: "$496,394", profit: "$99,369", margin: "20.0%", orders: 215 },
  "Asia Pacific": { sales: "$441,820", profit: "$82,616", margin: "18.7%", orders: 207 },
};

export default function InteractiveGuidePage() {
  const [silverPromoted, setSilverPromoted] = useState(false);
  const [selectedRegion, setSelectedRegion] = useState("All");

  const activeMetric = REGION_METRICS[selectedRegion] || REGION_METRICS.All;

  return (
    <div className="min-h-screen bg-[#06080F] text-[#F8FAFC]">
      <TopGlassNavbar activeSection="guide" />

      <main className="mx-auto max-w-5xl px-6 pt-32 pb-24">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="mb-14"
        >
          <span className="font-mono text-xs uppercase tracking-widest text-sky-400">
            Interactive Product Guide
          </span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-50 sm:text-5xl">
            From raw files to live intelligence in 4 steps.
          </h1>
          <p className="mt-4 max-w-2xl text-base text-slate-400">
            Explore how Vektor Studio processes data across Bronze, Silver, and Gold layers before
            powering Co-Pilot conversations and slicer-driven dashboards.
          </p>
        </motion.div>

        <div className="space-y-8">
          {/* Step 1 */}
          <SpotlightCard className="p-6">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-xl">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-amber-400">
                  <Database className="h-4 w-4" /> STEP 01 &bull; INGEST TO BRONZE
                </div>
                <h2 className="mt-2 text-xl font-bold text-slate-50">
                  Upload CSV, JSON, Parquet, or Excel — or seed Enterprise Demo data
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Every uploaded file is automatically registered in your isolated DuckDB workspace
                  inside the <code className="text-amber-300">bronze</code> schema with ingestion
                  timestamps and source tracking.
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06080F] px-4 py-3 font-mono text-xs text-slate-300">
                <div>POST /api/datasets/upload</div>
                <div className="mt-1 text-emerald-400">→ bronze.enterprise_orders_raw (720 rows)</div>
              </div>
            </div>
          </SpotlightCard>

          {/* Step 2 Interactive Medallion Promotion */}
          <SpotlightCard className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="max-w-xl">
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-sky-400">
                  <Layers className="h-4 w-4" /> STEP 02 &bull; PROMOTE BRONZE → SILVER → GOLD
                </div>
                <h2 className="mt-2 text-xl font-bold text-slate-50">
                  One-click quality audit, imputation &amp; Gold aggregation
                </h2>
                <p className="mt-2 text-sm text-slate-400">
                  Try clicking the simulated promotion toggle to see how Silver cleansing repairs
                  missing values and flags IQR outliers before materializing Gold marts.
                </p>
              </div>
              <MagneticButton
                variant={silverPromoted ? "secondary" : "primary"}
                onClick={() => setSilverPromoted((prev) => !prev)}
              >
                {silverPromoted ? (
                  <>
                    <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                    Promoted to Silver &amp; Gold
                  </>
                ) : (
                  "Simulate Silver Promotion"
                )}
              </MagneticButton>
            </div>

            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <div className="rounded-lg border border-amber-400/25 bg-[#06080F] p-3.5">
                <div className="font-mono text-[11px] text-amber-400">BRONZE</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">Quality Score: 92.4%</div>
                <div className="mt-1 text-xs text-slate-500">11 missing cells, 3 duplicates</div>
              </div>
              <div
                className={`rounded-lg border p-3.5 transition-all ${
                  silverPromoted
                    ? "border-sky-400/50 bg-sky-400/5"
                    : "border-white/[0.06] bg-[#06080F]/50 opacity-55"
                }`}
              >
                <div className="font-mono text-[11px] text-sky-400">SILVER</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">
                  {silverPromoted ? "Quality Score: 100.0%" : "Pending Promotion"}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  {silverPromoted ? "0 duplicates • IQR outliers flagged" : "Click Simulate above"}
                </div>
              </div>
              <div
                className={`rounded-lg border p-3.5 transition-all ${
                  silverPromoted
                    ? "border-emerald-400/50 bg-emerald-400/5"
                    : "border-white/[0.06] bg-[#06080F]/50 opacity-55"
                }`}
              >
                <div className="font-mono text-[11px] text-emerald-400">GOLD</div>
                <div className="mt-1 text-sm font-semibold text-slate-100">
                  {silverPromoted ? "enterprise_regional_kpis" : "Waiting for Silver"}
                </div>
                <div className="mt-1 text-xs text-slate-400">
                  {silverPromoted ? "Star-schema KPI mart ready" : "Aggregated views"}
                </div>
              </div>
            </div>
          </SpotlightCard>

          {/* Step 3 */}
          <SpotlightCard className="p-6">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold text-sky-400">
              <Sparkles className="h-4 w-4" /> STEP 03 &bull; QUERY WITH VEKTOR CO-PILOT
            </div>
            <h2 className="mt-2 text-xl font-bold text-slate-50">
              Natural language → DuckDB SQL + AST-verified Python + Plotly
            </h2>
            <p className="mt-2 text-sm text-slate-400">
              Vektor Co-Pilot never guesses numbers. Every KPI card, chart, and narrative bullet is
              grounded directly in executed DuckDB queries and sandboxed Python traces.
            </p>
          </SpotlightCard>

          {/* Step 4 Interactive Slicer Simulation */}
          <SpotlightCard className="p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2 font-mono text-xs font-semibold text-emerald-400">
                  <SlidersHorizontal className="h-4 w-4" /> STEP 04 &bull; LIVE PULSE SLICER SIMULATION
                </div>
                <h2 className="mt-2 text-xl font-bold text-slate-50">
                  Real-time cross-filtering across KPIs &amp; 12 chart types
                </h2>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {Object.keys(REGION_METRICS).map((reg) => (
                  <button
                    key={reg}
                    onClick={() => setSelectedRegion(reg)}
                    className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                      selectedRegion === reg
                        ? "border-sky-400 bg-sky-400/15 text-sky-300"
                        : "border-white/10 bg-[#06080F] text-slate-400 hover:text-white"
                    }`}
                  >
                    {reg}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-5 grid gap-4 sm:grid-cols-4">
              <div className="rounded-lg border border-white/[0.08] bg-[#06080F] p-3.5">
                <div className="text-[11px] uppercase text-slate-400">Total Revenue</div>
                <div className="mt-1 font-mono text-xl font-bold text-slate-50">{activeMetric.sales}</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06080F] p-3.5">
                <div className="text-[11px] uppercase text-slate-400">Net Profit</div>
                <div className="mt-1 font-mono text-xl font-bold text-emerald-400">{activeMetric.profit}</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06080F] p-3.5">
                <div className="text-[11px] uppercase text-slate-400">Profit Margin</div>
                <div className="mt-1 font-mono text-xl font-bold text-sky-400">{activeMetric.margin}</div>
              </div>
              <div className="rounded-lg border border-white/[0.08] bg-[#06080F] p-3.5">
                <div className="text-[11px] uppercase text-slate-400">Orders</div>
                <div className="mt-1 font-mono text-xl font-bold text-slate-50">{activeMetric.orders}</div>
              </div>
            </div>
          </SpotlightCard>
        </div>

        <div className="mt-12 flex justify-center">
          <Link href="/studio">
            <MagneticButton className="px-7 py-3 text-sm">
              Launch Vektor Studio Now
              <ArrowRight className="h-4 w-4" />
            </MagneticButton>
          </Link>
        </div>
      </main>
    </div>
  );
}
