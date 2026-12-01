"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  ArrowRight,
  BarChart3,
  BookOpen,
  Code2,
  Database,
  FlaskConical,
  GitBranch,
  Layers,
  ShieldCheck,
  Sparkles,
  Terminal,
} from "lucide-react";
import { TopGlassNavbar } from "@/components/ui/FloatingDockNav";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { StaggerItem, StaggerReveal } from "@/components/ui/StaggerReveal";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { VektorLogo } from "@/components/ui/VektorLogo";

type PreviewTab = "lakehouse" | "copilot" | "pulse";

export default function LandingPage() {
  const [mousePos, setMousePos] = useState({ x: 50, y: 20 });
  const [activeTab, setActiveTab] = useState<PreviewTab>("lakehouse");

  const handleHeroMouse = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  return (
    <div className="min-h-screen bg-[#06080F] text-[#F8FAFC]">
      <TopGlassNavbar />

      {/* Interactive Kinetic Hero */}
      <section
        onMouseMove={handleHeroMouse}
        className="dot-grid relative overflow-hidden pt-32 pb-20 md:pt-40 md:pb-28"
      >
        {/* Mouse-reactive ambient aurora glow */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: `radial-gradient(640px circle at ${mousePos.x}% ${mousePos.y}%, rgba(56, 189, 248, 0.14), transparent 55%), radial-gradient(480px circle at ${100 - mousePos.x}% ${mousePos.y + 15}%, rgba(245, 158, 11, 0.08), transparent 55%)`,
          }}
        />

        <div className="relative z-10 mx-auto max-w-6xl px-6">
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto max-w-3xl text-center"
          >
            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-sky-400/25 bg-sky-400/10 px-3.5 py-1 text-xs font-medium text-sky-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              DuckDB Medallion Lakehouse &bull; LangGraph ReAct Engine
            </div>

            <h1 className="text-4xl font-extrabold tracking-tight text-slate-50 sm:text-6xl sm:leading-[1.08]">
              Where Raw Data{" "}
              <span className="bg-gradient-to-r from-[#38BDF8] via-sky-200 to-[#F59E0B] bg-clip-text text-transparent">
                Thinks, Cleans &amp; Visualizes
              </span>{" "}
              Itself
            </h1>

            <p className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-slate-400 sm:text-lg">
              Ingest messy CSV, JSON, Parquet, or Excel files into isolated DuckDB workspaces,
              automate Bronze → Silver → Gold cleansing, query with a zero-hallucination AI Co-Pilot,
              and ship interactive BI boards in minutes.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link href="/studio">
                <MagneticButton className="px-6 py-3 text-sm">
                  Start Free Workspace
                  <ArrowRight className="h-4 w-4" />
                </MagneticButton>
              </Link>
              <Link href="/guide">
                <MagneticButton variant="secondary" className="px-6 py-3 text-sm">
                  <BookOpen className="h-4 w-4 text-sky-400" />
                  Explore Interactive Guide
                </MagneticButton>
              </Link>
            </div>
          </motion.div>

          {/* Interactive Live Bento Preview Widget */}
          <motion.div
            initial={{ opacity: 0, y: 28 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.65, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
            className="mx-auto mt-14 max-w-5xl"
          >
            <div className="glass-surface overflow-hidden rounded-2xl shadow-[0_24px_80px_rgba(0,0,0,0.65)]">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/70" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/70" />
                  <span className="ml-2 font-mono text-xs text-slate-400">
                    vektor-studio / live-preview
                  </span>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-white/[0.08] bg-[#06080F]/70 p-1">
                  {(
                    [
                      { id: "lakehouse", label: "Medallion Lakehouse" },
                      { id: "copilot", label: "AI Co-Pilot" },
                      { id: "pulse", label: "Live Pulse BI" },
                    ] as const
                  ).map((tab) => {
                    const isAct = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                          isAct ? "text-slate-50" : "text-slate-400 hover:text-slate-200"
                        }`}
                      >
                        {isAct && (
                          <motion.span
                            layoutId="hero-preview-pill"
                            transition={{ type: "spring", stiffness: 380, damping: 30 }}
                            className="absolute inset-0 rounded-md border border-sky-400/30 bg-sky-400/15"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="min-h-[260px] p-6">
                <AnimatePresence mode="wait">
                  {activeTab === "lakehouse" && (
                    <motion.div
                      key="lakehouse"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.25 }}
                      className="grid gap-4 md:grid-cols-3"
                    >
                      {[
                        {
                          stage: "BRONZE",
                          color: "border-amber-500/40 text-amber-400",
                          table: "bronze.enterprise_orders_raw",
                          rows: 720,
                          note: "Immutable raw ingestion + timestamps",
                        },
                        {
                          stage: "SILVER",
                          color: "border-sky-400/40 text-sky-400",
                          table: "silver.enterprise_orders_clean",
                          rows: 720,
                          note: "Nulls imputed • IQR outliers flagged (99.8%)",
                        },
                        {
                          stage: "GOLD",
                          color: "border-emerald-400/40 text-emerald-400",
                          table: "gold.enterprise_regional_kpis",
                          rows: 12,
                          note: "Star-schema KPI mart ready for BI",
                        },
                      ].map((item) => (
                        <div
                          key={item.stage}
                          className="rounded-xl border border-white/[0.08] bg-[#06080F]/80 p-4"
                        >
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${item.color}`}
                          >
                            {item.stage}
                          </span>
                          <p className="mt-3 font-mono text-xs font-medium text-slate-200">
                            {item.table}
                          </p>
                          <p className="mt-2 font-mono text-2xl font-bold text-slate-50">
                            <AnimatedCounter value={item.rows} />{" "}
                            <span className="text-xs font-normal text-slate-500">rows</span>
                          </p>
                          <p className="mt-2 text-xs text-slate-400">{item.note}</p>
                        </div>
                      ))}
                    </motion.div>
                  )}

                  {activeTab === "copilot" && (
                    <motion.div
                      key="copilot"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.25 }}
                      className="grid gap-4 md:grid-cols-2"
                    >
                      <div className="rounded-xl border border-white/[0.08] bg-[#06080F]/85 p-4">
                        <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
                          <Terminal className="h-3.5 w-3.5" />
                          Verified DuckDB SQL + AST Python
                        </div>
                        <pre className="mt-3 overflow-x-auto font-mono text-xs leading-relaxed text-slate-300">
{`SELECT Region, ROUND(SUM(Sales), 2) AS revenue,
       ROUND(SUM(Profit), 2) AS profit
FROM silver.enterprise_orders_clean
GROUP BY Region ORDER BY revenue DESC;`}
                        </pre>
                        <div className="mt-3 flex items-center gap-2 text-[11px] text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          AST Guardrail Passed &bull; Zero Hallucination Verified
                        </div>
                      </div>
                      <div className="rounded-xl border border-white/[0.08] bg-[#06080F]/85 p-4">
                        <div className="text-xs font-semibold text-slate-300">
                          Executive Brief Output
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <div className="rounded-lg border border-white/[0.06] bg-[#0D121F] p-3">
                            <div className="text-[10px] uppercase text-slate-400">Top Region</div>
                            <div className="mt-1 font-mono text-lg font-bold text-slate-50">
                              North America
                            </div>
                          </div>
                          <div className="rounded-lg border border-white/[0.06] bg-[#0D121F] p-3">
                            <div className="text-[10px] uppercase text-slate-400">Net Margin</div>
                            <div className="mt-1 font-mono text-lg font-bold text-emerald-400">
                              18.9%
                            </div>
                          </div>
                        </div>
                        <p className="mt-3 text-xs leading-relaxed text-slate-400">
                          North America contributes 41.2% of total net sales. Outliers flagged in
                          high-discount orders can be pinned to Live Pulse in one click.
                        </p>
                      </div>
                    </motion.div>
                  )}

                  {activeTab === "pulse" && (
                    <motion.div
                      key="pulse"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.25 }}
                      className="space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/[0.08] bg-[#06080F]/80 px-4 py-2 text-xs text-slate-400">
                        <span>Global Slicers: Region = All &bull; Category = Cloud Hardware, Software</span>
                        <span className="font-mono text-sky-400">12 Chart Types Live</span>
                      </div>
                      <div className="grid gap-3 md:grid-cols-4">
                        {[
                          { label: "Total Revenue", val: 1581721, prefix: "$" },
                          { label: "Net Profit", val: 296920, prefix: "$" },
                          { label: "Orders Analyzed", val: 720, prefix: "" },
                          { label: "Data Completeness", val: 99.8, suffix: "%", decimals: 1 },
                        ].map((k) => (
                          <div
                            key={k.label}
                            className="rounded-xl border border-white/[0.08] bg-[#06080F]/80 p-3.5"
                          >
                            <div className="text-[10px] uppercase tracking-wider text-slate-400">
                              {k.label}
                            </div>
                            <div className="mt-1 font-mono text-xl font-bold text-slate-50">
                              <AnimatedCounter
                                value={k.val}
                                prefix={k.prefix}
                                suffix={k.suffix}
                                decimals={k.decimals || 0}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Asymmetric Bento Feature Grid */}
      <section id="capabilities" className="mx-auto max-w-6xl px-6 py-20">
        <div className="mb-12 max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-widest text-sky-400">
            6 Integrated Workspaces
          </span>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-50 sm:text-4xl">
            Everything from raw ingestion to AutoML in one cohesive OS.
          </h2>
        </div>

        <StaggerReveal className="grid gap-5 md:grid-cols-6">
          <StaggerItem className="md:col-span-3">
            <SpotlightCard className="h-full p-6">
              <div className="flex items-center justify-between">
                <div className="rounded-lg border border-amber-400/25 bg-amber-400/10 p-2.5 text-amber-400">
                  <Database className="h-5 w-5" />
                </div>
                <span className="font-mono text-[11px] text-slate-500">Bronze → Silver → Gold</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-slate-50">Data Vault</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Multi-format ingestion (CSV, JSON, Parquet, Excel) into isolated per-tenant DuckDB
                schemas with automated deduplication, imputation, IQR outlier flagging, and column lineage.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-3">
            <SpotlightCard className="h-full p-6">
              <div className="flex items-center justify-between">
                <div className="rounded-lg border border-sky-400/25 bg-sky-400/10 p-2.5 text-sky-400">
                  <Sparkles className="h-5 w-5" />
                </div>
                <span className="font-mono text-[11px] text-slate-500">LangGraph ReAct</span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-slate-50">Vektor Co-Pilot</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">
                Conversational analyst equipped with DuckDB Text-to-SQL and an AST-guarded Python
                REPL. Inspect every executed query, self-correcting trace, and pin charts in one click.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-2">
            <SpotlightCard className="h-full p-6">
              <div className="w-fit rounded-lg border border-sky-400/25 bg-sky-400/10 p-2.5 text-sky-400">
                <Code2 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-50">Compute Canvas</h3>
              <p className="mt-2 text-sm text-slate-400">
                Hex-style polyglot notebook mixing Python, SQL, Markdown, and AI Prompt cells with
                shared kernel variables and `.ipynb` / `.py` export.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-2">
            <SpotlightCard className="h-full p-6">
              <div className="w-fit rounded-lg border border-emerald-400/25 bg-emerald-400/10 p-2.5 text-emerald-400">
                <BarChart3 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-50">Live Pulse BI</h3>
              <p className="mt-2 text-sm text-slate-400">
                Self-service BI studio with global slicers, custom KPI builders, 12 interactive Plotly
                visual types, and one-click starter boards.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-2">
            <SpotlightCard className="h-full p-6">
              <div className="w-fit rounded-lg border border-amber-400/25 bg-amber-400/10 p-2.5 text-amber-400">
                <FlaskConical className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-slate-50">Model Foundry</h3>
              <p className="mt-2 text-sm text-slate-400">
                Automated Scikit-learn regression &amp; classification training, feature importance
                drivers, and persistent experiment tracking.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-6">
            <SpotlightCard className="p-6">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2.5">
                    <GitBranch className="h-5 w-5 text-sky-400" />
                    <h3 className="text-lg font-semibold text-slate-50">Flow Engine</h3>
                    <span className="rounded-md border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">
                      Visual DAG Orchestrator
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-slate-400">
                    Chain Bronze verification, Silver cleansing, Gold SQL materialization, and
                    automated anomaly threshold alerts with full DuckDB run logs.
                  </p>
                </div>
                <Link href="/studio">
                  <MagneticButton variant="secondary" className="shrink-0">
                    Open Flow Engine
                    <ArrowRight className="h-4 w-4" />
                  </MagneticButton>
                </Link>
              </div>
            </SpotlightCard>
          </StaggerItem>
        </StaggerReveal>
      </section>

      {/* Architecture Overview */}
      <section id="architecture" className="border-t border-white/[0.08] bg-[#090D16]/70 py-20">
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-10 md:grid-cols-2 md:items-center">
            <div>
              <span className="font-mono text-xs uppercase tracking-widest text-sky-400">
                Multi-Tenant Security &amp; Isolation
              </span>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-slate-50">
                Built for deterministic analytics, never LLM guesswork.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-slate-400">
                Every user session operates inside an isolated DuckDB workspace paired with
                Row-Level Security in Supabase PostgreSQL. All AI-generated Python runs through static
                AST parsing to block filesystem, OS, and network escapes.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link href="/studio">
                  <MagneticButton>
                    Launch Studio Free
                    <ArrowRight className="h-4 w-4" />
                  </MagneticButton>
                </Link>
                <Link href="/login">
                  <MagneticButton variant="secondary">Cloud Auth &amp; Workspaces</MagneticButton>
                </Link>
              </div>
            </div>

            <div className="space-y-3">
              {[
                {
                  icon: <Layers className="h-4 w-4 text-amber-400" />,
                  title: "Per-Tenant DuckDB Lakehouse",
                  desc: "Isolated workspace files with Bronze, Silver, Gold, and Meta schemas.",
                },
                {
                  icon: <ShieldCheck className="h-4 w-4 text-emerald-400" />,
                  title: "Static AST Python Sandbox",
                  desc: "Blocks os, sys, subprocess, open(), eval(), and dunder escapes before execution.",
                },
                {
                  icon: <Activity className="h-4 w-4 text-sky-400" />,
                  title: "Vektor Smart Model Router",
                  desc: "Zero-config low-latency OpenRouter & Gemini model routing managed automatically on the backend.",
                },
              ].map((item) => (
                <div
                  key={item.title}
                  className="glass-surface flex items-start gap-3.5 rounded-xl p-4"
                >
                  <div className="mt-0.5 rounded-lg border border-white/[0.08] bg-[#06080F] p-2">
                    {item.icon}
                  </div>
                  <div>
                    <h4 className="text-sm font-semibold text-slate-100">{item.title}</h4>
                    <p className="mt-1 text-xs text-slate-400">{item.desc}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      <footer className="border-t border-white/[0.08] py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-slate-500">
          <div className="flex items-center gap-2">
            <VektorLogo className="h-5 w-5" />
            <span className="font-semibold text-slate-300">Vektor Studio</span>
            <span>&bull; Autonomous Data &amp; Intelligence Workbench</span>
          </div>
          <div className="flex items-center gap-5">
            <Link href="/guide" className="hover:text-slate-200">
              Interactive Guide
            </Link>
            <Link href="/login" className="hover:text-slate-200">
              Sign In
            </Link>
            <Link href="/studio" className="text-sky-400 hover:text-sky-300">
              Open Workbench
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
