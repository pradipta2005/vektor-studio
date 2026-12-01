"use client";

import React from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { VektorLogo } from "@/components/ui/VektorLogo";
import { MagneticButton } from "@/components/ui/MagneticButton";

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
    { id: "capabilities", label: "Capabilities", href: "/#capabilities" },
    { id: "architecture", label: "Architecture", href: "/#architecture" },
    { id: "guide", label: "Interactive Guide", href: "/guide" },
  ];

  return (
    <header className="fixed inset-x-0 top-4 z-50 mx-auto max-w-6xl px-4">
      <div className="glass-surface flex items-center justify-between rounded-2xl px-4 py-2.5 shadow-[0_8px_32px_rgba(0,0,0,0.45)]">
        <Link href="/" className="flex items-center gap-2.5">
          <VektorLogo className="h-7 w-7" />
          <span className="text-sm font-bold tracking-tight text-slate-50">
            Vektor Studio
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
                  isActive ? "text-slate-50" : "text-slate-400 hover:text-slate-100"
                )}
              >
                {isActive && (
                  <motion.span
                    layoutId="top-nav-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 30 }}
                    className="absolute inset-0 rounded-lg border border-sky-400/25 bg-sky-400/10"
                  />
                )}
                <span className="relative z-10">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:text-white"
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
            className={cn(
              "relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-xs font-medium transition-colors",
              isActive ? "text-sky-300" : "text-slate-400 hover:bg-white/[0.03] hover:text-slate-100"
            )}
          >
            {isActive && (
              <motion.span
                layoutId="studio-sidebar-pill"
                transition={{ type: "spring", stiffness: 400, damping: 32 }}
                className="absolute inset-0 rounded-lg border border-sky-400/30 bg-sky-400/10"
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
