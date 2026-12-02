"use client";

import React from "react";
import { Check, X } from "lucide-react";

const COMMON_WEAK_PATTERNS = ["password", "123456", "qwerty", "admin"];

export interface PasswordValidationResult {
  minLength: boolean;
  hasUpper: boolean;
  hasLower: boolean;
  hasNumber: boolean;
  hasSpecial: boolean;
  noWeakPattern: boolean;
  isValid: boolean;
  score: 0 | 1 | 2 | 3 | 4;
  label: "Weak" | "Fair" | "Strong" | "Enterprise-Grade";
}

export function evaluatePasswordStrength(password: string): PasswordValidationResult {
  const pw = password || "";
  const lower = pw.toLowerCase();

  const minLength = pw.length >= 8;
  const hasUpper = /[A-Z]/.test(pw);
  const hasLower = /[a-z]/.test(pw);
  const hasNumber = /\d/.test(pw);
  const hasSpecial = /[^A-Za-z0-9\s]/.test(pw);
  const noWeakPattern = pw.length > 0 && !COMMON_WEAK_PATTERNS.some((pat) => lower.includes(pat));

  const passedCount = [minLength, hasUpper, hasLower, hasNumber, hasSpecial].filter(Boolean).length;
  const isValid = minLength && hasUpper && hasLower && hasNumber && hasSpecial && noWeakPattern;

  let score: 0 | 1 | 2 | 3 | 4 = 0;
  let label: PasswordValidationResult["label"] = "Weak";

  if (!pw) {
    score = 0;
    label = "Weak";
  } else if (!noWeakPattern || passedCount <= 2) {
    score = 1;
    label = "Weak";
  } else if (passedCount === 3 || !minLength) {
    score = 2;
    label = "Fair";
  } else if (passedCount === 4) {
    score = 3;
    label = "Strong";
  } else if (isValid) {
    score = 4;
    label = "Enterprise-Grade";
  }

  return {
    minLength,
    hasUpper,
    hasLower,
    hasNumber,
    hasSpecial,
    noWeakPattern,
    isValid,
    score,
    label,
  };
}

export function PasswordStrengthMeter({ password }: { password: string }) {
  const res = evaluatePasswordStrength(password);

  const segmentColors: Record<number, string> = {
    1: "bg-rose-500",
    2: "bg-amber-500",
    3: "bg-[var(--accent-primary)]",
    4: "bg-emerald-500",
  };

  const labelColors: Record<number, string> = {
    0: "text-[var(--text-muted)]",
    1: "text-rose-500 dark:text-rose-400",
    2: "text-amber-600 dark:text-amber-400",
    3: "text-[var(--accent-primary)]",
    4: "text-emerald-600 dark:text-emerald-400",
  };

  const checks = [
    { ok: res.minLength, text: "At least 8 characters" },
    { ok: res.hasUpper, text: "Uppercase letter (A-Z)" },
    { ok: res.hasLower, text: "Lowercase letter (a-z)" },
    { ok: res.hasNumber, text: "Number (0-9)" },
    { ok: res.hasSpecial, text: "Special character (!@#$...)" },
    { ok: res.noWeakPattern, text: "No common patterns (password, 123456, qwerty, admin)" },
  ];

  return (
    <div className="space-y-2.5 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3">
      <div className="flex items-center justify-between text-[11px]">
        <span className="font-medium text-[var(--text-secondary)]">Password Strength</span>
        <span className={`font-mono font-semibold ${labelColors[res.score]}`}>
          {password ? res.label : "Enter password"}
        </span>
      </div>

      {/* 4-Segment Strength Bar */}
      <div className="grid grid-cols-4 gap-1.5" aria-label={`Strength: ${res.label}`}>
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full transition-colors duration-200 ${
              res.score >= idx ? segmentColors[res.score] : "bg-[var(--bg-elevated)]"
            }`}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-1 pt-0.5 sm:grid-cols-2">
        {checks.map((item) => (
          <div
            key={item.text}
            className={`flex items-center gap-1.5 text-[11px] ${
              item.ok
                ? "text-emerald-600 dark:text-emerald-400"
                : "text-[var(--text-muted)]"
            }`}
          >
            {item.ok ? (
              <Check className="h-3 w-3 shrink-0" />
            ) : (
              <X className="h-3 w-3 shrink-0 opacity-60" />
            )}
            <span className="truncate">{item.text}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
