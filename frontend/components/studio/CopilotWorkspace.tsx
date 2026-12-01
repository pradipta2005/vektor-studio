"use client";

import React, { useState } from "react";
import { ChevronDown, ChevronRight, Pin, Send, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import { chatCopilot, type CopilotChatResponse } from "@/lib/api";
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
}

const SAMPLE_PROMPTS = [
  "Query gold.sales_kpi_by_region, publish KPI cards, and plot total sales by region.",
  "Audit silver.sales_clean for negative profit transactions and discount outliers with a scatter plot.",
  "Run automl_tool on silver.sales_clean predicting Profit and summarize top feature drivers.",
];

export function CopilotWorkspace({
  onPinItem,
  onToast,
  onQuotaUpdate,
}: {
  onPinItem: (item: PinnedDashboardItem) => void;
  onToast: (msg: string) => void;
  onQuotaUpdate?: (remaining: number | null) => void;
}) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [openDrawer, setOpenDrawer] = useState<Record<string, boolean>>({});

  const sendPrompt = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: "user",
      content: trimmed,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setLoading(true);

    try {
      const historyPayload = messages.slice(-6).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await chatCopilot(trimmed, historyPayload);
      if (res.remaining_demo_quota !== undefined && res.remaining_demo_quota !== null) {
        onQuotaUpdate?.(res.remaining_demo_quota);
      }

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: "assistant",
          content: res.summary,
          response: res,
        },
      ]);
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
    <div className="flex h-[calc(100vh-140px)] flex-col justify-between gap-4">
      <div className="flex-1 space-y-5 overflow-y-auto pr-1">
        {messages.length === 0 && (
          <div className="rounded-xl border border-white/[0.08] bg-[#0D121F] p-6">
            <div className="flex items-center gap-2 text-xs font-semibold text-sky-400">
              <Sparkles className="h-4 w-4" />
              Vektor Co-Pilot &bull; LangGraph ReAct Engine
            </div>
            <h3 className="mt-2 text-lg font-semibold text-slate-50">
              Ask natural-language questions across your DuckDB Medallion tables.
            </h3>
            <p className="mt-1 text-xs text-slate-400">
              Every response runs real DuckDB SQL and AST-verified Python before rendering KPI cards
              and Plotly charts. Make sure you have loaded the Sample Enterprise Dataset in Data Vault first.
            </p>
            <div className="mt-4 grid gap-2.5 md:grid-cols-3">
              {SAMPLE_PROMPTS.map((p) => (
                <button
                  key={p}
                  onClick={() => sendPrompt(p)}
                  className="rounded-lg border border-white/[0.08] bg-[#06080F] p-3 text-left text-xs text-slate-300 transition-colors hover:border-sky-400/40 hover:text-white"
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
                ? "ml-auto max-w-2xl border-sky-400/25 bg-sky-400/10"
                : "border-white/[0.08] bg-[#0D121F]"
            }`}
          >
            {m.role === "user" ? (
              <p className="text-sm text-slate-100">{m.content}</p>
            ) : (
              <div className="space-y-4">
                {m.response && (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5 font-mono text-[11px] text-slate-400">
                    <span className="flex items-center gap-1.5 text-emerald-400">
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Verified in {m.response.execution_time}s &bull; {m.response.model_used}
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
                        className="rounded-lg border border-white/[0.08] bg-[#06080F] p-3.5"
                      >
                        <div className="text-[10px] uppercase tracking-wider text-slate-400">
                          {kpi.label}
                        </div>
                        <div className="mt-1 font-mono text-xl font-bold text-slate-50">
                          {kpi.value}
                        </div>
                        {kpi.delta && (
                          <div className="mt-0.5 text-xs text-sky-400">{kpi.delta}</div>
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
                          className="mt-2.5 inline-flex items-center gap-1 text-[11px] font-medium text-sky-400 hover:text-sky-300"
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
                      className="rounded-lg border border-white/[0.08] bg-[#06080F]/70 p-3"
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
                          className="inline-flex items-center gap-1.5 rounded-md border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-xs font-medium text-sky-300 hover:bg-sky-400/20"
                        >
                          <Pin className="h-3.5 w-3.5" />
                          Pin to Live Pulse
                        </button>
                      </div>
                    </div>
                  ))}

                {/* Narrative Summary */}
                <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-200">
                  {m.content}
                </div>

                {/* Collapsible SQL & AST Python Audit Drawer */}
                {m.response &&
                  (m.response.sql_queries.length > 0 || m.response.python_steps.length > 0) && (
                    <div className="rounded-lg border border-white/[0.08] bg-[#06080F]">
                      <button
                        onClick={() =>
                          setOpenDrawer((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                        }
                        className="flex w-full items-center justify-between px-3.5 py-2.5 text-xs font-medium text-slate-300 hover:text-white"
                      >
                        <span className="flex items-center gap-2 font-mono">
                          <Terminal className="h-3.5 w-3.5 text-sky-400" />
                          Inspect Executed SQL &amp; AST-Verified Python
                        </span>
                        {openDrawer[m.id] ? (
                          <ChevronDown className="h-4 w-4" />
                        ) : (
                          <ChevronRight className="h-4 w-4" />
                        )}
                      </button>

                      {openDrawer[m.id] && (
                        <div className="space-y-3 border-t border-white/[0.08] p-3.5 font-mono text-xs">
                          {m.response.sql_queries.map((q, idx) => (
                            <div key={idx} className="space-y-1">
                              <div className="text-[11px] text-amber-400">SQL #{idx + 1}</div>
                              <pre className="overflow-x-auto rounded bg-[#0D121F] p-2.5 text-slate-200">
                                {q.sql}
                              </pre>
                              <pre className="max-h-36 overflow-auto rounded bg-[#0D121F]/60 p-2 text-[11px] text-slate-400">
                                {q.output}
                              </pre>
                            </div>
                          ))}
                          {m.response.python_steps.map((p, idx) => (
                            <div key={idx} className="space-y-1">
                              <div className="text-[11px] text-sky-400">
                                AST-Verified Python #{idx + 1}
                              </div>
                              <pre className="overflow-x-auto rounded bg-[#0D121F] p-2.5 text-slate-200">
                                {p.code}
                              </pre>
                              <pre className="max-h-36 overflow-auto rounded bg-[#0D121F]/60 p-2 text-[11px] text-slate-400">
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
          <div className="flex items-center gap-3 rounded-xl border border-sky-400/25 bg-[#0D121F] p-4 text-xs text-sky-300">
            <span className="h-2.5 w-2.5 animate-ping rounded-full bg-sky-400" />
            Vektor Co-Pilot is querying DuckDB and executing AST-verified Python...
          </div>
        )}
      </div>

      {/* Chat Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendPrompt(input);
        }}
        className="flex items-center gap-2 rounded-xl border border-white/[0.08] bg-[#0D121F] p-2"
      >
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Ask Vektor Co-Pilot about your tables, trends, anomalies, or AutoML..."
          className="flex-1 bg-transparent px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500"
        />
        <MagneticButton type="submit" disabled={loading || !input.trim()} className="px-4 py-2">
          <Send className="h-3.5 w-3.5" />
          Send
        </MagneticButton>
      </form>
    </div>
  );
}
