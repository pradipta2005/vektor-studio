"use client";

import React from "react";
import { motion, type HTMLMotionProps } from "framer-motion";
import { cn } from "@/lib/utils";

interface MagneticButtonProps extends HTMLMotionProps<"button"> {
  variant?: "primary" | "secondary" | "ghost";
  children: React.ReactNode;
}

export function MagneticButton({
  variant = "primary",
  className,
  children,
  ...props
}: MagneticButtonProps) {
  const variantClasses = {
    primary:
      "bg-[#38BDF8] text-[#06080F] font-semibold shadow-[0_0_24px_rgba(56,189,248,0.28)] hover:bg-[#7DD3FC]",
    secondary:
      "bg-[#0D121F] text-[#F8FAFC] border border-white/10 hover:border-[#38BDF8]/40 hover:bg-[#131B2E]",
    ghost:
      "bg-transparent text-[#94A3B8] hover:text-[#F8FAFC] hover:bg-white/[0.04]",
  }[variant];

  return (
    <motion.button
      whileHover={{ scale: 1.02 }}
      whileTap={{ scale: 0.97 }}
      transition={{ type: "spring", stiffness: 420, damping: 26 }}
      className={cn(
        "group relative inline-flex items-center justify-center gap-2 overflow-hidden rounded-lg px-4 py-2.5 text-sm transition-colors disabled:pointer-events-none disabled:opacity-50",
        variantClasses,
        className
      )}
      {...props}
    >
      {variant === "primary" && (
        <span className="pointer-events-none absolute inset-0 -translate-x-full bg-gradient-to-r from-transparent via-white/35 to-transparent transition-transform duration-700 group-hover:translate-x-full" />
      )}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </motion.button>
  );
}
