"use client";

import React, { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  Database,
  Landmark,
  Layers,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  UploadCloud,
} from "lucide-react";
import { SpotlightCard } from "@/components/ui/SpotlightCard";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { StaggerItem, StaggerReveal } from "@/components/ui/StaggerReveal";

interface StageNode {
  id: string;
  label: string;
  sublabel: string;
  icon: React.ReactNode;
  accentHex: string;
  accentLightHex: string;
  metrics: { label: string; value: string }[];
  description: string;
}

const PIPELINE_STAGES: StageNode[] = [
  {
    id: "ingest",
    label: "Raw Ingestion",
    sublabel: "CSV / JSON / Parquet / XLSX",
    icon: <UploadCloud className="h-4 w-4" />,
    accentHex: "#94A3B8",
    accentLightHex: "#475569",
    metrics: [
      { label: "Formats", value: "CSV, XLSX, Parquet, JSON" },
      { label: "Backing", value: "Supabase Storage" },
    ],
    description:
      "Multi-format streams land intact in tenant-isolated Storage buckets and stream directly into DuckDB.",
  },
  {
    id: "bronze",
    label: "Bronze Layer",
    sublabel: "bronze.*_raw",
    icon: <Database className="h-4 w-4" />,
    accentHex: "#F59E0B",
    accentLightHex: "#D97706",
    metrics: [
      { label: "Audit Score", value: "92.4%" },
      { label: "Guarantee", value: "Immutable Lineage" },
    ],
    description:
      "Preserves exact source fidelity with automatic column typing, ingestion timestamps, and zero silent mutation.",
  },
  {
    id: "silver",
    label: "Silver Layer",
    sublabel: "silver.*_clean",
    icon: <Layers className="h-4 w-4" />,
    accentHex: "#38BDF8",
    accentLightHex: "#0284C7",
    metrics: [
      { label: "Audit Score", value: "99.8%" },
      { label: "Rules", value: "Dedupe · Median/Mode · IQR" },
    ],
    description:
      "Applies smart auto-recommended cleaning, date casting, outlier flagging, and deterministic replayable transforms.",
  },
  {
    id: "gold",
    label: "Gold Layer",
    sublabel: "gold.*_mart",
    icon: <Sparkles className="h-4 w-4" />,
    accentHex: "#818CF8",
    accentLightHex: "#4F46E5",
    metrics: [
      { label: "Schema", value: "Star & Aggregate" },
      { label: "Latency", value: "< 12ms DuckDB" },
    ],
    description:
      "Materializes domain-curated SQL marts, custom analytical layers, and normalized feature tables ready for downstream apps.",
  },
  {
    id: "insights",
    label: "AI & Live Pulse",
    sublabel: "Co-Pilot + BI + AutoML",
    icon: <BarChart3 className="h-4 w-4" />,
    accentHex: "#10B981",
    accentLightHex: "#059669",
    metrics: [
      { label: "Charts", value: "12 Interactive Plotly" },
      { label: "Safety", value: "AST Sandboxed REPL" },
    ],
    description:
      "Powers zero-hallucination Co-Pilot SQL/Python threads, slicer-driven BI boards, and scikit-learn AutoML pipelines.",
  },
];

const INDUSTRY_BLUEPRINTS = [
  {
    id: "fintech",
    title: "FinTech Risk",
    tag: "Fraud & Credit",
    icon: <Landmark className="h-4 w-4 text-sky-400" />,
    metric: "1.4M tx/sec scan",
    tables: ["bronze.ledger_events", "silver.risk_scored", "gold.exposure_marts"],
    summary:
      "Detect anomalous velocity spikes with 1.5x IQR isolation rules and materialize daily capital-adequacy KPIs.",
  },
  {
    id: "saas",
    title: "SaaS Revenue Ops",
    tag: "ARR & Cohorts",
    icon: <TrendingUp className="h-4 w-4 text-indigo-400" />,
    metric: "Net Retention 118%",
    tables: ["bronze.stripe_invoices", "silver.mrr_movements", "gold.cohort_ltv"],
    summary:
      "Normalize billing webhooks into clean expansion/churn movements and forecast Q4 ARR via Model Foundry.",
  },
  {
    id: "retail",
    title: "Omnichannel Retail",
    tag: "Basket & Margin",
    icon: <ShoppingBag className="h-4 w-4 text-emerald-400" />,
    metric: "12 Regional KPIs",
    tables: ["bronze.pos_orders", "silver.margin_clean", "gold.channel_mix"],
    summary:
      "Reconcile e-commerce and store POS SKUs into unified silver tables and slice discount sensitivity live.",
  },
  {
    id: "supply",
    title: "Supply Chain",
    tag: "Lead Time SLA",
    icon: <Boxes className="h-4 w-4 text-amber-400" />,
    metric: "99.2% On-Time Audit",
    tables: ["bronze.carrier_scans", "silver.route_sla", "gold.bottleneck_index"],
    summary:
      "Orchestrate multi-stage Flow Engine DAGs to flag delayed distribution hubs before downstream stockouts.",
  },
];

export function MedallionPipelineVisualizer() {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";
  const [activeStageId, setActiveStageId] = useState<string>("silver");

  const activeStage =
    PIPELINE_STAGES.find((s) => s.id === activeStageId) || PIPELINE_STAGES[2];

  const trackStroke = isDark ? "rgba(255,255,255,0.10)" : "rgba(15,23,42,0.12)";
  const packetPrimary = isDark ? "#38BDF8" : "#0284C7";
  const packetSecondary = isDark ? "#818CF8" : "#4F46E5";

  return (
    <section id="pipeline" className="mx-auto max-w-6xl px-6 py-20">
      <RevealOnScroll className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div className="max-w-2xl">
          <span className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
            Live Medallion Architecture
          </span>
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            Watch raw streams crystallize into governed intelligence.
          </h2>
        </div>
        <p className="max-w-sm text-xs leading-relaxed text-[var(--text-secondary)]">
          Click any stage below to inspect lineage rules, DuckDB quality enforcement, and automated
          downstream synchronization.
        </p>
      </RevealOnScroll>

      {/* Animated SVG + Interactive Node Flow Stage */}
      <RevealOnScroll delay={0.08}>
        <div className="vektor-card relative overflow-hidden rounded-2xl p-6 md:p-8">
        {/* Desktop Animated Connector SVG behind the 5 cards */}
        <div className="pointer-events-none absolute inset-x-10 top-[68px] hidden h-12 lg:block">
          <svg
            viewBox="0 0 1000 60"
            preserveAspectRatio="none"
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M 40 30 C 160 30, 180 30, 270 30 C 360 30, 390 30, 500 30 C 610 30, 640 30, 730 30 C 820 30, 860 30, 960 30"
              fill="none"
              stroke={trackStroke}
              strokeWidth="2.5"
              strokeDasharray="6 6"
            />
            <motion.path
              d="M 40 30 L 960 30"
              fill="none"
              stroke={`url(#medallion-packet-grad)`}
              strokeWidth="3"
              strokeLinecap="round"
              strokeDasharray="48 180"
              initial={{ strokeDashoffset: 228 }}
              animate={{ strokeDashoffset: 0 }}
              transition={{ duration: 2.6, repeat: Infinity, ease: "linear" }}
            />
            <defs>
              <linearGradient id="medallion-packet-grad" x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor={packetPrimary} stopOpacity="0" />
                <stop offset="50%" stopColor={packetPrimary} stopOpacity="1" />
                <stop offset="100%" stopColor={packetSecondary} stopOpacity="0.9" />
              </linearGradient>
            </defs>
          </svg>
        </div>

        {/* 5 Interactive Pipeline Nodes */}
        <div className="relative z-10 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          {PIPELINE_STAGES.map((stage, idx) => {
            const isSelected = stage.id === activeStageId;
            const nodeColor = isDark ? stage.accentHex : stage.accentLightHex;
            return (
              <motion.button
                key={stage.id}
                type="button"
                onClick={() => setActiveStageId(stage.id)}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                className="relative flex flex-col items-start rounded-xl border p-4 text-left transition-all"
                style={{
                  backgroundColor: isSelected ? "var(--bg-elevated)" : "var(--bg-canvas)",
                  borderColor: isSelected ? nodeColor : "var(--border-subtle)",
                  boxShadow: isSelected
                    ? `0 0 0 1px ${nodeColor}35, var(--shadow-card)`
                    : undefined,
                }}
              >
                <div className="flex w-full items-center justify-between">
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-lg border"
                    style={{
                      color: nodeColor,
                      borderColor: `${nodeColor}45`,
                      backgroundColor: `${nodeColor}14`,
                    }}
                  >
                    {stage.icon}
                  </span>
                  <span className="font-mono text-[10px] font-semibold text-[var(--text-muted)]">
                    0{idx + 1}
                  </span>
                </div>

                <div className="mt-3 text-sm font-semibold text-[var(--text-primary)]">
                  {stage.label}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-[var(--text-secondary)]">
                  {stage.sublabel}
                </div>
              </motion.button>
            );
          })}
        </div>

        {/* Selected Stage Inspector Bar */}
        <motion.div
          key={activeStage.id}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
          className="mt-5 flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-5 py-4"
        >
          <div className="max-w-2xl">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: isDark ? activeStage.accentHex : activeStage.accentLightHex,
                }}
              />
              {activeStage.label} Specification
            </div>
            <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
              {activeStage.description}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            {activeStage.metrics.map((m) => (
              <div
                key={m.label}
                className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2"
              >
                <div className="text-[10px] uppercase tracking-wider text-[var(--text-muted)]">
                  {m.label}
                </div>
                <div className="mt-0.5 font-mono text-xs font-semibold text-[var(--text-primary)]">
                  {m.value}
                </div>
              </div>
            ))}
          </div>
        </motion.div>
        </div>
      </RevealOnScroll>

      {/* Real-World Industry Blueprint Cards */}
      <StaggerReveal className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {INDUSTRY_BLUEPRINTS.map((bp) => (
          <StaggerItem key={bp.id} className="h-full">
            <SpotlightCard className="flex h-full flex-col justify-between p-5">
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
                    {bp.icon}
                  </span>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-mono text-[10px] font-medium text-[var(--text-secondary)]">
                    {bp.tag}
                  </span>
                </div>
                <h3 className="mt-4 text-base font-bold text-[var(--text-primary)]">{bp.title}</h3>
                <div className="mt-1 font-mono text-[11px] font-semibold text-[var(--accent-primary)]">
                  {bp.metric}
                </div>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {bp.summary}
                </p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {bp.tables.map((t) => (
                    <span
                      key={t}
                      className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]"
                    >
                      {t}
                    </span>
                  ))}
                </div>
              </div>
              <Link
                href="/studio"
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] transition-transform hover:translate-x-0.5"
              >
                Open in Studio <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </SpotlightCard>
          </StaggerItem>
        ))}
      </StaggerReveal>
    </section>
  );
}
