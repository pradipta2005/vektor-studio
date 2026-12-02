"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { TopGlassNavbar } from "@/components/ui/FloatingDockNav";
import { QuarryLogo } from "@/components/ui/QuarryLogo";

interface DocumentShellProps {
  activeSection?: string;
  eyebrow: string;
  title: string;
  subtitle: string;
  updatedAt: string;
  children: React.ReactNode;
}

export function DocumentShell({
  activeSection,
  eyebrow,
  title,
  subtitle,
  updatedAt,
  children,
}: DocumentShellProps) {
  return (
    <div className="dot-grid flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TopGlassNavbar activeSection={activeSection} />

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 pt-32 pb-24">
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
          className="mb-10 border-b border-[var(--border-subtle)] pb-8"
        >
          <span className="font-mono text-xs font-semibold uppercase tracking-widest text-[var(--accent-primary)]">
            {eyebrow}
          </span>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[var(--text-primary)] sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--text-secondary)]">
            {subtitle}
          </p>
          <p className="mt-3 font-mono text-[11px] text-[var(--text-muted)]">
            Last updated: {updatedAt}
          </p>
        </motion.div>

        <div className="space-y-6">{children}</div>
      </main>

      <footer className="border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] py-8">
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
            <Link href="/studio" className="font-semibold text-[var(--accent-primary)] hover:underline">
              Open Workbench
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
