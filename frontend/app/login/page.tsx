"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, KeyRound, Mail, Zap } from "lucide-react";
import { createBrowserSupabase, isSupabaseConfigured } from "@/lib/supabase/client";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { VektorLogo } from "@/components/ui/VektorLogo";

function getSafeRedirectPath(rawPath: string | null): string {
  if (!rawPath) return "/studio";
  return rawPath.startsWith("/") && !rawPath.startsWith("//")
    ? rawPath
    : "/studio";
}

export default function LoginPage() {
  const router = useRouter();
  const supabaseReady = isSupabaseConfigured();
  const codeExchangedRef = useRef(false);

  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorParam = params.get("error");
    if (errorParam === "auth_callback_failed") {
      setError("Authentication callback failed. Please try signing in again.");
    }

    const code = params.get("code");
    if (!code || codeExchangedRef.current) return;

    const sb = createBrowserSupabase();
    if (!sb) return;

    codeExchangedRef.current = true;
    setLoading(true);
    setError(null);

    const targetPath = getSafeRedirectPath(
      params.get("next") ?? params.get("redirect")
    );

    sb.auth
      .exchangeCodeForSession(code)
      .then(({ error: err }) => {
        if (err) {
          setError(err.message);
          setLoading(false);
          return;
        }
        router.replace(targetPath);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Authentication failed.");
        setLoading(false);
      });
  }, [router]);

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setMessage(null);
    const sb = createBrowserSupabase();
    if (!sb) {
      router.push("/studio");
      return;
    }

    const params = new URLSearchParams(window.location.search);
    const redirectPath = getSafeRedirectPath(
      params.get("next") ?? params.get("redirect")
    );

    setLoading(true);
    try {
      if (mode === "signin") {
        const { error: err } = await sb.auth.signInWithPassword({ email, password });
        if (err) throw err;
        router.push(redirectPath);
      } else {
        const { error: err } = await sb.auth.signUp({ email, password });
        if (err) throw err;
        setMessage("Check your inbox to verify your email address, then sign in.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  const handleOAuth = async (provider: "google" | "github") => {
    setError(null);
    const sb = createBrowserSupabase();
    if (!sb) return;

    const params = new URLSearchParams(window.location.search);
    const redirectPath = getSafeRedirectPath(
      params.get("next") ?? params.get("redirect")
    );

    const { error: err } = await sb.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent(
          redirectPath
        )}`,
      },
    });
    if (err) setError(err.message);
  };

  return (
    <div className="grid min-h-screen bg-[#06080F] text-[#F8FAFC] lg:grid-cols-2">
      {/* Left Brand Panel */}
      <div className="dot-grid relative hidden flex-col justify-between border-r border-white/[0.08] p-12 lg:flex">
        <div className="flex items-center gap-2.5">
          <VektorLogo className="h-8 w-8" />
          <span className="text-base font-bold tracking-tight">Vektor Studio</span>
        </div>

        <div className="max-w-md space-y-5">
          <span className="inline-block rounded-full border border-sky-400/25 bg-sky-400/10 px-3 py-1 font-mono text-xs text-sky-300">
            Multi-Tenant Lakehouse Auth
          </span>
          <h1 className="text-4xl font-extrabold tracking-tight text-slate-50">
            Your isolated DuckDB &amp; Gemini workspace awaits.
          </h1>
          <p className="text-sm leading-relaxed text-slate-400">
            Sign in to persist Bronze/Silver/Gold tables, Compute Canvas notebooks, Live Pulse
            boards, and AutoML experiments under your personal workspace.
          </p>
        </div>

        <p className="font-mono text-xs text-slate-500">
          Secured by Supabase Row-Level Security &amp; Static AST Guardrails
        </p>
      </div>

      {/* Right Auth Form Panel */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="flex items-center justify-between lg:hidden">
            <Link href="/" className="flex items-center gap-2">
              <VektorLogo className="h-7 w-7" />
              <span className="font-bold">Vektor Studio</span>
            </Link>
          </div>

          {!supabaseReady && (
            <div className="rounded-xl border border-sky-400/30 bg-sky-400/10 p-4">
              <div className="flex items-center gap-2 text-xs font-semibold text-sky-300">
                <Zap className="h-4 w-4" />
                Local Development Mode Detected
              </div>
              <p className="mt-1.5 text-xs text-slate-300">
                <code>NEXT_PUBLIC_SUPABASE_URL</code> is currently empty. Launch the complete
                workbench immediately without external auth setup.
              </p>
              <MagneticButton
                onClick={() => router.push("/studio")}
                className="mt-3 w-full"
              >
                ⚡ Continue in Local Dev Mode
                <ArrowRight className="h-4 w-4" />
              </MagneticButton>
            </div>
          )}

          <div className="rounded-2xl border border-white/[0.08] bg-[#0D121F] p-6 sm:p-8">
            <h2 className="text-xl font-bold text-slate-50">
              {mode === "signin" ? "Sign in to Vektor Studio" : "Create your workspace"}
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {mode === "signin"
                ? "Access your isolated DuckDB Data Vault and Co-Pilot."
                : "Create multi-project DuckDB workspaces powered by Vektor Smart Router."}
            </p>

            {supabaseReady && (
              <>
                <div className="mt-5 grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    onClick={() => handleOAuth("google")}
                    className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/40"
                  >
                    Google
                  </button>
                  <button
                    type="button"
                    onClick={() => handleOAuth("github")}
                    className="flex items-center justify-center gap-2 rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-sky-400/40"
                  >
                    <svg className="h-3.5 w-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.31 3.435 9.795 8.205 11.385.6.105.825-.255.825-.57 0-.285-.015-1.23-.015-2.235-3.015.555-3.795-.735-4.035-1.41-.135-.345-.72-1.41-1.23-1.695-.42-.225-1.02-.78-.015-.795.945-.015 1.62.87 1.845 1.23 1.08 1.815 2.805 1.305 3.495.99.105-.78.42-1.305.765-1.605-2.67-.3-5.46-1.335-5.46-5.925 0-1.305.465-2.385 1.23-3.225-.12-.3-.54-1.53.12-3.18 0 0 1.005-.315 3.3 1.23.96-.27 1.98-.405 3-.405s2.04.135 3 .405c2.295-1.56 3.3-1.23 3.3-1.23.66 1.65.24 2.88.12 3.18.765.84 1.23 1.905 1.23 3.225 0 4.605-2.805 5.625-5.475 5.925.435.375.81 1.095.81 2.22 0 1.605-.015 2.895-.015 3.3 0 .315.225.69.825.57A12.02 12.02 0 0 0 24 12c0-6.63-5.37-12-12-12z" />
                    </svg>
                    GitHub
                  </button>
                </div>

                <div className="my-5 flex items-center gap-3 text-[11px] text-slate-500">
                  <span className="h-px flex-1 bg-white/[0.08]" />
                  OR WITH EMAIL
                  <span className="h-px flex-1 bg-white/[0.08]" />
                </div>
              </>
            )}

            <form onSubmit={handleEmailAuth} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
                  <input
                    type="email"
                    required={supabaseReady}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@company.com"
                    className="w-full rounded-lg border border-white/10 bg-[#06080F] py-2 pr-3 pl-9 text-sm text-slate-100 outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="absolute top-2.5 left-3 h-4 w-4 text-slate-500" />
                  <input
                    type="password"
                    required={supabaseReady}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full rounded-lg border border-white/10 bg-[#06080F] py-2 pr-3 pl-9 text-sm text-slate-100 outline-none focus:border-sky-400"
                  />
                </div>
              </div>

              {error && (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
                  {error}
                </p>
              )}
              {message && (
                <p className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-300">
                  {message}
                </p>
              )}

              <MagneticButton
                type="submit"
                disabled={loading}
                className="w-full py-2.5"
              >
                {loading
                  ? "Authenticating..."
                  : mode === "signin"
                  ? "Sign In"
                  : "Create Account"}
              </MagneticButton>
            </form>

            <div className="mt-5 text-center text-xs text-slate-400">
              {mode === "signin" ? (
                <>
                  Don&apos;t have an account?{" "}
                  <button
                    onClick={() => setMode("signup")}
                    className="font-medium text-sky-400 hover:underline"
                  >
                    Sign up
                  </button>
                </>
              ) : (
                <>
                  Already have an account?{" "}
                  <button
                    onClick={() => setMode("signin")}
                    className="font-medium text-sky-400 hover:underline"
                  >
                    Sign in
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
