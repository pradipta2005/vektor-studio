"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ChevronDown,
  ChevronRight,
  Database,
  History,
  Layers,
  MessageSquarePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  RefreshCw,
  RotateCcw,
  Send,
  ShieldCheck,
  Sparkles,
  Terminal,
  Trash2,
  X,
} from "lucide-react";
import {
  chatCopilotStream,
  deleteConversation,
  deleteProjectConversations,
  fetchConversation,
  fetchDatasets,
  fetchProjectConversations,
  type CatalogTableMeta,
  type ConversationMessageRecord,
  type ConversationRecord,
  type CopilotChatResponse,
  type LayerMeta,
} from "@/lib/api";
import { useProject } from "@/context/ProjectContext";
import { MagneticButton } from "@/components/ui/MagneticButton";
import { PlotlyChart } from "@/components/ui/PlotlyChart";

export interface PinnedDashboardItem {
  id: string;
  kind: "kpi" | "chart";
  title: string;
  value?: string;
  delta?: string;
  figure_json?: { data: Record<string, unknown>[]; layout: Record<string, unknown> };
  pinnedAt: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  response?: CopilotChatResponse;
  scopeSummary?: string;
}

const SAMPLE_PROMPTS = [
  "Summarize total sales and profit by category, plot a bar chart, and publish KPI cards.",
  "Audit my cleaned dataset for negative profit rows or statistical outliers with a scatter plot.",
  "Rank the top segments by order volume and revenue and highlight the fastest-growing group.",
];

function formatShortTime(iso?: string): string {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric" }) +
      " " +
      d.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  } catch {
    return "";
  }
}

function hydrateMessage(m: ConversationMessageRecord): ChatMessage {
  const art = m.artifacts_json || {};
  if (m.role === "user") {
    const layers = art.selected_layers || [];
    const tables = art.selected_tables || [];
    const scopeParts = [
      layers.length ? `Layers: ${layers.join(", ")}` : "",
      tables.length ? `Tables: ${tables.join(", ")}` : "",
    ].filter(Boolean);
    return {
      id: m.id,
      role: "user",
      content: m.content,
      scopeSummary: scopeParts.length ? scopeParts.join(" • ") : undefined,
    };
  }

  const scope = art.scope;
  const scopeParts = [
    scope?.selected_layers?.length ? `Layers: ${scope.selected_layers.join(", ")}` : "",
    scope?.selected_tables?.length ? `Tables: ${scope.selected_tables.join(", ")}` : "",
  ].filter(Boolean);

  return {
    id: m.id,
    role: "assistant",
    content: m.content,
    scopeSummary: scopeParts.length ? scopeParts.join(" • ") : "Full Lakehouse",
    response: {
      conversation_id: m.conversation_id,
      summary: m.content,
      kpis: art.kpis || [],
      figures: art.figures || [],
      sql_queries: art.sql_queries || [],
      python_steps: art.python_steps || [],
      logs: art.logs || [],
      execution_time: art.execution_time ?? 0,
      model_used: art.model_used || "openrouter-router",
      error: art.error ?? null,
    },
  };
}

export function CopilotWorkspace({
  onPinItem,
  onToast,
  initialConversationId,
}: {
  onPinItem: (item: PinnedDashboardItem) => void;
  onToast: (msg: string) => void;
  initialConversationId?: string | null;
}) {
  const { activeProjectId, activeProject } = useProject();

  // Persistent Conversations Sidebar
  const [historyOpen, setHistoryOpen] = useState(true);
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [loadingConv, setLoadingConv] = useState(false);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  // Thread state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState<string>("Analyzing schema & generating query...");
  const [openDrawer, setOpenDrawer] = useState<Record<string, boolean>>({});

  // Context Scope Selector state
  const [layers, setLayers] = useState<LayerMeta[]>([]);
  const [catalogTables, setCatalogTables] = useState<CatalogTableMeta[]>([]);
  const [selectedLayers, setSelectedLayers] = useState<string[]>([]);
  const [selectedTables, setSelectedTables] = useState<string[]>([]);

  const loadScopeOptions = useCallback(async () => {
    try {
      const res = await fetchDatasets();
      const layerList = res.layers || [
        { layer_name: "bronze", layer_order: 1, description: "" },
        { layer_name: "silver", layer_order: 2, description: "" },
        { layer_name: "gold", layer_order: 3, description: "" },
      ];
      setLayers(layerList);
      const flat = layerList.flatMap((l) => res.catalog[l.layer_name] || []);
      setCatalogTables(flat);
    } catch {
      // Ignore silent preload failures when offline
    }
  }, []);

  const loadConversationsList = useCallback(async () => {
    if (!activeProjectId) return;
    try {
      const res = await fetchProjectConversations(activeProjectId);
      setConversations(res.conversations || []);
    } catch {
      // Ignore offline error
    }
  }, [activeProjectId]);

  const handleSelectConversation = useCallback(async (convId: string) => {
    setLoadingConv(true);
    try {
      const data = await fetchConversation(convId);
      setActiveConvId(convId);
      setMessages((data.messages || []).map(hydrateMessage));
      setOpenDrawer({});
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to load conversation");
    } finally {
      setLoadingConv(false);
    }
  }, [onToast]);

  useEffect(() => {
    loadScopeOptions();
    loadConversationsList();
  }, [loadScopeOptions, loadConversationsList]);

  useEffect(() => {
    if (initialConversationId) {
      void handleSelectConversation(initialConversationId);
    }
  }, [initialConversationId, handleSelectConversation]);

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setOpenDrawer({});
  };

  const handleDeleteConversation = async (e: React.MouseEvent, convId: string) => {
    e.stopPropagation();
    try {
      await deleteConversation(convId);
      setConversations((prev) => prev.filter((c) => c.id !== convId));
      if (activeConvId === convId) {
        handleNewChat();
      }
      onToast("Deleted conversation");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to delete conversation");
    }
  };

  const handleClearProjectHistory = async () => {
    if (!activeProjectId) return;
    try {
      await deleteProjectConversations(activeProjectId);
      setConversations([]);
      handleNewChat();
      setConfirmClearAll(false);
      onToast("Cleared all Co-Pilot conversations for this project");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Failed to clear history");
    }
  };

  const toggleLayer = (layerName: string) => {
    setSelectedLayers((prev) =>
      prev.includes(layerName)
        ? prev.filter((l) => l !== layerName)
        : [...prev, layerName]
    );
  };

  const addTableScope = (fqn: string) => {
    if (!fqn || selectedTables.includes(fqn)) return;
    setSelectedTables((prev) => [...prev, fqn]);
  };

  const resetScope = () => {
    setSelectedLayers([]);
    setSelectedTables([]);
  };

  const hasScope = selectedLayers.length > 0 || selectedTables.length > 0;
  const visibleTablesForPicker =
    selectedLayers.length > 0
      ? catalogTables.filter((t) => selectedLayers.includes(t.schema.toLowerCase()))
      : catalogTables;

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const scopeLabel = hasScope
      ? [
          selectedLayers.length ? `Layers: ${selectedLayers.join(", ")}` : "",
          selectedTables.length ? `Tables: ${selectedTables.join(", ")}` : "",
        ]
          .filter(Boolean)
          .join(" • ")
      : "Full Lakehouse";

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: trimmed,
      scopeSummary: scopeLabel,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setLoadingStage("Analyzing schema & generating query...");

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await chatCopilotStream(trimmed, {
        chatHistory: historyPayload,
        selectedLayers,
        selectedTables,
        conversationId: activeConvId || undefined,
        projectId: activeProjectId || undefined,
        onStage: (stage) => setLoadingStage(stage),
      });

      if (res.conversation_id) {
        setActiveConvId(res.conversation_id);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          content: res.summary,
          response: res,
          scopeSummary: scopeLabel,
        },
      ]);
      loadConversationsList();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Co-Pilot execution failed.";
      onToast(msg);
      setMessages((prev) => [
        ...prev,
        {
          id: `e_${Date.now()}`,
          role: "assistant",
          content: `Error: ${msg}`,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex h-full gap-4 overflow-hidden">
      {/* Collapsible Left Persistent Conversations Sidebar */}
      {historyOpen ? (
        <aside className="flex w-64 shrink-0 flex-col rounded-xl border border-slate-200 bg-white p-3 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
          <div className="mb-3 flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-white/[0.08]">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 dark:text-slate-200">
              <History className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              Conversations
            </span>
            <button
              onClick={() => setHistoryOpen(false)}
              title="Collapse Conversations"
              className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-white/[0.06] dark:hover:text-white"
            >
              <PanelLeftClose className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            onClick={handleNewChat}
            className="mb-3 inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-2 text-xs font-medium text-sky-700 transition-colors hover:bg-sky-100 dark:border-sky-400/35 dark:bg-sky-400/10 dark:text-sky-300 dark:hover:bg-sky-400/20"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            + New Chat
          </button>

          <div className="flex-1 space-y-1.5 overflow-y-auto pr-1">
            {conversations.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-200 p-3 text-center text-[11px] text-slate-500 dark:border-white/[0.08]">
                No saved chats in{" "}
                <span className="font-medium text-slate-700 dark:text-slate-300">{activeProject?.name || "this project"}</span> yet.
              </div>
            ) : (
              conversations.map((conv) => {
                const isActive = activeConvId === conv.id;
                return (
                  <div
                    key={conv.id}
                    onClick={() => handleSelectConversation(conv.id)}
                    className={`group flex cursor-pointer items-start justify-between gap-2 rounded-lg border px-2.5 py-2 transition-colors ${
                      isActive
                        ? "border-sky-400/60 bg-sky-50 text-slate-900 dark:border-sky-400/40 dark:bg-sky-400/10 dark:text-slate-100"
                        : "border-transparent bg-slate-50/80 text-slate-700 hover:border-slate-200 hover:bg-slate-100 dark:bg-[#06080F]/60 dark:text-slate-300 dark:hover:border-white/10 dark:hover:bg-[#06080F]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-medium">{conv.title || "New Analysis"}</div>
                      <div className="mt-0.5 font-mono text-[10px] text-slate-500">
                        {formatShortTime(conv.updated_at)}
                      </div>
                    </div>
                    <button
                      onClick={(e) => handleDeleteConversation(e, conv.id)}
                      title="Delete conversation"
                      className="rounded p-1 text-slate-400 opacity-75 transition-opacity hover:bg-rose-500/15 hover:text-rose-500 group-hover:opacity-100 dark:text-slate-600 dark:hover:text-rose-400"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          {conversations.length > 0 && (
            <div className="mt-3 border-t border-slate-200 pt-2.5 dark:border-white/[0.08]">
              {!confirmClearAll ? (
                <button
                  onClick={() => setConfirmClearAll(true)}
                  className="w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-[11px] text-slate-600 transition-colors hover:border-rose-300 hover:text-rose-600 dark:border-white/10 dark:text-slate-400 dark:hover:border-rose-500/30 dark:hover:text-rose-300"
                >
                  Clear Project History
                </button>
              ) : (
                <div className="space-y-1.5 rounded-lg border border-rose-300 bg-rose-50 p-2 text-[11px] dark:border-rose-500/30 dark:bg-rose-500/10">
                  <p className="text-rose-700 dark:text-rose-200">Delete all {conversations.length} thread(s)?</p>
                  <div className="flex gap-1.5">
                    <button
                      onClick={handleClearProjectHistory}
                      className="preserve-white flex-1 rounded bg-rose-600 py-1 font-semibold text-white hover:bg-rose-500"
                    >
                      Confirm
                    </button>
                    <button
                      onClick={() => setConfirmClearAll(false)}
                      className="flex-1 rounded border border-slate-300 bg-white py-1 text-slate-700 dark:border-white/15 dark:bg-transparent dark:text-slate-300"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </aside>
      ) : (
        <div className="flex flex-col items-center">
          <button
            onClick={() => setHistoryOpen(true)}
            title="Show Conversations"
            className="rounded-xl border border-slate-200 bg-white p-2.5 text-slate-600 shadow-sm hover:border-sky-400/60 hover:text-sky-600 dark:border-white/[0.08] dark:bg-[#0D121F] dark:text-slate-400 dark:shadow-none dark:hover:border-sky-400/40 dark:hover:text-sky-300"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Co-Pilot Chat Column */}
      <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
        <div className="flex-1 space-y-5 overflow-y-auto pr-1">
          {loadingConv && (
            <div className="space-y-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <div className="flex items-center gap-2 text-xs text-[var(--accent-primary)]">
                <span className="h-2 w-2 animate-ping rounded-full bg-[var(--accent-primary)]" />
                Restoring conversation messages &amp; Plotly visualizations...
              </div>
              <div className="skeleton-shimmer h-14 w-full rounded-lg" />
              <div className="skeleton-shimmer h-28 w-full rounded-lg" />
            </div>
          )}

          {!loadingConv && messages.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-sky-600 dark:text-sky-400">
                  <Sparkles className="h-4 w-4" />
                  DataFjord Co-Pilot &bull; Single-Pass OpenRouter ReAct Engine
                </div>
                {activeProject && (
                  <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 font-mono text-[11px] text-slate-600 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400">
                    Project: {activeProject.name}
                  </span>
                )}
              </div>
              <h3 className="mt-2 text-lg font-semibold text-slate-900 dark:text-slate-50">
                Ask natural-language questions across your DuckDB Medallion tables.
              </h3>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                Schemas &amp; 3 sample rows are pre-loaded automatically, and all queries, charts,
                and KPI cards persist inside your active project thread.
              </p>
              <div className="mt-4 grid gap-2.5 md:grid-cols-3">
                {SAMPLE_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => sendPrompt(p)}
                    className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-left text-xs text-slate-700 transition-colors hover:border-sky-400/60 hover:bg-sky-50/40 hover:text-slate-900 dark:border-white/[0.08] dark:bg-[#06080F] dark:text-slate-300 dark:hover:border-sky-400/40 dark:hover:text-white"
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl border p-5 ${
                m.role === "user"
                  ? "ml-auto max-w-2xl border-sky-300 bg-sky-50 dark:border-sky-400/25 dark:bg-sky-400/10"
                  : "border-slate-200 bg-white shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none"
              }`}
            >
              {m.role === "user" ? (
                <div>
                  <p className="text-sm text-slate-900 dark:text-slate-100">{m.content}</p>
                  {m.scopeSummary && (
                    <div className="mt-1.5 font-mono text-[10px] text-sky-700 dark:text-sky-300/80">
                      Scope: {m.scopeSummary}
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-4">
                  {m.response && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2.5 font-mono text-[11px] text-slate-500 dark:border-white/[0.06] dark:text-slate-400">
                      <span className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        Verified in {m.response.execution_time}s &bull; {m.response.model_used}
                        {m.scopeSummary ? ` • ${m.scopeSummary}` : ""}
                      </span>
                      <span>
                        {m.response.sql_queries.length} SQL &bull; {m.response.python_steps.length} Python
                      </span>
                    </div>
                  )}

                  {/* KPI Cards */}
                  {m.response && m.response.kpis.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                      {m.response.kpis.map((kpi) => (
                        <div
                          key={kpi.id}
                          className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 dark:border-white/[0.08] dark:bg-[#06080F]"
                        >
                          <div className="text-[10px] uppercase tracking-wider text-slate-500 dark:text-slate-400">
                            {kpi.label}
                          </div>
                          <div className="mt-1 font-mono text-xl font-bold text-slate-900 dark:text-slate-50">
                            {kpi.value}
                          </div>
                          {kpi.delta && (
                            <div className="mt-0.5 text-xs text-sky-600 dark:text-sky-400">{kpi.delta}</div>
                          )}
                          <button
                            onClick={() => {
                              onPinItem({
                                id: kpi.id,
                                kind: "kpi",
                                title: kpi.label,
                                value: kpi.value,
                                delta: kpi.delta,
                                pinnedAt: new Date().toLocaleTimeString(),
                              });
                              onToast(`Pinned "${kpi.label}" to Live Pulse`);
                            }}
                            className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:text-sky-500 dark:text-sky-400 dark:hover:text-sky-300"
                          >
                            <Pin className="h-3 w-3" />
                            Pin to Live Pulse
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Plotly Charts */}
                  {m.response &&
                    m.response.figures.map((figItem, fIdx) => (
                      <div
                        key={fIdx}
                        className="rounded-lg border border-slate-200 bg-slate-50/70 p-3 dark:border-white/[0.08] dark:bg-[#06080F]/70"
                      >
                        <PlotlyChart figure={figItem.figure_json} height={330} />
                        <div className="mt-2 flex justify-end">
                          <button
                            onClick={() => {
                              const layoutTitle = (
                                figItem.figure_json.layout?.title as { text?: string } | undefined
                              )?.text;
                              const title = layoutTitle || `Co-Pilot Visual #${fIdx + 1}`;
                              onPinItem({
                                id: `cp_fig_${m.id}_${fIdx}`,
                                kind: "chart",
                                title,
                                figure_json: figItem.figure_json,
                                pinnedAt: new Date().toLocaleTimeString(),
                              });
                              onToast(`Pinned "${title}" to Live Pulse`);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-sky-300 bg-sky-50 px-3 py-1 text-xs font-medium text-sky-700 hover:bg-sky-100 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300 dark:hover:bg-sky-400/20"
                          >
                            <Pin className="h-3.5 w-3.5" />
                            Pin to Live Pulse
                          </button>
                        </div>
                      </div>
                    ))}

                  {/* Narrative Summary */}
                  <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                    {m.content}
                  </div>

                  {/* Collapsible SQL & AST Python Audit Drawer */}
                  {m.response &&
                    (m.response.sql_queries.length > 0 || m.response.python_steps.length > 0) && (
                      <div className="rounded-lg border border-slate-200 bg-slate-50 dark:border-white/[0.08] dark:bg-[#06080F]">
                        <button
                          onClick={() =>
                            setOpenDrawer((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                          }
                          className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                        >
                          <span className="flex items-center gap-2 font-mono">
                            <Terminal className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                            Inspect Executed SQL &amp; AST-Verified Python
                          </span>
                          {openDrawer[m.id] ? (
                            <ChevronDown className="h-4 w-4" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </button>

                        {openDrawer[m.id] && (
                          <div className="space-y-3 border-t border-slate-200 p-3.5 font-mono text-xs dark:border-white/[0.08]">
                            {m.response.sql_queries.map((q, idx) => (
                              <div key={idx} className="space-y-1">
                                <div className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">SQL #{idx + 1}</div>
                                <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-2.5 text-slate-800 dark:border-transparent dark:bg-[#0D121F] dark:text-slate-200">
                                  {q.sql}
                                </pre>
                                <pre className="max-h-36 overflow-auto rounded bg-slate-100 p-2 text-[11px] text-slate-600 dark:bg-[#0D121F]/60 dark:text-slate-400">
                                  {q.output}
                                </pre>
                              </div>
                            ))}
                            {m.response.python_steps.map((p, idx) => (
                              <div key={idx} className="space-y-1">
                                <div className="text-[11px] font-semibold text-sky-600 dark:text-sky-400">
                                  AST-Verified Python #{idx + 1}
                                </div>
                                <pre className="overflow-x-auto rounded border border-slate-200 bg-white p-2.5 text-slate-800 dark:border-transparent dark:bg-[#0D121F] dark:text-slate-200">
                                  {p.code}
                                </pre>
                                <pre className="max-h-36 overflow-auto rounded bg-slate-100 p-2 text-[11px] text-slate-600 dark:bg-[#0D121F]/60 dark:text-slate-400">
                                  {p.output}
                                </pre>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                </div>
              )}
            </div>
          ))}

          {loading && (
            <div className="space-y-2.5 rounded-xl border border-[var(--accent-primary)]/35 bg-[var(--bg-surface)] p-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 text-xs font-medium text-[var(--accent-primary)]">
                  <span className="h-2.5 w-2.5 animate-ping rounded-full bg-[var(--accent-primary)]" />
                  <span>{loadingStage}</span>
                </div>
                <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                  Single-Pass Mode
                </span>
              </div>
              <div className="skeleton-shimmer h-4 w-2/3 rounded" />
              <div className="skeleton-shimmer h-16 w-full rounded-lg" />
            </div>
          )}
        </div>

        {/* Layer & Dataset Scope Selector Bar + Composer */}
        <div className="space-y-2">
          <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="mr-1 flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  <Layers className="h-3 w-3 text-sky-600 dark:text-sky-400" />
                  Scope:
                </span>
                <button
                  type="button"
                  onClick={resetScope}
                  className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] transition-colors ${
                    !hasScope
                      ? "border-sky-400/60 bg-sky-50 text-sky-700 dark:border-sky-400/40 dark:bg-sky-400/15 dark:text-sky-300"
                      : "border-slate-200 bg-slate-50 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400 dark:hover:text-slate-200"
                  }`}
                >
                  All Layers
                </button>
                {layers.map((layer) => {
                  const active = selectedLayers.includes(layer.layer_name);
                  return (
                    <button
                      key={layer.layer_name}
                      type="button"
                      onClick={() => toggleLayer(layer.layer_name)}
                      className={`rounded-full border px-2.5 py-0.5 font-mono text-[11px] uppercase transition-colors ${
                        active
                          ? "border-sky-400/60 bg-sky-50 text-sky-700 dark:border-sky-400/45 dark:bg-sky-400/20 dark:text-sky-200"
                          : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400 dark:hover:border-white/25 dark:hover:text-slate-200"
                      }`}
                    >
                      {layer.layer_name}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 dark:border-white/10 dark:bg-[#06080F]">
                  <Database className="h-3 w-3 text-slate-500" />
                  <select
                    value=""
                    onChange={(e) => addTableScope(e.target.value)}
                    className="bg-transparent font-mono text-[11px] text-slate-800 outline-none dark:text-slate-200"
                  >
                    <option value="" className="bg-white text-slate-900 dark:bg-[#0D121F] dark:text-slate-100">
                      + Focus Dataset ({visibleTablesForPicker.length})
                    </option>
                    {visibleTablesForPicker.map((t) => (
                      <option key={t.fqn} value={t.fqn} className="bg-white text-slate-900 dark:bg-[#0D121F] dark:text-slate-100">
                        {t.fqn} ({t.rows})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={loadScopeOptions}
                  title="Refresh available tables"
                  className="rounded-lg border border-slate-200 bg-slate-50 p-1.5 text-slate-600 hover:text-slate-900 dark:border-white/10 dark:bg-[#06080F] dark:text-slate-400 dark:hover:text-white"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>

                {hasScope && (
                  <button
                    type="button"
                    onClick={resetScope}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-medium text-amber-700 hover:bg-amber-100 dark:border-amber-400/30 dark:bg-amber-400/10 dark:text-amber-300 dark:hover:bg-amber-400/20"
                  >
                    <RotateCcw className="h-3 w-3" />
                    Reset to All
                  </button>
                )}
              </div>
            </div>

            {hasScope && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-slate-200 pt-2 dark:border-white/[0.06]">
                {selectedLayers.map((l) => (
                  <span
                    key={`pill-l-${l}`}
                    className="inline-flex items-center gap-1 rounded-full border border-sky-300 bg-sky-50 px-2 py-0.5 font-mono text-[10px] text-sky-700 dark:border-sky-400/30 dark:bg-sky-400/10 dark:text-sky-300"
                  >
                    layer:{l}
                    <button type="button" onClick={() => toggleLayer(l)} className="hover:text-slate-900 dark:hover:text-white">
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
                {selectedTables.map((t) => (
                  <span
                    key={`pill-t-${t}`}
                    className="inline-flex items-center gap-1 rounded-full border border-emerald-300 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] text-emerald-700 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-300"
                  >
                    table:{t}
                    <button
                      type="button"
                      onClick={() => setSelectedTables((prev) => prev.filter((item) => item !== t))}
                      className="hover:text-slate-900 dark:hover:text-white"
                    >
                      <X className="h-2.5 w-2.5" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendPrompt(input);
            }}
            className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 shadow-sm dark:border-white/[0.08] dark:bg-[#0D121F] dark:shadow-none"
          >
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                hasScope
                  ? "Ask Co-Pilot within your active scope..."
                  : "Ask DataFjord Co-Pilot about your tables, trends, anomalies, or AutoML..."
              }
              className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
            />
            <MagneticButton type="submit" disabled={loading || !input.trim()} className="px-4 py-2">
              <Send className="h-3.5 w-3.5" />
              Send
            </MagneticButton>
          </form>
        </div>
      </div>
    </div>
  );
}
