"use client";

import React from "react";
import Link from "next/link";
import { Database, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { DocumentShell } from "@/components/layout/DocumentShell";

const SECTIONS = [
  {
    icon: ShieldCheck,
    title: "1. Account & Authentication Data",
    body: "When you register with DataFjord via email/password or OAuth (Google or GitHub), we store your authentication identifier (user UUID), email address, and optional profile metadata (display name, role title, organization, bio, avatar) solely to provision and secure your tenant workspaces.",
  },
  {
    icon: Database,
    title: "2. 100% Customer Dataset Ownership",
    body: "You retain complete ownership and intellectual property rights over every CSV, JSON, Excel, or Parquet dataset uploaded to DataFjord, as well as all transformed tables, saved notebooks, BI dashboard definitions, SQL queries, workflows, and trained AutoML metrics.",
  },
  {
    icon: Lock,
    title: "3. Zero-Training Commitment on Customer Datasets",
    body: "DataFjord never uses your uploaded datasets, table schemas, SQL queries, or Co-Pilot conversations to train foundation models or third-party AI systems. Model prompts contain only the minimal schema headers and aggregated slices necessary to answer your active request.",
  },
  {
    icon: Lock,
    title: "4. Storage & PostgreSQL Encryption",
    body: "All metadata rows, conversations, and raw Bronze file objects are stored inside Supabase PostgreSQL and encrypted object storage (`user-datasets`), strictly isolated per tenant via Row-Level Security (`auth.uid() = user_id`) and transmitted exclusively over TLS.",
  },
  {
    icon: Trash2,
    title: "5. Cascading Deletion & Right to Erase",
    body: "You may delete individual datasets (which automatically cascades across downstream Medallion layers) or delete entire projects at any time from DataFjord. Deleting a project immediately removes its isolated DuckDB file, Supabase Storage objects, metadata rows, saved dashboards, notebooks, flows, and conversation history.",
  },
];

export default function PrivacyPolicyPage() {
  return (
    <DocumentShell
      eyebrow="Legal & Data Governance"
      title="Privacy Policy"
      subtitle="How DataFjord handles your identity, protects dataset sovereignty, and enforces zero-training guarantees."
      updatedAt="December 2026"
    >
      {SECTIONS.map((sec) => {
        const Icon = sec.icon;
        return (
          <section key={sec.title} className="vektor-card rounded-2xl p-6">
            <div className="flex items-center gap-2.5">
              <Icon className="h-4 w-4 text-[var(--accent-primary)]" />
              <h2 className="text-base font-bold text-[var(--text-primary)]">{sec.title}</h2>
            </div>
            <p className="mt-2.5 text-sm leading-relaxed text-[var(--text-secondary)]">
              {sec.body}
            </p>
          </section>
        );
      })}

      <div className="vektor-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-5 text-xs text-[var(--text-secondary)]">
        <span>
          Questions about data governance or deletion? Inspect our architecture specs anytime.
        </span>
        <Link
          href="/security"
          className="font-semibold text-[var(--accent-primary)] hover:underline"
        >
          View Security &amp; Architecture →
        </Link>
      </div>
    </DocumentShell>
  );
}
