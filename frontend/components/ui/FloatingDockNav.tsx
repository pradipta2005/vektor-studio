"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { QuarryLogo } from "@/components/ui/QuarryLogo";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";

export interface DockNavItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  href?: string;
}

export function TopGlassNavbar({
  activeSection,
  onSelectSection,
}: {
  activeSection?: string;
  onSelectSection?: (id: string) => void;
}) {
  const navLinks: DockNavItem[] = [
    { id: "capabilities", label: "Platform", href: "/#capabilities" },
    { id: "pipeline", label: "Medallion Flow", href: "/#pipeline" },
    { id: "use-cases", label: "Use Cases", href: "/#use-cases" },
    { id: "security", label: "Security", href: "/security" },
    { id: "guide", label: "Guide", href: "/guide" },
  ];

  return (
    <header className="fixed inset-x-0 top-4 z-50 mx-auto max-w-6xl px-4">
      <div className="glass-surface flex items-center justify-between rounded-2xl px-4 py-2.5">
        <Link href="/" className="flex items-center gap-2.5">
          <QuarryLogo className="h-8 w-8" />
          <span className="text-sm font-bold tracking-tight text-[var(--text-primary)]">
            Quarry
          </span>
        </Link>

        <nav className="hidden items-center gap-1 md:flex">
          {navLinks.map((item) => {
            const isActive = activeSection === item.id;
            return (
              <Link
                key={item.id}
                href={item.href || "#"}
                onClick={() => onSelectSection?.(item.id)}
                className={cn(
                  "relative rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors",
                  isActive
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="top-nav-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <Link
            href="/login"
            className="hidden rounded-lg px-3 py-1.5 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:text-[var(--text-primary)] sm:inline-flex"
          >
            Sign In
          </Link>
          <Link href="/studio">
            <MagneticButton className="px-3.5 py-1.5 text-xs">
              Launch Studio Free
              <ArrowRight className="h-3.5 w-3.5" />
            </MagneticButton>
          </Link>
        </div>
      </div>
    </header>
  );
}

export function StudioDockSidebar({
  items,
  activeId,
  onSelect,
  collapsed = false,
}: {
  items: DockNavItem[];
  activeId: string;
  onSelect: (id: string) => void;
  collapsed?: boolean;
}) {
  return (
    <nav className="flex flex-col gap-1">
      {items.map((item) => {
        const isActive = activeId === item.id;
        return (
          <button
            key={item.id}
            onClick={() => onSelect(item.id)}
            title={collapsed ? item.label : undefined}
            aria-label={item.label}
            className={cn(
              "relative flex w-full items-center gap-2.5 rounded-lg py-2 text-left text-xs font-medium transition-colors",
              collapsed ? "justify-center px-2" : "px-3",
              isActive
                ? "text-[var(--accent-primary)]"
                : "text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            )}
          >
            {isActive && (
              <motion.span
                layoutId="studio-sidebar-pill"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
                className="absolute inset-0 rounded-lg border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10"
              />
            )}
            <span className="relative z-10 shrink-0">{item.icon}</span>
            {!collapsed && <span className="relative z-10 truncate">{item.label}</span>}
          </button>
        );
      })}
    </nav>
  );
}
