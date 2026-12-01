import React from "react";
import { cn } from "@/lib/utils";

export function VektorLogo({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cn("h-7 w-7", className)}
      aria-label="Vektor Studio"
    >
      <rect width="32" height="32" rx="8" fill="#0D121F" />
      <rect
        x="0.5"
        y="0.5"
        width="31"
        height="31"
        rx="7.5"
        stroke="rgba(56, 189, 248, 0.35)"
      />
      <path
        d="M8.5 9.5L16 23L23.5 9.5"
        stroke="#38BDF8"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 9.5L16 15.8L19.5 9.5"
        stroke="#F59E0B"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="23" r="1.8" fill="#10B981" />
    </svg>
  );
}
