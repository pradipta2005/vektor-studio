"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Eye, EyeOff, KeyRound } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { QuarryLogo } from "@/components/ui/QuarryLogo";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import {
  evaluatePasswordStrength,
  PasswordStrengthMeter,
} from "@/components/auth/PasswordStrengthMeter";

export default function ResetPasswordPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pwCheck = evaluatePasswordStrength(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!pwCheck.isValid) {
      setError(
        "Password must meet all Enterprise-Grade rules (8+ characters, upper, lower, number, special char, and no common weak patterns)."
      );
      return;
    }
    if (!passwordsMatch) {
      setError("Passwords do not match.");
      return;
    }

    const sb = createBrowserSupabase();
    if (!sb) {
      setError("Supabase Auth is not configured in this environment.");
      return;
    }

    setLoading(true);
    try {
      const { error: err } = await sb.auth.updateUser({ password });
      if (err) throw err;
      setDone(true);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to update password. Request a fresh recovery link if expired."
      );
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
          <h1 className="text-xl font-bold tracking-tight text-[var(--text-primary)]">
            Choose a new password
          </h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Set a new Enterprise-Grade password for your Quarry workspace.
          </p>

          {done ? (
            <div className="mt-5 space-y-4">
              <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs text-emerald-700 dark:text-emerald-300">
                <div className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  Password updated successfully
                </div>
                <p className="mt-1.5">
                  Your Quarry credentials have been updated. You can continue straight into the
                  workbench.
                </p>
              </div>
              <MagneticButton onClick={() => router.push("/studio")} className="w-full py-2.5">
                Open Quarry Workbench <ArrowRight className="h-4 w-4" />
              </MagneticButton>
            </div>
          ) : (
            <form onSubmit={handleReset} className="mt-5 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  New Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute top-2.5 left-3 h-4 w-4 text-[var(--text-muted)]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-10 pl-9 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute top-2.5 right-3 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <PasswordStrengthMeter password={password} />

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[var(--text-secondary)]">
                  Confirm New Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute top-2.5 left-3 h-4 w-4 text-[var(--text-muted)]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    required
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] py-2 pr-3 pl-9 text-sm text-[var(--text-primary)] outline-none focus:border-[var(--accent-primary)]"
                  />
                </div>
                {confirmPassword && !passwordsMatch && (
                  <p className="mt-1 text-[11px] text-rose-500">Passwords do not match.</p>
                )}
              </div>

              {error && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-500 dark:text-rose-300">
                  {error}
                </p>
              )}

              <MagneticButton
                type="submit"
                disabled={loading || !pwCheck.isValid || !passwordsMatch}
                className="w-full py-2.5"
              >
                {loading ? "Updating Password..." : "Update Password"}
              </MagneticButton>
            </form>
          )}
        </div>
      </main>

      <footer className="text-center font-mono text-[11px] text-[var(--text-muted)]">
        Need a fresh link?{" "}
        <Link href="/forgot-password" className="text-[var(--accent-primary)] hover:underline">
          Request password reset
        </Link>
      </footer>
    </div>
  );
}
