"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { QuarryLogo } from "@/components/ui/QuarryLogo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export default function ForgotPasswordPage() {
  const supabaseReady = isSupabaseConfigured();
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const sb = createBrowserSupabase();
    if (!sb) {
      setError("Supabase auth is not configured in local dev mode.");
      return;
    }

    setLoading(true);
    try {
      const { error: err } = await sb.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (err) throw err;
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send reset email.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="dot-grid flex min-h-screen flex-col justify-between bg-[var(--bg-canvas)] p-6 text-[var(--text-primary)]">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <QuarryLogo className="h-8 w-8" />
          <span className="text-sm font-bold tracking-tight">Quarry</span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="mx-auto my-auto w-full max-w-md py-12">
        <div className="vektor-card rounded-2xl p-6 sm:p-8">
          <Link
            href="/login"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Sign In
          </Link>

          <h1 className="mt-4 text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Reset your Quarry password
          </h1>
          <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">
            Enter your account email address and we will send a secure password recovery link to
            reset your credentials.
          </p>

          {sent ? (
            <div className="mt-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-700 dark:text-emerald-300">
              <div className="flex items-center gap-2 font-semibold">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                Recovery email dispatched
              </div>
              <p className="mt-1.5 leading-relaxed">
                Check <strong>{email}</strong> for a recovery link. Opening that link routes you
                directly to Quarry&apos;s encrypted password reset screen.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute top-2.5 left-3 h-4 w-4 text-[var(--text-muted)]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
              </div>

              {error && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 dark:text-rose-300">
                  {error}
                </p>
              )}

              {!supabaseReady && (
                <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-300">
                  Supabase Auth is currently disabled in local development mode.
                </p>
              )}

              <MagneticButton
                type="submit"
                disabled={loading || !email.trim()}
                className="w-full py-2.5"
              >
                {loading ? "Sending Recovery Link..." : "Send Password Reset Link"}
              </MagneticButton>
            </form>
          )}
        </div>
      </main>

      <footer className="text-center font-mono text-[11px] text-[var(--text-muted)]">
        Quarry Identity &amp; Recovery &bull; Protected by Supabase Auth
      </footer>
    </div>
  );
}
