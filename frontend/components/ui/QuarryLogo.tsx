"use client";

import React, { useState } from "react";
import { motion } from "framer-motion";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";

interface QuarryLogoProps {
  className?: string;
  interactive?: boolean;
}

/**
 * Architectural isometric 3-layer monolith representing Bronze, Silver, and Gold lakehouse strata.
 * Features stroke-draw entrance choreography and spring-physics layer separation on hover.
 */
export function QuarryLogo({ className, interactive = true }: QuarryLogoProps) {
  const { resolvedTheme } = useTheme();
  const isDark = resolvedTheme !== "light";
  const [hovered, setHovered] = useState(false);

  const springCfg = { type: "spring" as const, stiffness: 360, damping: 22 };

  // Theme-adaptive high-contrast strata palettes
  const goldStroke = isDark ? "#FBBF24" : "#D97706";
  const goldFill = isDark ? "rgba(251, 191, 36, 0.22)" : "rgba(245, 158, 11, 0.22)";

  const silverStroke = isDark ? "#38BDF8" : "#0284C7";
  const silverFill = isDark ? "rgba(56, 189, 248, 0.20)" : "rgba(2, 132, 199, 0.18)";

  const bronzeStroke = isDark ? "#818CF8" : "#4F46E5";
  const bronzeFill = isDark ? "rgba(129, 140, 248, 0.18)" : "rgba(79, 70, 229, 0.15)";

  return (
    <motion.svg
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("h-8 w-8 shrink-0 select-none overflow-visible", className)}
      aria-label="Quarry"
      onMouseEnter={interactive ? () => setHovered(true) : undefined}
      onMouseLeave={interactive ? () => setHovered(false) : undefined}
    >
      {/* Subtle architectural frame */}
      <rect
        x="1"
        y="1"
        width="34"
        height="34"
        rx="9"
        fill={isDark ? "#0B101D" : "#FFFFFF"}
        stroke={isDark ? "rgba(255,255,255,0.12)" : "rgba(15,23,42,0.12)"}
        strokeWidth="1"
      />

      {/* Bottom Stratum — Bronze Foundation */}
      <motion.g
        animate={{ y: hovered ? 1.8 : 0 }}
        transition={springCfg}
      >
        <motion.path
          d="M18 20.5L28 24.5L18 28.5L8 24.5Z"
          fill={bronzeFill}
          stroke={bronzeStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
        />
      </motion.g>

      {/* Middle Stratum — Silver Refined */}
      <motion.g
        animate={{ y: hovered ? -0.4 : 0 }}
        transition={springCfg}
      >
        <motion.path
          d="M18 14.5L28 18.5L18 22.5L8 18.5Z"
          fill={silverFill}
          stroke={silverStroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.55, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
        />
      </motion.g>

      {/* Top Stratum — Gold Curated Crown */}
      <motion.g
        animate={{ y: hovered ? -2.8 : 0 }}
        transition={springCfg}
      >
        <motion.path
          d="M18 8.5L28 12.5L18 16.5L8 12.5Z"
          fill={goldFill}
          stroke={goldStroke}
          strokeWidth="1.6"
          strokeLinejoin="round"
          initial={{ pathLength: 0, opacity: 0 }}
          animate={{ pathLength: 1, opacity: 1 }}
          transition={{ duration: 0.6, delay: 0.28, ease: [0.16, 1, 0.3, 1] }}
        />
        <motion.circle
          cx="18"
          cy="12.5"
          r="1.4"
          fill={goldStroke}
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ duration: 0.3, delay: 0.6 }}
        />
      </motion.g>
    </motion.svg>
  );
}
