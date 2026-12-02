"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { useTheme } from "next-themes";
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
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { ScrollProgressBar } from "@/components/ui/ScrollProgressBar";
import { AnimatedCounter } from "@/components/ui/AnimatedCounter";
import { QuarryLogo } from "@/components/ui/QuarryLogo";
import { MedallionPipelineVisualizer } from "@/components/landing/MedallionPipelineVisualizer";
import { QuarryTrustShowcase } from "@/components/landing/QuarryTrustShowcase";

type PreviewTab = "lakehouse" | "copilot" | "pulse";

const SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL || "https://vektor-studio-lemon.vercel.app";

const SOFTWARE_APPLICATION_JSONLD = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Quarry",
  applicationCategory: "BusinessApplication",
  operatingSystem: "Web",
  url: SITE_URL,
  description:
    "Autonomous Data Lakehouse & AI Analytics Workbench powered by isolated DuckDB Medallion pipelines, AST-guarded SQL & Python notebooks, Live Pulse BI boards, and AutoML.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "USD",
  },
};

export default function LandingPage() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";
  const [mousePos, setMousePos] = useState({ x: 50, y: 20 });
  const [activeTab, setActiveTab] = useState<PreviewTab>("lakehouse");

  const handleHeroMouse = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setMousePos({ x, y });
  };

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <ScrollProgressBar />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(SOFTWARE_APPLICATION_JSONLD),
        }}
      />
      <TopGlassNavbar />

      {/* Editorial Kinetic Hero */}
      <section
        onMouseMove={handleHeroMouse}
        className="dot-grid relative overflow-hidden pt-32 pb-20 md:pt-40 md:pb-24"
      >
        {/* Theme-adaptive radial ambient spotlight */}
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-500"
          style={{
            background: isDark
              ? `radial-gradient(680px circle at ${mousePos.x}% ${mousePos.y}%, rgba(56, 189, 248, 0.14), transparent 55%), radial-gradient(500px circle at ${100 - mousePos.x}% ${mousePos.y + 16}%, rgba(129, 140, 248, 0.10), transparent 55%)`
              : `radial-gradient(680px circle at ${mousePos.x}% ${mousePos.y}%, rgba(2, 132, 199, 0.10), transparent 58%), radial-gradient(520px circle at ${100 - mousePos.x}% ${mousePos.y + 16}%, rgba(79, 70, 229, 0.08), transparent 58%)`,
          }}
        />

        <div className="relative z-10 mx-auto max-w-6xl px-6">
          <div className="mx-auto max-w-3xl text-center">
            <motion.div
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0, ease: [0.22, 1, 0.36, 1] }}
              className="mb-6 inline-flex items-center gap-2 rounded-full border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-3.5 py-1 text-xs font-medium text-[var(--accent-primary)]"
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Quarry &bull; Precision Data Lakehouse &amp; Autonomous Analytics Workbench
            </motion.div>

            <motion.h1
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="text-4xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-6xl sm:leading-[1.06]"
            >
              Where Raw Data{" "}
              <span className="bg-gradient-to-r from-[#0284C7] via-[#4F46E5] to-[#F59E0B] bg-clip-text text-transparent dark:from-[#38BDF8] dark:via-[#818CF8] dark:to-[#FBBF24]">
                Thinks, Cleans &amp; Visualizes
              </span>{" "}
              Itself
            </motion.h1>

            <motion.p
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className="mx-auto mt-6 max-w-2xl text-base leading-relaxed text-[var(--text-secondary)] sm:text-lg"
            >
              Ingest CSV, JSON, Parquet, or Excel into project-isolated DuckDB workspaces backed by
              Supabase persistence, automate Bronze → Silver → Gold transforms, and ship executive BI
              boards in minutes.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.24, ease: [0.22, 1, 0.36, 1] }}
              className="mt-8 flex flex-wrap items-center justify-center gap-3.5"
            >
              <Link href="/studio">
                <MagneticButton className="px-6 py-3 text-sm">
                  Start Free Workspace
                  <ArrowRight className="h-4 w-4" />
                </MagneticButton>
              </Link>
              <Link href="/guide">
                <MagneticButton variant="secondary" className="px-6 py-3 text-sm">
                  <BookOpen className="h-4 w-4 text-[var(--accent-primary)]" />
                  Explore Interactive Guide
                </MagneticButton>
              </Link>
            </motion.div>
          </div>

          {/* Interactive Live Studio Preview Stage */}
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="relative mx-auto mt-14 max-w-5xl"
          >
            {/* Subtle Ambient Floating Glow */}
            <motion.div
              aria-hidden="true"
              animate={{ y: [-6, 6, -6], opacity: [0.42, 0.68, 0.42] }}
              transition={{ duration: 7, repeat: Infinity, ease: "easeInOut" }}
              className="pointer-events-none absolute -inset-6 -z-10 rounded-[28px] bg-gradient-to-r from-amber-500/15 via-cyan-500/20 to-indigo-500/15 blur-2xl"
            />
            <div className="glass-surface overflow-hidden rounded-2xl">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-5 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500/75" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500/75" />
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-500/75" />
                  <span className="ml-2 font-mono text-xs text-[var(--text-muted)]">
                    quarry / live-preview-stage
                  </span>
                </div>

                <div className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-1">
                  {(
                    [
                      { id: "lakehouse", label: "Medallion Lineage" },
                      { id: "copilot", label: "AI Co-Pilot" },
                      { id: "pulse", label: "Live Pulse BI" },
                    ] as const
                  ).map((tab) => {
                    const isAct = activeTab === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveTab(tab.id)}
                        className={`relative rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                          isAct
                            ? "text-[var(--text-primary)]"
                            : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {isAct && (
                          <motion.span
                            layoutId="hero-preview-pill"
                            transition={{ type: "spring", stiffness: 400, damping: 30 }}
                            className="absolute inset-0 rounded-md border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="min-h-[268px] p-6">
                <AnimatePresence mode="wait">
                  {activeTab === "lakehouse" && (
                    <motion.div
                      key="lakehouse"
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -10 }}
                      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                      className="grid gap-4 md:grid-cols-3"
                    >
                      {[
                        {
                          stage: "BRONZE",
                          color: "border-amber-500/40 text-amber-500 dark:text-amber-400",
                          table: "bronze.enterprise_orders_raw",
                          rows: 720,
                          note: "Immutable Storage backup + DuckDB ingest",
                        },
                        {
                          stage: "SILVER",
                          color: "border-sky-500/40 text-sky-600 dark:text-sky-400",
                          table: "silver.enterprise_orders_clean",
                          rows: 720,
                          note: "Nulls imputed • IQR outliers flagged (99.8%)",
                        },
                        {
                          stage: "GOLD",
                          color: "border-indigo-500/40 text-indigo-600 dark:text-indigo-400",
                          table: "gold.enterprise_regional_kpis",
                          rows: 12,
                          note: "Star-schema KPI mart ready for BI",
                        },
                      ].map((item) => (
                        <div
                          key={item.stage}
                          className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4"
                        >
                          <span
                            className={`inline-block rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold ${item.color}`}
                          >
                            {item.stage}
                          </span>
                          <p className="mt-3 font-mono text-xs font-medium text-[var(--text-primary)]">
                            {item.table}
                          </p>
                          <p className="mt-2 font-mono text-2xl font-bold text-[var(--text-primary)]">
                            <AnimatedCounter value={item.rows} />{" "}
                            <span className="text-xs font-normal text-[var(--text-muted)]">
                              rows
                            </span>
                          </p>
                          <p className="mt-2 text-xs text-[var(--text-secondary)]">{item.note}</p>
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
                      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                      className="grid gap-4 md:grid-cols-2"
                    >
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                        <div className="flex items-center gap-2 text-xs font-semibold text-[var(--accent-primary)]">
                          <Terminal className="h-3.5 w-3.5" />
                          Verified DuckDB SQL + AST Python
                        </div>
                        <pre className="mt-3 overflow-x-auto font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
{`SELECT Region, ROUND(SUM(Sales), 2) AS revenue,
       ROUND(SUM(Profit), 2) AS profit
FROM silver.enterprise_orders_clean
GROUP BY Region ORDER BY revenue DESC;`}
                        </pre>
                        <div className="mt-3 flex items-center gap-2 text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          <ShieldCheck className="h-3.5 w-3.5" />
                          AST Guardrail Passed &bull; Zero Hallucination Verified
                        </div>
                      </div>
                      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
                        <div className="text-xs font-semibold text-[var(--text-primary)]">
                          Executive Brief Output
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-3">
                          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                            <div className="text-[10px] uppercase text-[var(--text-muted)]">
                              Top Region
                            </div>
                            <div className="mt-1 font-mono text-lg font-bold text-[var(--text-primary)]">
                              North America
                            </div>
                          </div>
                          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                            <div className="text-[10px] uppercase text-[var(--text-muted)]">
                              Net Margin
                            </div>
                            <div className="mt-1 font-mono text-lg font-bold text-emerald-600 dark:text-emerald-400">
                              18.9%
                            </div>
                          </div>
                        </div>
                        <p className="mt-3 text-xs leading-relaxed text-[var(--text-secondary)]">
                          Every Co-Pilot thread persists cleanly inside Supabase PostgreSQL so you can
                          resume prior queries and pinned visuals on return.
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
                      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
                      className="space-y-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs text-[var(--text-secondary)]">
                        <span>Global Slicers: Region = All &bull; Category = Cloud Hardware, Software</span>
                        <span className="font-mono font-semibold text-[var(--accent-primary)]">
                          12 Theme-Reactive Plotly Charts
                        </span>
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
                            className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
                          >
                            <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                              {k.label}
                            </div>
                            <div className="mt-1 font-mono text-xl font-bold text-[var(--text-primary)]">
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

      {/* Ecosystem Stack Strip, Interactive Use Cases & Builder's Manifesto */}
      <QuarryTrustShowcase />

      {/* Animated Medallion Data-Flow Visualizer + Industry Blueprints */}
      <MedallionPipelineVisualizer />

      {/* Asymmetric Bento Feature Grid */}
      <section id="capabilities" className="mx-auto max-w-6xl px-6 py-20">
        <RevealOnScroll className="mb-12 max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
            7 Integrated Modules
          </span>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Everything from raw ingestion to AutoML in one cohesive OS.
          </h2>
        </RevealOnScroll>

        <StaggerReveal className="grid gap-5 md:grid-cols-6">
          <StaggerItem className="md:col-span-3">
            <SpotlightCard className="h-full p-6">
              <div className="flex items-center justify-between">
                <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5 text-amber-600 dark:text-amber-400">
                  <Database className="h-5 w-5" />
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Bronze → Silver → Gold + Custom
                </span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">Data Vault</h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Multi-format ingestion into isolated per-project DuckDB schemas backed by Supabase
                Storage re-hydration, smart recommended transforms, and cascading lineage deletion.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-3">
            <SpotlightCard className="h-full p-6">
              <div className="flex items-center justify-between">
                <div className="rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 p-2.5 text-[var(--accent-primary)]">
                  <Sparkles className="h-5 w-5" />
                </div>
                <span className="font-mono text-[11px] text-[var(--text-muted)]">
                  Persistent Co-Pilot
                </span>
              </div>
              <h3 className="mt-4 text-lg font-semibold text-[var(--text-primary)]">
                Quarry Co-Pilot
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-[var(--text-secondary)]">
                Conversational analyst equipped with DuckDB Text-to-SQL and an AST-guarded Python
                REPL. Resume any conversation with its full KPI, SQL, and Plotly trace history.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-2">
            <SpotlightCard className="h-full p-6">
              <div className="w-fit rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 p-2.5 text-[var(--accent-primary)]">
                <Code2 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Compute Canvas
              </h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Polyglot notebook mixing Python, SQL, Markdown, and AI cells with shared kernel state,
                Supabase save/load, and `.ipynb` / `.py` export.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-2">
            <SpotlightCard className="h-full p-6">
              <div className="w-fit rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-2.5 text-emerald-600 dark:text-emerald-400">
                <BarChart3 className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Live Pulse BI
              </h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Self-service BI studio with global slicers, custom KPI builders, 12 theme-reactive
                Plotly visual types, and persistent dashboards.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-2">
            <SpotlightCard className="h-full p-6">
              <div className="w-fit rounded-lg border border-indigo-500/30 bg-indigo-500/10 p-2.5 text-indigo-600 dark:text-indigo-400">
                <FlaskConical className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-base font-semibold text-[var(--text-primary)]">
                Model Foundry
              </h3>
              <p className="mt-2 text-sm text-[var(--text-secondary)]">
                Automated Scikit-learn regression &amp; classification training, feature importance
                drivers, and Supabase-persisted experiment tracking.
              </p>
            </SpotlightCard>
          </StaggerItem>

          <StaggerItem className="md:col-span-6">
            <SpotlightCard className="p-6">
              <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
                <div className="max-w-2xl">
                  <div className="flex items-center gap-2.5">
                    <GitBranch className="h-5 w-5 text-[var(--accent-primary)]" />
                    <h3 className="text-lg font-semibold text-[var(--text-primary)]">Flow Engine</h3>
                    <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-[10px] font-medium text-emerald-600 dark:text-emerald-300">
                      Visual DAG Orchestrator
                    </span>
                  </div>
                  <p className="mt-2 text-sm text-[var(--text-secondary)]">
                    Chain Bronze verification, Silver cleansing, Gold SQL materialization, and
                    automated anomaly threshold alerts with full DuckDB &amp; Supabase run logs.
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
      <section
        id="architecture"
        className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20"
      >
        <div className="mx-auto max-w-6xl px-6">
          <div className="grid gap-10 md:grid-cols-2 md:items-center">
            <RevealOnScroll>
              <span className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
                Multi-Tenant Security &amp; Isolation
              </span>
              <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text-primary)]">
                Built for deterministic analytics, never LLM guesswork.
              </h2>
              <p className="mt-4 text-sm leading-relaxed text-[var(--text-secondary)]">
                Every user project operates inside an isolated DuckDB workspace paired with
                Row-Level Security in Supabase PostgreSQL and encrypted Storage buckets. All
                AI-generated Python passes static AST verification first.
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
            </RevealOnScroll>

            <StaggerReveal className="space-y-3">
              {[
                {
                  icon: <Layers className="h-4 w-4 text-amber-500" />,
                  title: "Per-Project DuckDB + Storage Hydration",
                  desc: "Automatic cold-restart recovery re-ingests Bronze CSVs and replays Silver/Gold chains.",
                },
                {
                  icon: <ShieldCheck className="h-4 w-4 text-emerald-500" />,
                  title: "Static AST Python Sandbox",
                  desc: "Blocks os, sys, subprocess, open(), eval(), and dunder escapes before execution.",
                },
                {
                  icon: <Activity className="h-4 w-4 text-[var(--accent-primary)]" />,
                  title: "Quarry Smart Model Router",
                  desc: "Automatic low-latency OpenRouter & Gemini routing configured securely server-side.",
                },
              ].map((item) => (
                <StaggerItem key={item.title}>
                  <div className="glass-surface flex items-start gap-3.5 rounded-xl p-4 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--accent-primary)]/40">
                    <div className="mt-0.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-2">
                      {item.icon}
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-[var(--text-primary)]">
                        {item.title}
                      </h4>
                      <p className="mt-1 text-xs text-[var(--text-secondary)]">{item.desc}</p>
                    </div>
                  </div>
                </StaggerItem>
              ))}
            </StaggerReveal>
          </div>
        </div>
      </section>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 text-xs text-[var(--text-muted)]">
          <div className="flex items-center gap-2">
            <QuarryLogo className="h-6 w-6" />
            <span className="font-semibold text-[var(--text-primary)]">Quarry</span>
            <span>&bull; Precision Data Lakehouse &amp; Autonomous Analytics Workbench</span>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <Link href="/guide" className="hover:text-[var(--text-primary)]">
              Guide
            </Link>
            <Link href="/security" className="hover:text-[var(--text-primary)]">
              Security
            </Link>
            <Link href="/privacy" className="hover:text-[var(--text-primary)]">
              Privacy Policy
            </Link>
            <Link href="/terms" className="hover:text-[var(--text-primary)]">
              Terms
            </Link>
            <Link href="/login" className="hover:text-[var(--text-primary)]">
              Sign In
            </Link>
            <Link href="/studio" className="font-semibold text-[var(--accent-primary)] hover:underline">
              Open Workbench
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
