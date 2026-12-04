"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { DataFjordLogo } from "@/components/brand/DataFjordLogo";

export default function GlobalErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Log sanitized boundary trace for diagnostics without exposing secrets
    console.error("[DataFjord ErrorBoundary]", error.message);
  }, [error]);

  return (
    <div className="dot-grid flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center text-[var(--text-primary)]">
      <div className="vektor-card max-w-md rounded-2xl p-8">
        <div className="mx-auto flex items-center justify-center gap-2.5">
          <DataFjordLogo variant="mark" size="lg" />
          <AlertTriangle className="h-6 w-6 text-amber-500" />
        </div>

        <h1 className="mt-4 text-xl font-extrabold tracking-tight text-[var(--text-primary)]">
          Something interrupted DataFjord&apos;s UI render
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          Your datasets, SQL views, and Supabase records remain safe. Click retry below to recover
          the view.
        </p>

        {error?.message && (
          <div className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 font-mono text-[11px] text-rose-500 dark:text-rose-300">
            {error.message}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => reset()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110 dark:text-[#05070E]"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Try Again
          </button>
          <Link
            href="/"
            className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            Return Home
          </Link>
        </div>
      </div>
    </div>
  );
}
