"use client";

import React, { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { RevealOnScroll } from "@/components/ui/RevealOnScroll";
import { StaggerItem, StaggerReveal } from "@/components/ui/StaggerReveal";
import {
  ArrowRight,
  Boxes,
  CheckCircle2,
  Database,
  Landmark,
  Lock,
  Quote,
  ShieldCheck,
  Terminal,
  TrendingUp,
} from "lucide-react";

const STACK_PARTNERS = [
  {
    name: "DuckDB",
    role: "In-Process OLAP",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
        <circle cx="10" cy="12" r="7" />
        <rect x="16" y="10" width="5" height="4" rx="2" />
      </svg>
    ),
  },
  {
    name: "Supabase",
    role: "Postgres & RLS",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
        <path d="M13.5 2L4 13.5h7.5L10.5 22 20 10.5h-7.5L13.5 2z" />
      </svg>
    ),
  },
  {
    name: "OpenRouter",
    role: "Smart Model Router",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="6" cy="12" r="2.5" />
        <circle cx="18" cy="6" r="2.5" />
        <circle cx="18" cy="18" r="2.5" />
        <path d="M8.5 11L15.5 7M8.5 13L15.5 17" />
      </svg>
    ),
  },
  {
    name: "Python",
    role: "AST-Guarded REPL",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
        <path d="M9 5h5a3 3 0 0 1 3 3v3H8a3 3 0 0 0-3 3v3" strokeLinecap="round" />
        <path d="M15 19h-5a3 3 0 0 1-3-3v-3h9a3 3 0 0 0 3-3V7" strokeLinecap="round" />
      </svg>
    ),
  },
  {
    name: "Plotly",
    role: "Interactive Visuals",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4 fill-current" aria-hidden="true">
        <rect x="4" y="13" width="3.5" height="7" rx="1" />
        <rect x="10.25" y="7" width="3.5" height="13" rx="1" />
        <rect x="16.5" y="4" width="3.5" height="16" rx="1" />
      </svg>
    ),
  },
  {
    name: "Next.js",
    role: "App Router Edge",
    icon: (
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M9 15V9l7.5 9.5" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M15 9v4" strokeLinecap="round" />
      </svg>
    ),
  },
];

type UseCaseKey = "fintech" | "saas" | "supply";

interface UseCaseSpec {
  id: UseCaseKey;
  label: string;
  team: string;
  icon: React.ReactNode;
  headline: string;
  summary: string;
  sql: string;
  kpis: { label: string; value: string; delta: string }[];
}

const USE_CASES: UseCaseSpec[] = [
  {
    id: "fintech",
    label: "FinTech Risk Analysts",
    team: "Fraud, Ledger & Treasury",
    icon: <Landmark className="h-4 w-4" />,
    headline: "Audit settlement anomalies across millions of ledger rows without exporting CSVs.",
    summary:
      "Promote raw payment webhooks into Silver with automated 1.5x IQR outlier tagging, inspect offending counterparty cohorts via SQL, and freeze daily capital adequacy Gold tables.",
    sql: `SELECT merchant_tier,
       COUNT(*) FILTER (WHERE _is_outlier) AS flagged_txns,
       ROUND(SUM(gross_volume_usd) / 1e6, 2) AS volume_m
FROM silver.settlement_ledger_clean
WHERE settled_at >= CURRENT_DATE - INTERVAL '30 days'
GROUP BY merchant_tier ORDER BY volume_m DESC;`,
    kpis: [
      { label: "30d Settled Volume", value: "$48.6M", delta: "99.94% ledger match" },
      { label: "IQR Flagged Outliers", value: "142 tx", delta: "Isolated in Silver" },
      { label: "DuckDB Scan Time", value: "14 ms", delta: "Zero external egress" },
    ],
  },
  {
    id: "saas",
    label: "SaaS Revenue Ops",
    team: "ARR, Retention & Forecasting",
    icon: <TrendingUp className="h-4 w-4" />,
    headline: "Reconcile expansion MRR and train churn predictors directly from your lakehouse.",
    summary:
      "Unify CRM deals and billing invoices into curated Gold cohort marts, query net dollar retention in plain English with Co-Pilot, and benchmark Ridge vs Gradient Boosting models.",
    sql: `SELECT segment,
       ROUND(SUM(ending_arr) / NULLIF(SUM(starting_arr), 0) * 100, 1) AS nrr_pct,
       COUNT(DISTINCT account_id) AS active_accounts
FROM gold.enterprise_arr_cohorts
GROUP BY segment ORDER BY nrr_pct DESC;`,
    kpis: [
      { label: "Net Dollar Retention", value: "118.4%", delta: "+3.2% QoQ Enterprise" },
      { label: "Active Accounts", value: "1,420", delta: "Deduplicated in Silver" },
      { label: "Churn Classifier AUC", value: "0.93", delta: "Logged in Model Foundry" },
    ],
  },
  {
    id: "supply",
    label: "Supply Chain Teams",
    team: "SLA, Fulfillment & Inventory",
    icon: <Boxes className="h-4 w-4" />,
    headline: "Automate multi-stage DAG pipelines that catch carrier bottlenecks before stockouts.",
    summary:
      "Chain Bronze carrier feeds, Silver timestamp parsing, Gold lane-level lead-time marts, and automated Flow Engine anomaly threshold alerts with persisted run histories.",
    sql: `SELECT origin_hub,
       ROUND(MEDIAN(transit_hours), 1) AS p50_hrs,
       COUNT(*) FILTER (WHERE transit_hours > sla_limit_hrs) AS sla_breaches
FROM gold.carrier_lane_sla
GROUP BY origin_hub ORDER BY sla_breaches DESC;`,
    kpis: [
      { label: "On-Time SLA Rate", value: "96.8%", delta: "Across 18 regional hubs" },
      { label: "Median Transit Time", value: "31.5 hrs", delta: "-4.1 hrs after routing" },
      { label: "DAG Pipeline Latency", value: "1.9 sec", delta: "Re-hydrated via Supabase" },
    ],
  },
];

const GUARANTEES = [
  {
    icon: ShieldCheck,
    title: "100% AST-Guarded Code Execution",
    desc: "Every generated Python snippet is parsed into an abstract syntax tree before running—blocking os, sys, subprocess, open(), and eval()." ,
  },
  {
    icon: Database,
    title: "Per-Project DuckDB Isolation",
    desc: "Each project runs its own isolated embedded DuckDB file with automated cold-start Storage re-hydration—zero cross-project bleed.",
  },
  {
    icon: Lock,
    title: "PostgreSQL Row-Level Security",
    desc: "All metadata, conversations, notebooks, and custom layers enforce strict auth.uid() = user_id policies with ES256 JWKS verification.",
  },
];

export function QuarryTrustShowcase() {
  const [activeCase, setActiveCase] = useState<UseCaseKey>("fintech");
  const current = USE_CASES.find((u) => u.id === activeCase) || USE_CASES[0];

  return (
    <>
      {/* Ecosystem & Stack Trust Strip */}
      <section className="border-y border-[var(--border-subtle)] bg-[var(--bg-surface)]/70 py-10">
        <RevealOnScroll className="mx-auto max-w-6xl px-6">
          <div className="text-center font-mono text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--text-muted)]">
            Engineered on Battle-Tested Open Standards
          </div>
          <StaggerReveal className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {STACK_PARTNERS.map((item) => (
              <StaggerItem key={item.name}>
                <div className="flex items-center gap-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5 py-2.5 text-[var(--text-secondary)] transition-all duration-300 hover:-translate-y-0.5 hover:border-[var(--accent-primary)]/40 hover:text-[var(--text-primary)]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate text-xs font-semibold text-[var(--text-primary)]">
                      {item.name}
                    </div>
                    <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                      {item.role}
                    </div>
                  </div>
                </div>
              </StaggerItem>
            ))}
          </StaggerReveal>
        </RevealOnScroll>
      </section>

      {/* Interactive Real-World Use-Case Showcase */}
      <section id="use-cases" className="mx-auto max-w-6xl px-6 py-20">
        <RevealOnScroll className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-2xl">
            <span className="font-mono text-xs uppercase tracking-widest text-[var(--accent-primary)]">
              Built for Real Analytical Teams
            </span>
            <h2 className="mt-2 text-3xl font-bold tracking-tight text-[var(--text-primary)] sm:text-4xl">
              Deterministic telemetry across every domain.
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5">
            {USE_CASES.map((uc) => {
              const active = uc.id === activeCase;
              return (
                <button
                  key={uc.id}
                  type="button"
                  onClick={() => setActiveCase(uc.id)}
                  className={`relative inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "text-[var(--text-primary)]"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="use-case-tab-pill"
                      transition={{ type: "spring", stiffness: 400, damping: 30 }}
                      className="absolute inset-0 rounded-lg border border-[var(--accent-primary)]/35 bg-[var(--accent-primary)]/12"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-1.5">
                    {uc.icon}
                    {uc.label}
                  </span>
                </button>
              );
            })}
          </div>
        </RevealOnScroll>

        <AnimatePresence mode="wait">
          <motion.div
            key={current.id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
            className="vektor-card grid gap-6 rounded-2xl p-6 lg:grid-cols-12"
          >
            <div className="flex flex-col justify-between space-y-5 lg:col-span-5">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-primary)]">
                  {current.team}
                </span>
                <h3 className="mt-3 text-xl font-bold tracking-tight text-[var(--text-primary)]">
                  {current.headline}
                </h3>
                <p className="mt-2.5 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {current.summary}
                </p>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                {current.kpis.map((k) => (
                  <div
                    key={k.label}
                    className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
                  >
                    <div className="text-[10px] text-[var(--text-muted)]">{k.label}</div>
                    <div className="mt-1 font-mono text-base font-bold text-[var(--text-primary)]">
                      {k.value}
                    </div>
                    <div className="mt-0.5 text-[10px] text-emerald-600 dark:text-emerald-400">
                      {k.delta}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4 lg:col-span-7">
              <div className="mb-2 flex items-center justify-between border-b border-[var(--border-subtle)] pb-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-mono font-medium text-[var(--accent-primary)]">
                  <Terminal className="h-3.5 w-3.5" /> Verified DuckDB SQL Execution
                </span>
                <span className="inline-flex items-center gap-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                  <CheckCircle2 className="h-3 w-3" /> Read-Only Sandboxed
                </span>
              </div>
              <pre className="overflow-x-auto font-mono text-xs leading-relaxed text-[var(--text-secondary)]">
                {current.sql}
              </pre>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-3 text-[11px] text-[var(--text-muted)]">
                <span>Backed by project-scoped Bronze → Silver → Gold lineage</span>
                <Link
                  href="/studio"
                  className="inline-flex items-center gap-1 font-semibold text-[var(--accent-primary)] hover:underline"
                >
                  Try in Studio <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
            </div>
          </motion.div>
        </AnimatePresence>

        {/* Verifiable Engineering Guarantees Row */}
        <StaggerReveal className="mt-6 grid gap-4 md:grid-cols-3">
          {GUARANTEES.map((g) => {
            const Icon = g.icon;
            return (
              <StaggerItem key={g.title}>
                <div className="vektor-card flex h-full items-start gap-3.5 rounded-xl p-4 transition-all duration-300 hover:-translate-y-1 hover:border-[var(--accent-primary)]/40">
                  <span className="mt-0.5 rounded-lg border border-emerald-500/25 bg-emerald-500/10 p-2 text-emerald-600 dark:text-emerald-400">
                    <Icon className="h-4 w-4" />
                  </span>
                  <div>
                    <h4 className="text-xs font-bold text-[var(--text-primary)]">{g.title}</h4>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
                      {g.desc}
                    </p>
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </StaggerReveal>
      </section>

      {/* Builder's Manifesto / Craft Section */}
      <section className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-20">
        <RevealOnScroll className="mx-auto max-w-4xl px-6">
          <div className="vektor-card relative overflow-hidden rounded-2xl p-8 md:p-10">
            <div className="flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-widest text-[var(--accent-primary)]">
              <Quote className="h-4 w-4" /> Builder&apos;s Manifesto
            </div>
            <h2 className="mt-3 text-2xl font-bold tracking-tight text-[var(--text-primary)] sm:text-3xl">
              No black-box AI guesses — every metric is backed by inspectable SQL and sandboxed
              Python.
            </h2>
            <div className="mt-4 space-y-3 text-sm leading-relaxed text-[var(--text-secondary)]">
              <p>
                Too many AI analytics tools ask executives to trust hallucinated numbers generated
                by an LLM summarizing raw text. One rounding hallucination or silent null drop
                destroys organizational trust.
              </p>
              <p>
                We built DataFjord around a strict rule: the language model is a{" "}
                <strong className="text-[var(--text-primary)]">
                  compiler, never a calculator
                </strong>
                . Every dataset passes through reproducible Medallion transformations inside
                isolated DuckDB storage, every statistical claim executes deterministically inside
                our AST-guarded runtime, and every chart links back to the exact SQL query that
                produced it.
              </p>
            </div>
            <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-subtle)] pt-5">
              <span className="font-mono text-xs text-[var(--text-muted)]">
                DataFjord Engineering &bull; Deep-Dive Lakehouse Principles
              </span>
              <Link
                href="/security"
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--accent-primary)] hover:underline"
              >
                Read Security &amp; Architecture Whitepaper <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>
        </RevealOnScroll>
      </section>
    </>
  );
}
