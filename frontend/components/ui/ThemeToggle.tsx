"use client";

import React, { useEffect, useState } from "react";
import { useTheme } from "next-themes";
import { motion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className }: { className?: string }) {
  const { resolvedTheme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const isDark = !mounted || resolvedTheme === "dark";

  const handleToggle = () => {
    setTheme(isDark ? "light" : "dark");
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      aria-label={isDark ? "Switch to Alabaster Daylight theme" : "Switch to Obsidian Dark theme"}
      title={isDark ? "Switch to Light mode" : "Switch to Dark mode"}
      className={cn(
        "relative inline-flex h-8 items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1 shadow-sm transition-colors duration-200 hover:border-[var(--border-strong)]",
        className
      )}
    >
      <span className="relative flex h-6 w-6 items-center justify-center rounded-full">
        {!isDark && (
          <motion.span
            layoutId="theme-toggle-pill"
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            className="absolute inset-0 rounded-full bg-[var(--accent-primary)] shadow-[0_2px_8px_rgba(2,132,199,0.35)]"
          />
        )}
        <motion.span
          animate={{ rotate: isDark ? -30 : 0, scale: isDark ? 0.9 : 1 }}
          transition={{ type: "spring", stiffness: 380, damping: 24 }}
          className={cn(
            "relative z-10 flex items-center justify-center",
            !isDark ? "text-white" : "text-[var(--text-muted)]"
          )}
        >
          <Sun className="h-3.5 w-3.5" />
        </motion.span>
      </span>

      <span className="relative flex h-6 w-6 items-center justify-center rounded-full">
        {isDark && (
          <motion.span
            layoutId="theme-toggle-pill"
            transition={{ type: "spring", stiffness: 460, damping: 32 }}
            className="absolute inset-0 rounded-full bg-[var(--accent-primary)] shadow-[0_2px_10px_rgba(56,189,248,0.35)]"
          />
        )}
        <motion.span
          animate={{ rotate: isDark ? 0 : 35, scale: isDark ? 1 : 0.9 }}
          transition={{ type: "spring", stiffness: 380, damping: 24 }}
          className={cn(
            "relative z-10 flex items-center justify-center",
            isDark ? "text-[#05070E]" : "text-[var(--text-muted)]"
          )}
        >
          <Moon className="h-3.5 w-3.5" />
        </motion.span>
      </span>
    </button>
  );
}
