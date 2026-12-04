"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import { ShieldCheck, X } from "lucide-react";

const COOKIE_DISMISSED_KEY = "datafjord_cookie_notice_v1";

export function CookieBanner() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(COOKIE_DISMISSED_KEY);
      if (!saved) {
        setVisible(true);
      }
    } catch {
      // Ignore storage access errors in strict privacy browsers
    }
  }, []);

  const dismiss = () => {
    setVisible(false);
    try {
      window.localStorage.setItem(COOKIE_DISMISSED_KEY, "accepted");
    } catch {
      // ignore
    }
  };

  return (
    <AnimatePresence>
      {visible && (
        <motion.aside
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 12, scale: 0.98 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          aria-label="Cookie and storage notice"
          className="glass-surface fixed right-4 bottom-4 z-50 w-[min(360px,calc(100vw-2rem))] rounded-2xl p-4"
        >
          <div className="flex items-start justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--text-primary)]">
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
              Essential Storage Notice
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label="Close notice"
              className="rounded p-1 text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--text-secondary)]">
            DataFjord uses essential Supabase session cookies and local storage solely for
            authentication, active project routing, and light/dark theme preferences. Zero ad
            trackers.{" "}
            <Link href="/privacy" className="font-medium text-[var(--accent-primary)] hover:underline">
              Privacy Policy
            </Link>
            .
          </p>

          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={dismiss}
              className="rounded-lg border border-[var(--accent-primary)]/40 bg-[var(--accent-primary)]/12 px-3 py-1 text-[11px] font-semibold text-[var(--accent-primary)] transition-colors hover:bg-[var(--accent-primary)]/20"
            >
              Got it
            </button>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  );
}
