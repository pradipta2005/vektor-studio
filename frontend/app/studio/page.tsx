"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  BarChart3,
  Check,
  ChevronDown,
  ChevronRight,
  Code2,
  Database,
  FlaskConical,
  FolderGit2,
  GitBranch,
  LayoutDashboard,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Sun,
  Trash2,
  User,
  X,
} from "lucide-react";
import { fetchAccountProfile, fetchHealth } from "@/lib/api";
import { createBrowserSupabase } from "@/lib/supabase/client";
import { useProject } from "@/context/ProjectContext";
import { StudioDockSidebar, type DockNavItem } from "@/components/ui/FloatingDockNav";
import { QuarryLogo } from "@/components/ui/QuarryLogo";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import {
  ProjectOverviewWorkspace,
  type WorkspaceResumeOptions,
} from "@/components/studio/ProjectOverviewWorkspace";
import { DataVaultWorkspace } from "@/components/studio/DataVaultWorkspace";
import { CopilotWorkspace, type PinnedDashboardItem } from "@/components/studio/CopilotWorkspace";
import { ComputeCanvasWorkspace } from "@/components/studio/ComputeCanvasWorkspace";
import { LivePulseWorkspace } from "@/components/studio/LivePulseWorkspace";
import { ModelFoundryWorkspace } from "@/components/studio/ModelFoundryWorkspace";
import { FlowEngineWorkspace } from "@/components/studio/FlowEngineWorkspace";

type WorkspaceId = "overview" | "vault" | "copilot" | "canvas" | "pulse" | "foundry" | "flows";

const STUDIO_NAV: (DockNavItem & { id: WorkspaceId; subtitle: string })[] = [
  { id: "overview", label: "Overview", subtitle: "Project Resume Hub & Telemetry", icon: <LayoutDashboard className="h-4 w-4" /> },
  { id: "vault", label: "Data Vault", subtitle: "Multi-Stage Lakehouse & Lineage", icon: <Database className="h-4 w-4" /> },
  { id: "copilot", label: "Quarry Co-Pilot", subtitle: "Conversational SQL & Python Analyst", icon: <Sparkles className="h-4 w-4" /> },
  { id: "canvas", label: "Compute Canvas", subtitle: "Interactive Python & SQL Notebook", icon: <Code2 className="h-4 w-4" /> },
  { id: "pulse", label: "Live Pulse", subtitle: "Self-Service BI & Pinned Board", icon: <BarChart3 className="h-4 w-4" /> },
  { id: "foundry", label: "Model Foundry", subtitle: "Automated Training & Registry", icon: <FlaskConical className="h-4 w-4" /> },
  { id: "flows", label: "Flow Engine", subtitle: "Visual DAG Orchestrator", icon: <GitBranch className="h-4 w-4" /> },
];

function getInitials(name: string, email: string): string {
  const src = (name || email || "VS").trim();
  const parts = src.split(/[\s@._-]+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return src.slice(0, 2).toUpperCase();
}

export default function StudioWorkbenchPage() {
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const {
    projects,
    activeProjectId,
    activeProject,
    switchProject,
    createNewProject,
    renameProject,
    removeProject,
  } = useProject();

  const [activeWs, setActiveWs] = useState<WorkspaceId>("overview");
  const [collapsed, setCollapsed] = useState(false);
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null);
  const [metadataMode, setMetadataMode] = useState<string>("checking");
  const [pinnedItems, setPinnedItems] = useState<PinnedDashboardItem[]>([]);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Command Search (Ctrl+K) Palette
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");

  // Resume deep-link state populated from ProjectOverviewWorkspace
  const [resumeConvId, setResumeConvId] = useState<string | null>(null);
  const [resumeDashboardId, setResumeDashboardId] = useState<string | null>(null);
  const [resumeTableFqn, setResumeTableFqn] = useState<string | null>(null);
  const [resumeNotebookId, setResumeNotebookId] = useState<string | null>(null);

  const resetResumeTargets = useCallback(() => {
    setResumeConvId(null);
    setResumeDashboardId(null);
    setResumeTableFqn(null);
    setResumeNotebookId(null);
  }, []);

  const handleNavigateFromOverview = useCallback(
    (target: WorkspaceId, opts?: WorkspaceResumeOptions) => {
      resetResumeTargets();
      if (opts?.conversationId) setResumeConvId(opts.conversationId);
      if (opts?.dashboardId) setResumeDashboardId(opts.dashboardId);
      if (opts?.tableFqn) setResumeTableFqn(opts.tableFqn);
      if (opts?.notebookId) setResumeNotebookId(opts.notebookId);
      setActiveWs(target);
    },
    [resetResumeTargets]
  );

  // Project Switcher & Modals
  const [projDropdownOpen, setProjDropdownOpen] = useState(false);
  const [newProjModalOpen, setNewProjModalOpen] = useState(false);
  const [newProjName, setNewProjName] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [manageProjectsOpen, setManageProjectsOpen] = useState(false);
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null);
  const [editingProjId, setEditingProjId] = useState<string | null>(null);
  const [editingProjName, setEditingProjName] = useState("");
  const [busyProj, setBusyProj] = useState(false);

  // User Account Footer Card state
  const [userDisplayName, setUserDisplayName] = useState("Quarry Analyst");
  const [userEmail, setUserEmail] = useState("analyst@quarry.data");
  const [userAvatar, setUserAvatar] = useState("monogram:#38BDF8");

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  useEffect(() => {
    fetchHealth()
      .then((h) => {
        setBackendOnline(true);
        setMetadataMode(h.metadata_mode || "supabase");
      })
      .catch(() => {
        setBackendOnline(false);
        setMetadataMode("offline");
      });

    (async () => {
      try {
        const sb = createBrowserSupabase();
        if (sb) {
          const { data } = await sb.auth.getUser();
          if (data.user) {
            const mail = data.user.email || "";
            setUserEmail(mail);
            const meta = (data.user.user_metadata || {}) as Record<string, string>;
            setUserDisplayName(meta.full_name || mail.split("@")[0] || "Quarry User");
            if (meta.avatar_url) setUserAvatar(meta.avatar_url);
          }
        }
        const prof = await fetchAccountProfile();
        if (prof.profile) {
          if (prof.profile.full_name) setUserDisplayName(prof.profile.full_name);
          if (prof.profile.avatar_url) setUserAvatar(prof.profile.avatar_url);
        }
      } catch {
        // Silent fallback in offline/dev mode
      }
    })();
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const commandActions = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const isDarkTheme = resolvedTheme !== "light";
    const base = [
      ...STUDIO_NAV.map((item) => ({
        id: `ws_${item.id}`,
        group: "Workspaces",
        label: item.label,
        hint: item.subtitle,
        icon: item.icon,
        run: () => {
          setActiveWs(item.id);
          setCmdOpen(false);
        },
      })),
      ...projects.map((p) => ({
        id: `proj_${p.id}`,
        group: "Switch Project",
        label: p.name,
        hint: p.id === activeProjectId ? "Active project" : p.description || "Isolated DuckDB project",
        icon: <FolderGit2 className="h-4 w-4 text-[var(--accent-primary)]" />,
        run: () => {
          handleSwitchProject(p.id);
          setCmdOpen(false);
        },
      })),
      {
        id: "action_new_project",
        group: "Quick Actions",
        label: "Create New Isolated Project",
        hint: "Provision DuckDB lakehouse + Postgres scope",
        icon: <Plus className="h-4 w-4 text-emerald-500" />,
        run: () => {
          setCmdOpen(false);
          setNewProjModalOpen(true);
        },
      },
      {
        id: "action_toggle_theme",
        group: "Quick Actions",
        label: isDarkTheme ? "Switch to Alabaster Daylight Mode" : "Switch to Obsidian Dark Mode",
        hint: "Instant dual-theme switch",
        icon: isDarkTheme ? (
          <Sun className="h-4 w-4 text-amber-500" />
        ) : (
          <Moon className="h-4 w-4 text-indigo-500" />
        ),
        run: () => {
          setTheme(isDarkTheme ? "light" : "dark");
          setCmdOpen(false);
        },
      },
      {
        id: "action_account",
        group: "Quick Actions",
        label: "Open Account & Theme Settings",
        hint: "/studio/account",
        icon: <User className="h-4 w-4 text-[var(--text-secondary)]" />,
        run: () => {
          setCmdOpen(false);
          router.push("/studio/account");
        },
      },
    ];
    if (!q) return base;
    return base.filter(
      (a) =>
        a.label.toLowerCase().includes(q) ||
        a.hint.toLowerCase().includes(q) ||
        a.group.toLowerCase().includes(q)
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cmdQuery, projects, activeProjectId, resolvedTheme]);

  const handlePinItem = (item: PinnedDashboardItem) => {
    setPinnedItems((prev) => {
      if (prev.some((p) => p.id === item.id)) return prev;
      return [...prev, item];
    });
  };

  const handleSwitchProject = (pid: string) => {
    if (pid === activeProjectId) {
      setProjDropdownOpen(false);
      return;
    }
    switchProject(pid);
    setPinnedItems([]);
    resetResumeTargets();
    setActiveWs("overview");
    setProjDropdownOpen(false);
    const chosen = projects.find((p) => p.id === pid);
    if (chosen) showToast(`Switched workspace to "${chosen.name}"`);
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjName.trim()) return;
    setBusyProj(true);
    try {
      const created = await createNewProject(newProjName.trim(), newProjDesc.trim());
      setPinnedItems([]);
      resetResumeTargets();
      setActiveWs("overview");
      setNewProjName("");
      setNewProjDesc("");
      setNewProjModalOpen(false);
      setProjDropdownOpen(false);
      showToast(`Created and activated "${created.name}"`);
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setBusyProj(false);
    }
  };

  const handleRenameProject = async (pid: string) => {
    if (!editingProjName.trim()) return;
    setBusyProj(true);
    try {
      await renameProject(pid, editingProjName.trim());
      setEditingProjId(null);
      showToast("Updated project name");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to rename project");
    } finally {
      setBusyProj(false);
    }
  };

  const handleDeleteProject = async (pid: string) => {
    setBusyProj(true);
    try {
      await removeProject(pid);
      setPinnedItems([]);
      resetResumeTargets();
      setActiveWs("overview");
      setConfirmDeleteProjId(null);
      showToast("Deleted project and all associated DuckDB, storage, and chat data");
    } catch (err) {
      showToast(err instanceof Error ? err.message : "Failed to delete project");
    } finally {
      setBusyProj(false);
    }
  };

  const handleSignOut = async () => {
    const sb = createBrowserSupabase();
    if (sb) {
      await sb.auth.signOut();
    }
    router.push("/login");
  };

  const activeMeta = STUDIO_NAV.find((n) => n.id === activeWs)!;
  const initials = getInitials(userDisplayName, userEmail);
  const isMonogram = !userAvatar || userAvatar.startsWith("monogram:");
  const monogramColor = isMonogram ? userAvatar.replace("monogram:", "") || "#38BDF8" : "#38BDF8";

  return (
    <div className="flex h-dvh w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Collapsible Fixed Full-Height Sidebar */}
      <aside
        className={`flex h-full shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-surface)] transition-all duration-200 ease-editorial ${
          collapsed ? "w-16" : "w-60"
        }`}
      >
        {/* Top Zone: Brand Logo, Collapse Toggle & Project Switcher */}
        <div className="shrink-0 p-3 pb-1">
          {/* Brand Row */}
          <div className="mb-3 flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
            <Link href="/" className="flex items-center gap-2 overflow-hidden">
              <QuarryLogo className="h-7 w-7 shrink-0" />
              {!collapsed && (
                <span className="truncate text-sm font-bold tracking-tight text-slate-900 dark:text-slate-50">
                  Quarry
                </span>
              )}
            </Link>
            <button
              onClick={() => setCollapsed((p) => !p)}
              className="rounded-md p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
              title="Toggle Sidebar"
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Project Switcher Dropdown */}
          <div className="relative mb-1">
            <button
              onClick={() =>
                collapsed ? setManageProjectsOpen(true) : setProjDropdownOpen((p) => !p)
              }
              title={activeProject?.name || "Switch Project"}
              className="flex w-full items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-left shadow-sm transition-colors hover:border-sky-400/60 dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none dark:hover:border-sky-400/40"
            >
              <div className="flex min-w-0 items-center gap-2">
                <FolderGit2 className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
                {!collapsed && (
                  <div className="min-w-0">
                    <div className="text-[10px] font-medium uppercase tracking-wider text-slate-500">
                      Project
                    </div>
                    <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {activeProject?.name || "Default Workspace"}
                    </div>
                  </div>
                )}
              </div>
              {!collapsed && <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />}
            </button>

            {projDropdownOpen && !collapsed && (
              <div className="absolute right-0 left-0 z-40 mt-1.5 rounded-xl border border-slate-200 bg-white p-1.5 shadow-xl dark:border-white/10 dark:bg-[#0D121F] dark:shadow-2xl">
                <div className="max-h-48 space-y-0.5 overflow-y-auto">
                  {projects.map((p) => {
                    const isActive = p.id === activeProjectId;
                    return (
                      <button
                        key={p.id}
                        onClick={() => handleSwitchProject(p.id)}
                        className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs transition-colors ${
                          isActive
                            ? "bg-sky-50 font-semibold text-sky-700 dark:bg-sky-400/15 dark:text-sky-300"
                            : "text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/[0.05]"
                        }`}
                      >
                        <span className="truncate">{p.name}</span>
                        {isActive && <Check className="h-3 w-3 shrink-0" />}
                      </button>
                    );
                  })}
                </div>

                <div className="mt-1.5 space-y-1 border-t border-slate-200 pt-1.5 dark:border-white/[0.08]">
                  <button
                    onClick={() => {
                      setProjDropdownOpen(false);
                      setNewProjModalOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-sky-600 hover:bg-sky-50 dark:text-sky-300 dark:hover:bg-sky-400/10"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    + New Project
                  </button>
                  <button
                    onClick={() => {
                      setProjDropdownOpen(false);
                      setManageProjectsOpen(true);
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.05] dark:hover:text-slate-200"
                  >
                    <Settings2 className="h-3.5 w-3.5" />
                    Manage / Delete Projects
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Middle Zone: Scrollable Navigation Items */}
        <div className="flex-1 overflow-y-auto px-3 py-2">
          <StudioDockSidebar
            items={STUDIO_NAV}
            activeId={activeWs}
            onSelect={(id) => setActiveWs(id as WorkspaceId)}
            collapsed={collapsed}
          />
        </div>

        {/* Bottom Zone: Anchored User Account Profile Card & Sign Out */}
        <div className="mt-auto shrink-0 border-t border-[var(--border-subtle)] p-3">
          {collapsed ? (
            <div className="flex flex-col items-center gap-2">
              <Link href="/studio/account" title={`${userDisplayName} — Account Settings`}>
                {isMonogram ? (
                  <div
                    className="flex h-8 w-8 items-center justify-center rounded-full font-mono text-xs font-bold text-[#06080F]"
                    style={{ backgroundColor: monogramColor }}
                  >
                    {initials}
                  </div>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={userAvatar}
                    alt={userDisplayName}
                    className="h-8 w-8 rounded-full border border-slate-300 object-cover dark:border-white/15"
                  />
                )}
              </Link>
              <button
                onClick={handleSignOut}
                title="Sign Out"
                className="rounded-md p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
              <Link href="/studio/account" className="group flex min-w-0 flex-1 items-center gap-2.5">
                {isMonogram ? (
                  <div
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold text-[#06080F]"
                    style={{ backgroundColor: monogramColor }}
                  >
                    {initials}
                  </div>
                ) : (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    src={userAvatar}
                    alt={userDisplayName}
                    className="h-8 w-8 shrink-0 rounded-full border border-slate-300 object-cover dark:border-white/15"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="truncate text-xs font-semibold text-slate-900 group-hover:text-sky-600 dark:text-slate-100 dark:group-hover:text-sky-300">
                    {userDisplayName}
                  </div>
                  <div className="truncate font-mono text-[10px] text-slate-500">{userEmail}</div>
                </div>
              </Link>
              <button
                onClick={handleSignOut}
                title="Sign Out"
                className="rounded-md p-1.5 text-slate-500 transition-colors hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-400"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Studio Content */}
      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden">
        {/* Top Workspace Command Header */}
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg-glass)] px-6 backdrop-blur-md">
          <div className="flex min-w-0 items-center gap-2">
            <span className="hidden truncate font-mono text-xs text-[var(--text-muted)] sm:inline">
              {activeProject?.name || "Default Workspace"}
            </span>
            <ChevronRight className="hidden h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] sm:inline" />
            <h1 className="truncate text-sm font-semibold tracking-tight text-[var(--text-primary)] sm:text-base">
              {activeMeta.label}
            </h1>
            <span className="hidden truncate text-xs text-[var(--text-secondary)] xl:inline">
              &bull; {activeMeta.subtitle}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {/* Command Search (Ctrl+K) Button */}
            <button
              type="button"
              onClick={() => {
                setCmdQuery("");
                setCmdOpen(true);
              }}
              className="hidden items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs text-[var(--text-secondary)] shadow-sm transition-colors hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] md:inline-flex"
            >
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)]" />
              <span>Command Search...</span>
              <kbd className="rounded border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                Ctrl K
              </kbd>
            </button>

            {pinnedItems.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveWs("pulse")}
                className="rounded-full border border-[var(--accent-primary)]/30 bg-[var(--accent-primary)]/10 px-2.5 py-0.5 font-mono text-[11px] text-[var(--accent-primary)]"
              >
                {pinnedItems.length} pinned
              </button>
            )}

            {/* Live Backend / Supabase Sync Pill */}
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[11px] text-[var(--text-secondary)]">
              <span
                className={`h-2 w-2 rounded-full ${
                  backendOnline === true
                    ? "bg-emerald-500"
                    : backendOnline === false
                    ? "bg-rose-500"
                    : "bg-amber-400"
                }`}
              />
              <span className="hidden sm:inline">
                {backendOnline === true
                  ? metadataMode === "supabase"
                    ? "Supabase Synced"
                    : "DuckDB Online"
                  : backendOnline === false
                  ? "Backend Offline (:8000)"
                  : "Syncing..."}
              </span>
            </div>

            <ThemeToggle />
          </div>
        </header>

        {/* Animated Workspace Container keyed by (activeWs, activeProjectId) */}
        <main
          className={
            activeWs === "copilot"
              ? "flex-1 overflow-hidden p-6"
              : "flex-1 overflow-y-auto overflow-x-hidden p-6"
          }
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activeWs}-${activeProjectId || "default"}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className={activeWs === "copilot" ? "h-full" : undefined}
            >
              {activeWs === "overview" && (
                <ProjectOverviewWorkspace
                  projectId={activeProjectId}
                  projectName={activeProject?.name || "Active Workspace"}
                  projectDescription={activeProject?.description}
                  onNavigate={handleNavigateFromOverview}
                  onToast={showToast}
                />
              )}
              {activeWs === "vault" && (
                <DataVaultWorkspace onToast={showToast} initialTableFqn={resumeTableFqn} />
              )}
              {activeWs === "copilot" && (
                <CopilotWorkspace
                  onPinItem={handlePinItem}
                  onToast={showToast}
                  initialConversationId={resumeConvId}
                />
              )}
              {activeWs === "canvas" && (
                <ComputeCanvasWorkspace
                  onToast={showToast}
                  initialNotebookId={resumeNotebookId}
                />
              )}
              {activeWs === "pulse" && (
                <LivePulseWorkspace
                  pinnedItems={pinnedItems}
                  onRemovePinned={(id) =>
                    setPinnedItems((prev) => prev.filter((p) => p.id !== id))
                  }
                  onToast={showToast}
                  initialDashboardId={resumeDashboardId}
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
            className="fixed right-6 bottom-6 z-50 flex items-center gap-2 rounded-lg border border-sky-300 bg-white px-4 py-2.5 text-xs font-medium text-slate-900 shadow-xl dark:border-sky-400/35 dark:bg-[#0D121F] dark:text-slate-100"
          >
            <Check className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {toastMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* + New Project Modal */}
      <AnimatePresence>
        {newProjModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm dark:bg-black/70"
          >
            <motion.form
              onSubmit={handleCreateProject}
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#0D121F]"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <FolderGit2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Create Isolated Project Workspace
                </div>
                <button
                  type="button"
                  onClick={() => setNewProjModalOpen(false)}
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Each project gets an isolated DuckDB Lakehouse file, custom Medallion layers, Live
                Pulse boards, Flows, and Co-Pilot conversation history.
              </p>

              <div className="mt-4 space-y-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Project Name
                  </label>
                  <input
                    required
                    value={newProjName}
                    onChange={(e) => setNewProjName(e.target.value)}
                    placeholder="Q4 Revenue Forecasting"
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100 dark:focus:border-sky-400"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Description (Optional)
                  </label>
                  <textarea
                    rows={2}
                    value={newProjDesc}
                    onChange={(e) => setNewProjDesc(e.target.value)}
                    placeholder="Enterprise regional sales & margin analytics..."
                    className="w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-900 outline-none focus:border-sky-500 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-100 dark:focus:border-sky-400"
                  />
                </div>
              </div>

              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setNewProjModalOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-2 text-xs text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                >
                  Cancel
                </button>
                <MagneticButton type="submit" disabled={busyProj}>
                  {busyProj ? "Creating..." : "Create Project"}
                </MagneticButton>
              </div>
            </motion.form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Manage / Delete Projects Modal */}
      <AnimatePresence>
        {manageProjectsOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm dark:bg-black/75"
          >
            <motion.div
              initial={{ scale: 0.96, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.96, opacity: 0 }}
              className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-white/10 dark:bg-[#0D121F]"
            >
              <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-white/[0.08]">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                  <Settings2 className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                  Manage Projects ({projects.length})
                </div>
                <button
                  onClick={() => {
                    setManageProjectsOpen(false);
                    setConfirmDeleteProjId(null);
                    setEditingProjId(null);
                  }}
                  className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
                {projects.map((p) => {
                  const isDeleting = confirmDeleteProjId === p.id;
                  const isEditing = editingProjId === p.id;
                  const isActive = p.id === activeProjectId;

                  return (
                    <div
                      key={p.id}
                      className="rounded-xl border border-slate-200 bg-slate-50 p-3 dark:border-white/[0.08] dark:bg-[#06080F]"
                    >
                      <div className="flex items-center justify-between gap-2">
                        {isEditing ? (
                          <div className="flex flex-1 items-center gap-2">
                            <input
                              value={editingProjName}
                              onChange={(e) => setEditingProjName(e.target.value)}
                              className="flex-1 rounded border border-sky-400/60 bg-white px-2.5 py-1 text-xs text-slate-900 outline-none dark:border-sky-400/40 dark:bg-[#0D121F] dark:text-slate-100"
                            />
                            <button
                              onClick={() => handleRenameProject(p.id)}
                              disabled={busyProj}
                              className="preserve-white rounded bg-sky-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-sky-500"
                            >
                              Save
                            </button>
                            <button
                              onClick={() => setEditingProjId(null)}
                              className="text-xs text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                                  {p.name}
                                </span>
                                {isActive && (
                                  <span className="rounded-full bg-sky-100 px-2 py-0.5 font-mono text-[10px] font-medium text-sky-700 dark:bg-sky-400/15 dark:text-sky-300">
                                    Active
                                  </span>
                                )}
                              </div>
                              {p.description && (
                                <p className="mt-0.5 truncate text-[11px] text-slate-500">
                                  {p.description}
                                </p>
                              )}
                            </div>

                            <div className="flex shrink-0 items-center gap-1.5">
                              {!isActive && (
                                <button
                                  onClick={() => {
                                    handleSwitchProject(p.id);
                                    setManageProjectsOpen(false);
                                  }}
                                  className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:border-sky-400/50 dark:border-white/10 dark:bg-transparent dark:text-slate-300 dark:hover:border-sky-400/40"
                                >
                                  Open
                                </button>
                              )}
                              <button
                                onClick={() => {
                                  setEditingProjId(p.id);
                                  setEditingProjName(p.name);
                                }}
                                className="rounded border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-700 hover:border-slate-300 dark:border-white/10 dark:bg-transparent dark:text-slate-300 dark:hover:border-white/25"
                              >
                                Rename
                              </button>
                              <button
                                onClick={() => setConfirmDeleteProjId(isDeleting ? null : p.id)}
                                className="rounded p-1.5 text-slate-500 hover:bg-rose-500/15 hover:text-rose-500 dark:hover:text-rose-400"
                                title="Delete Project"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        )}
                      </div>

                      {isDeleting && (
                        <div className="mt-3 rounded-lg border border-rose-300 bg-rose-50 p-3 text-xs dark:border-rose-500/35 dark:bg-rose-500/10">
                          <div className="flex items-center gap-1.5 font-semibold text-rose-700 dark:text-rose-300">
                            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                            Permanent Cascading Project Deletion
                          </div>
                          <p className="mt-1 text-[11px] leading-relaxed text-rose-700/90 dark:text-rose-200/90">
                            Deleting &ldquo;{p.name}&rdquo; permanently removes all its DuckDB
                            datasets, Supabase Storage uploads, Live Pulse dashboards, Flow Engine
                            pipelines, and Co-Pilot chat history.
                          </p>
                          <div className="mt-2.5 flex justify-end gap-2">
                            <button
                              onClick={() => setConfirmDeleteProjId(null)}
                              className="rounded border border-slate-300 bg-white px-3 py-1 text-[11px] text-slate-700 dark:border-white/15 dark:bg-transparent dark:text-slate-300"
                            >
                              Cancel
                            </button>
                            <button
                              onClick={() => handleDeleteProject(p.id)}
                              disabled={busyProj}
                              className="preserve-white rounded bg-rose-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                            >
                              {busyProj ? "Deleting..." : "Confirm Permanent Delete"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="mt-5 flex items-center justify-between border-t border-slate-200 pt-4 dark:border-white/[0.08]">
                <button
                  onClick={() => {
                    setManageProjectsOpen(false);
                    setNewProjModalOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-sky-600 hover:text-sky-500 dark:text-sky-400 dark:hover:text-sky-300"
                >
                  <Plus className="h-3.5 w-3.5" />
                  New Project
                </button>
                <button
                  onClick={() => setManageProjectsOpen(false)}
                  className="rounded-lg border border-slate-200 px-4 py-1.5 text-xs text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.04]"
                >
                  Done
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Command Search Palette (Ctrl+K) */}
      <AnimatePresence>
        {cmdOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setCmdOpen(false)}
            className="fixed inset-0 z-50 flex items-start justify-center bg-black/55 p-4 pt-20 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.97, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.97, y: -8 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              onClick={(e) => e.stopPropagation()}
              className="vektor-card w-full max-w-lg overflow-hidden rounded-2xl shadow-2xl"
            >
              <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3">
                <Search className="h-4 w-4 text-[var(--accent-primary)]" />
                <input
                  autoFocus
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                  placeholder="Jump to module, project, theme, or action..."
                  className="w-full bg-transparent text-sm text-[var(--text-primary)] outline-none placeholder:text-[var(--text-muted)]"
                />
                <button
                  type="button"
                  onClick={() => setCmdOpen(false)}
                  className="rounded px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                >
                  ESC
                </button>
              </div>

              <div className="max-h-80 space-y-1 overflow-y-auto p-2">
                {commandActions.length === 0 ? (
                  <div className="py-8 text-center text-xs text-[var(--text-muted)]">
                    No matching commands found.
                  </div>
                ) : (
                  commandActions.map((act) => (
                    <button
                      key={act.id}
                      type="button"
                      onClick={act.run}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition-colors hover:bg-[var(--bg-elevated)]"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0">{act.icon}</span>
                        <div className="min-w-0">
                          <div className="truncate text-xs font-medium text-[var(--text-primary)]">
                            {act.label}
                          </div>
                          <div className="truncate text-[11px] text-[var(--text-muted)]">
                            {act.hint}
                          </div>
                        </div>
                      </div>
                      <span className="shrink-0 rounded bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                        {act.group}
                      </span>
                    </button>
                  ))
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
