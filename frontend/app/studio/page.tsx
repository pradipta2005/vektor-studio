"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  BarChart3,
  Check,
  Code2,
  Database,
  FlaskConical,
  GitBranch,
  KeyRound,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { fetchHealth, GEMINI_KEY_STORAGE } from "@/lib/api";
import { StudioDockSidebar, type DockNavItem } from "@/components/ui/FloatingDockNav";
import { VektorLogo } from "@/components/ui/VektorLogo";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { DataVaultWorkspace } from "@/components/studio/DataVaultWorkspace";
import { CopilotWorkspace, type PinnedDashboardItem } from "@/components/studio/CopilotWorkspace";
import { ComputeCanvasWorkspace } from "@/components/studio/ComputeCanvasWorkspace";
import { LivePulseWorkspace } from "@/components/studio/LivePulseWorkspace";
import { ModelFoundryWorkspace } from "@/components/studio/ModelFoundryWorkspace";
import { FlowEngineWorkspace } from "@/components/studio/FlowEngineWorkspace";

type WorkspaceId = "vault" | "copilot" | "canvas" | "pulse" | "foundry" | "flows";

const STUDIO_NAV: (DockNavItem & { id: WorkspaceId; subtitle: string })[] = [
  { id: "vault", label: "Data Vault", subtitle: "Multi-Stage Lakehouse & Lineage", icon: <Database className="h-4 w-4" /> },
  { id: "copilot", label: "Vektor Co-Pilot", subtitle: "Conversational SQL & Python Analyst", icon: <Sparkles className="h-4 w-4" /> },
  { id: "canvas", label: "Compute Canvas", subtitle: "Interactive Python & SQL Notebook", icon: <Code2 className="h-4 w-4" /> },
  { id: "pulse", label: "Live Pulse", subtitle: "Self-Service BI & Pinned Board", icon: <BarChart3 className="h-4 w-4" /> },
  { id: "foundry", label: "Model Foundry", subtitle: "Automated Training & Registry", icon: <FlaskConical className="h-4 w-4" /> },
  { id: "flows", label: "Flow Engine", subtitle: "Visual DAG Orchestrator", icon: <GitBranch className="h-4 w-4" /> },
];

export default function StudioWorkbenchPage() {
  const [activeWs, setActiveWs] = useState<WorkspaceId>("vault");
  const [collapsed, setCollapsed] = useState(false);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [pinnedItems, setPinnedItems] = useState<PinnedDashboardItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // BYOK Settings Modal
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [geminiKey, setGeminiKey] = useState("");
  const [remainingQuota, setRemainingQuota] = useState<number | null>(20);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setGeminiKey(window.localStorage.getItem(GEMINI_KEY_STORAGE) || "");
    }
    fetchHealth()
      .then(() => setBackendOnline(true))
      .catch(() => setBackendOnline(false));
  }, []);

  const handlePinItem = (item: PinnedDashboardItem) => {
    setPinnedItems((prev) => {
      if (prev.some((p) => p.id === item.id)) return prev;
      return [...prev, item];
    });
  };

  const saveSettings = () => {
    if (typeof window !== "undefined") {
      if (geminiKey.trim()) {
        window.localStorage.setItem(GEMINI_KEY_STORAGE, geminiKey.trim());
        showToast("Saved personal Gemini API key (BYOK unlimited mode)");
      } else {
        window.localStorage.removeItem(GEMINI_KEY_STORAGE);
        showToast("Cleared personal key — using server demo quota");
      }
    }
    setSettingsOpen(false);
  };

  const activeMeta = STUDIO_NAV.find((n) => n.id === activeWs)!;

  return (
    <div className="flex min-h-screen bg-[#06080F] text-[#F8FAFC]">
      {/* Collapsible 240px Sidebar */}
      <aside
        className={`flex shrink-0 flex-col justify-between border-r border-white/[0.08] bg-[#06080F] p-3 transition-all duration-200 ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        <div>
          <div className="mb-4 flex items-center justify-between border-b border-white/[0.08] pb-3">
            <Link href="/" className="flex items-center gap-2 overflow-hidden">
              <VektorLogo className="h-7 w-7 shrink-0" />
              {!collapsed && (
                <span className="truncate text-sm font-bold tracking-tight text-slate-50">
                  Vektor Studio
                </span>
              )}
            </Link>
            <button
              onClick={() => setCollapsed((p) => !p)}
              className="rounded-md p-1 text-slate-400 hover:bg-white/[0.06] hover:text-white"
              title="Toggle Sidebar"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          <StudioDockSidebar
            items={STUDIO_NAV}
            activeId={activeWs}
            onSelect={(id) => setActiveWs(id as WorkspaceId)}
            collapsed={collapsed}
          />
        </div>

        {/* Sidebar Footer: Settings Modal Trigger */}
        <div className="border-t border-white/[0.08] pt-3">
          <button
            onClick={() => setSettingsOpen(true)}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-white/[0.04] hover:text-slate-100"
          >
            <Settings className="h-4 w-4 shrink-0 text-sky-400" />
            {!collapsed && (
              <span className="flex flex-1 items-center justify-between">
                <span>API Key &amp; Quota</span>
                <span className="font-mono text-[10px] text-slate-500">
                  {geminiKey.trim() ? "BYOK" : `${remainingQuota ?? 20}/d`}
                </span>
              </span>
            )}
          </button>
        </div>
      </aside>

      {/* Main Studio Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Quiet Top Workspace Header */}
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-white/[0.08] px-6">
          <div className="flex items-center gap-3">
            <h1 className="text-base font-semibold tracking-tight text-slate-50">
              {activeMeta.label}
            </h1>
            <span className="hidden text-xs text-slate-500 sm:inline">
              {activeMeta.subtitle}
            </span>
          </div>

          <div className="flex items-center gap-3">
            {pinnedItems.length > 0 && (
              <button
                onClick={() => setActiveWs("pulse")}
                className="rounded-full border border-sky-400/25 bg-sky-400/10 px-2.5 py-0.5 font-mono text-[11px] text-sky-300"
              >
                {pinnedItems.length} pinned
              </button>
            )}
            <div className="flex items-center gap-1.5 font-mono text-xs text-slate-400">
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline === true
                    ? "bg-emerald-400"
                    : backendOnline === false
                    ? "bg-rose-500"
                    : "bg-amber-400"
                }`}
              />
              <span>
                {backendOnline === true
                  ? "FastAPI + DuckDB Online"
                  : backendOnline === false
                  ? "Backend Offline (:8000)"
                  : "Connecting..."}
              </span>
            </div>
          </div>
        </header>

        {/* Animated Workspace Container */}
        <main className="flex-1 overflow-y-auto p-6">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeWs}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18 }}
            >
              {activeWs === "vault" && <DataVaultWorkspace onToast={showToast} />}
              {activeWs === "copilot" && (
                <CopilotWorkspace
                  onPinItem={handlePinItem}
                  onToast={showToast}
                  onQuotaUpdate={setRemainingQuota}
                />
              )}
              {activeWs === "canvas" && <ComputeCanvasWorkspace onToast={showToast} />}
              {activeWs === "pulse" && (
                <LivePulseWorkspace
                  pinnedItems={pinnedItems}
                  onRemovePinned={(id) =>
                    setPinnedItems((prev) => prev.filter((p) => p.id !== id))
                  }
                  onToast={showToast}
                />
              )}
              {activeWs === "foundry" && <ModelFoundryWorkspace onToast={showToast} />}
              {activeWs === "flows" && <FlowEngineWorkspace onToast={showToast} />}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="fixed right-6 bottom-6 z-50 flex items-center gap-2 rounded-lg border border-sky-400/35 bg-[#0D121F] px-4 py-2.5 text-xs font-medium text-slate-100 shadow-xl"
          >
            <Check className="h-3.5 w-3.5 text-emerald-400" />
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* BYOK Gemini Key Settings Modal */}
      <AnimatePresence>
        {settingsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-md rounded-2xl border border-white/10 bg-[#0D121F] p-6 shadow-2xl"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                  <KeyRound className="h-4 w-4 text-sky-400" />
                  Bring Your Own Key (BYOK) &amp; Quota
                </div>
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-2 text-xs leading-relaxed text-slate-400">
                Save a personal Google Gemini API key in browser localStorage to bypass the daily
                demo limit (20 requests/day) via the <code className="text-sky-300">X-Gemini-Api-Key</code> header.
              </p>

              <div className="mt-4">
                <label className="mb-1.5 block text-xs font-medium text-slate-300">
                  Google Gemini API Key
                </label>
                <input
                  type="password"
                  value={geminiKey}
                  onChange={(e) => setGeminiKey(e.target.value)}
                  placeholder="AIza..."
                  className="w-full rounded-lg border border-white/10 bg-[#06080F] px-3 py-2 font-mono text-xs text-slate-100 outline-none focus:border-sky-400"
                />
              </div>

              <div className="mt-3 rounded-lg border border-white/[0.06] bg-[#06080F] px-3 py-2 font-mono text-xs text-slate-400">
                Current Mode:{" "}
                <span className="text-sky-400">
                  {geminiKey.trim()
                    ? "BYOK Unlimited"
                    : `Demo Quota (${remainingQuota ?? 20} remaining today)`}
                </span>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  onClick={() => setSettingsOpen(false)}
                  className="rounded-lg border border-white/10 px-4 py-2 text-xs text-slate-300"
                >
                  Cancel
                </button>
                <MagneticButton onClick={saveSettings}>Save Settings</MagneticButton>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
