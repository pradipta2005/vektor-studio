"use client";

import React from "react";
import Link from "next/link";
import { ArrowRight, Code2, Database, KeyRound, Lock, ShieldCheck } from "lucide-react";
import { DocumentShell } from "@/components/layout/DocumentShell";

const LAYERS = [
  {
    icon: Code2,
    badge: "Runtime Sandbox",
    title: "AST Static Python Code Verification",
    summary:
      "Before any Co-Pilot or Notebook Python snippet runs, DataFjord parses the source code using Python's ast module and walks every AST node. Dangerous imports (os, sys, subprocess, socket, pathlib, shutil), unsafe built-ins (open, eval, exec, __import__), and dunder attribute escapes (__globals__, __subclasses__) are blocked deterministically prior to execution.",
  },
  {
    icon: Database,
    badge: "Compute Isolation",
    title: "Per-Project Isolated DuckDB Instances",
    summary:
      "Each DataFjord project maps to a dedicated DuckDB database scoped cleanly by tenant user_id and project_id. Cold restarts or ephemeral container swaps automatically re-hydrate Bronze Storage objects and replay Silver/Gold lineage without mixing state across projects or users.",
  },
  {
    icon: Lock,
    badge: "Postgres Isolation",
    title: "Supabase PostgreSQL Row-Level Security",
    summary:
      "All persistent tables—projects, profiles, datasets, custom_layers, dashboards, notebooks, automl_runs, workflows, conversations, and conversation_messages—enforce auth.uid() = user_id RLS policies alongside strict foreign-key cascading deletes.",
  },
  {
    icon: KeyRound,
    badge: "Identity & Tokens",
    title: "ES256 JWKS Asymmetric JWT Verification",
    summary:
      "Every API request carries a short-lived Supabase access token (automatically refreshed before expiration client-side) plus X-Project-Id scoping. The backend verifies asymmetric ES256/RS256 tokens directly against Supabase's public .well-known/jwks.json endpoint.",
  },
];

export default function SecurityArchitecturePage() {
  return (
    <DocumentShell
      activeSection="security"
      eyebrow="Defense-in-Depth Security"
      title="Security & Isolation Architecture"
      subtitle="How DataFjord isolates tenant compute, prevents unsafe code execution, and safeguards analytical state end-to-end."
      updatedAt="December 2026"
    >
      <div className="grid gap-4 md:grid-cols-2">
        {LAYERS.map((layer) => {
          const Icon = layer.icon;
          return (
            <section key={layer.title} className="vektor-card flex flex-col justify-between rounded-2xl p-6">
              <div>
                <div className="flex items-center justify-between">
                  <span className="rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 p-2 text-[var(--accent-primary)]">
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                    {layer.badge}
                  </span>
                </div>
                <h2 className="mt-4 text-base font-bold text-[var(--text-primary)]">
                  {layer.title}
                </h2>
                <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                  {layer.summary}
                </p>
              </div>
            </section>
          );
        })}
      </div>

      <div className="vektor-card flex flex-wrap items-center justify-between gap-4 rounded-2xl p-6">
        <div className="flex items-start gap-3">
          <ShieldCheck className="mt-0.5 h-5 w-5 text-emerald-500" />
          <div>
            <div className="text-sm font-bold text-[var(--text-primary)]">
              Ready to launch an isolated lakehouse workspace?
            </div>
            <p className="mt-0.5 text-xs text-[var(--text-secondary)]">
              Create your project inside DataFjord and test AST verification + Bronze-to-Gold lineage live.
            </p>
          </div>
        </div>
        <Link
          href="/studio"
          className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/10 px-4 py-2 text-xs font-semibold text-[var(--accent-primary)] hover:bg-[var(--accent-primary)]/20"
        >
          Open Workbench <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </div>
    </DocumentShell>
  );
}
