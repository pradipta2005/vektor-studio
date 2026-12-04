import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";
import { DataFjordLogo } from "@/components/brand/DataFjordLogo";

export default function NotFoundPage() {
  return (
    <div className="dot-grid flex min-h-screen flex-col items-center justify-center bg-[var(--bg-canvas)] px-6 text-center text-[var(--text-primary)]">
      <div className="vektor-card max-w-md rounded-2xl p-8">
        <div className="mx-auto flex justify-center">
          <DataFjordLogo variant="mark" size="lg" />
        </div>
        <div className="mt-4 font-mono text-xs font-semibold uppercase tracking-widest text-[var(--accent-primary)]">
          Error 404 &bull; Stratum Not Found
        </div>
        <h1 className="mt-2 text-2xl font-extrabold tracking-tight text-[var(--text-primary)]">
          This route does not exist in DataFjord.
        </h1>
        <p className="mt-2 text-xs leading-relaxed text-[var(--text-secondary)]">
          The page or workspace path you requested may have moved. Head back to the DataFjord landing
          page or jump straight into your workbench.
        </p>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Return Home
          </Link>
          <Link
            href="/studio"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent-primary)] px-4 py-2 text-xs font-semibold text-white shadow-sm hover:brightness-110 dark:text-[#05070E]"
          >
            <Compass className="h-3.5 w-3.5" /> Open Workbench
          </Link>
        </div>
      </div>
    </div>
  );
}
