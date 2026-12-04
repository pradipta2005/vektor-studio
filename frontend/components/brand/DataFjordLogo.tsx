"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";

export interface DataFjordLogoProps {
  variant?: "full" | "mark";
  size?: "sm" | "md" | "lg";
  className?: string;
}

const SIZE_MAP = {
  sm: { icon: "h-7 w-7", text: "text-sm" },
  md: { icon: "h-8 w-8", text: "text-base" },
  lg: { icon: "h-10 w-10", text: "text-xl" },
} as const;

/**
 * Geometric DataFjord brand emblem: a deep glacial canyon carving diagonally
 * through Bronze, Silver, and Glacial Cyan Medallion strata inside an obsidian frame.
 */
export function DataFjordLogo({
  variant = "full",
  size = "md",
  className,
}: DataFjordLogoProps) {
  const uid = useId().replace(/:/g, "");
  const cyanGradId = `df-cyan-${uid}`;
  const clipDId = `df-clip-${uid}`;
  const dims = SIZE_MAP[size];

  return (
    <span
      className={cn(
        "group inline-flex shrink-0 select-none items-center gap-2.5",
        className
      )}
    >
      <svg
        viewBox="0 0 36 36"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-label="DataFjord"
        className={cn(
          dims.icon,
          "shrink-0 transition-transform duration-300 group-hover:scale-[1.03]"
        )}
      >
        <defs>
          <linearGradient id={cyanGradId} x1="7" y1="8" x2="29" y2="14" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38BDF8" />
            <stop offset="100%" stopColor="#06B6D4" />
          </linearGradient>
          <clipPath id={clipDId}>
            <path d="M8.5 7.5 H19.2 C25.4 7.5 29 11.4 29 18 C29 24.6 25.4 28.5 19.2 28.5 H8.5 Z" />
          </clipPath>
        </defs>

        {/* Deep Glacial Obsidian Architectural Frame */}
        <rect
          x="1"
          y="1"
          width="34"
          height="34"
          rx="9"
          fill="#070B14"
          stroke="rgba(56, 189, 248, 0.28)"
          strokeWidth="1"
        />

        {/* Three Precision Medallion Strata Ribbons Clipped to Geometric D Silhouette */}
        <g clipPath={`url(#${clipDId})`}>
          {/* Top Stratum: Gold / Glacial Cyan */}
          <path
            d="M6.5 8 L30.5 6.8 L30.5 12.8 L6.5 14 Z"
            fill={`url(#${cyanGradId})`}
          />
          {/* Middle Stratum: Silver */}
          <path
            d="M6.5 15.8 L30.5 14.6 L30.5 20.6 L6.5 21.8 Z"
            fill="#CBD5E1"
          />
          {/* Base Stratum: Bronze */}
          <path
            d="M6.5 23.6 L30.5 22.4 L30.5 29 L6.5 29 Z"
            fill="#F59E0B"
          />

          {/* Sweeping Diagonal Fjord Canyon Channel */}
          <path
            d="M15.4 5.5 L20.4 5.5 L16.2 18.2 L21.4 30.5 L16.2 30.5 L11.8 18.2 Z"
            fill="#070B14"
          />
        </g>

        {/* Subtle Glacial Canyon Rim Highlight */}
        <path
          d="M20.2 6.8 L16.3 18.2 L21.1 29.2"
          stroke="rgba(56, 189, 248, 0.36)"
          strokeWidth="0.7"
          strokeLinecap="round"
        />
      </svg>

      {variant === "full" && (
        <span
          className={cn(
            dims.text,
            "relative overflow-hidden font-semibold tracking-tight transition-all duration-300"
          )}
        >
          <span className="text-slate-900 dark:text-white">Data</span>
          <span className="bg-gradient-to-r from-sky-500 to-cyan-400 bg-clip-text text-transparent transition-opacity duration-300 group-hover:brightness-110 dark:from-sky-400 dark:to-cyan-300">
            Fjord
          </span>
        </span>
      )}
    </span>
  );
}
