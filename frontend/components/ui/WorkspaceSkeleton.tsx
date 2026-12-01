"use client";

import React from "react";
import { cn } from "@/lib/utils";

export function SkeletonShimmerBar({
  className,
}: {
  className?: string;
}) {
  return (
    <div
      className={cn(
        "skeleton-shimmer rounded-lg border border-[var(--border-subtle)]",
        className
      )}
    />
  );
}

export function WorkspaceSkeleton({
  rows = 3,
  compact = false,
}: {
  rows?: number;
  compact?: boolean;
}) {
  return (
    <div className="space-y-2.5">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className={cn(
            "skeleton-shimmer rounded-xl border border-[var(--border-subtle)]",
            compact ? "h-12" : "h-16"
          )}
        />
      ))}
    </div>
  );
}
