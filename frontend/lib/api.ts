import { createBrowserSupabase } from "@/lib/supabase/client";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

export const GEMINI_KEY_STORAGE = "vektor_gemini_api_key";

export interface CatalogTableMeta {
  fqn: string;
  schema: string;
  table: string;
  rows: number;
  columns: number;
  quality_score: number;
  source_fqn: string;
  transformation_type: string;
  notes: string;
  updated_at?: string;
}

export interface MedallionCatalog {
  bronze: CatalogTableMeta[];
  silver: CatalogTableMeta[];
  gold: CatalogTableMeta[];
}

export interface DatasetSelectedDetail {
  fqn: string;
  preview: Record<string, unknown>[];
  profiling: {
    Column: string;
    Type: string;
    "Null %": number;
    Distinct: number;
    Min: string;
    Max: string;
  }[];
  column_lineage: {
    "Target Column": string;
    Source: string;
    "Transformation Rule": string;
  }[];
}

export interface DatasetsResponse {
  user_id: string;
  catalog: MedallionCatalog;
  lineage: Record<string, unknown>[];
  registry: Record<string, unknown>[];
  selected?: DatasetSelectedDetail;
}

export interface PlotlyFigurePayload {
  type: "plotly";
  figure_json: {
    data: Record<string, unknown>[];
    layout: Record<string, unknown>;
  };
}

export interface CopilotChatResponse {
  summary: string;
  kpis: { id: string; label: string; value: string; delta?: string }[];
  figures: PlotlyFigurePayload[];
  sql_queries: { sql: string; output: string }[];
  python_steps: { code: string; output: string; blocked?: boolean; error?: string | null }[];
  logs: string[];
  execution_time: number;
  model_used?: string;
  key_mode?: string;
  remaining_demo_quota?: number | null;
  error?: string | null;
}

export interface NotebookExecuteResponse {
  output_text: string;
  dataframe_records: Record<string, unknown>[];
  columns: string[];
  figures: PlotlyFigurePayload[];
  error?: string | null;
  blocked: boolean;
  duration_ms: number;
}

export interface BIQueryResponse {
  total_rows: number;
  filtered_rows: number;
  slicer_meta: {
    categorical: Record<string, string[]>;
    date_cols: string[];
    numeric_bounds: Record<string, [number, number]>;
  };
  kpis: { id: string; title: string; raw_value: number; formatted_value: string }[];
  charts: {
    id?: string;
    title: string;
    chart_type: string;
    figure_json: { data: Record<string, unknown>[]; layout: Record<string, unknown> } | null;
    table_records: Record<string, unknown>[] | null;
  }[];
}

export interface AutoMLTrainResponse {
  table: string;
  target: string;
  task_type: string;
  train_rows: number;
  test_rows: number;
  best_model: Record<string, unknown>;
  leaderboard: Record<string, unknown>[];
  feature_importance_figure_json: {
    data: Record<string, unknown>[];
    layout: Record<string, unknown>;
  } | null;
}

export interface WorkflowRunResponse {
  run_id: string;
  pipeline_name: string;
  status: string;
  duration_sec: number;
  steps: { name: string; type: string; status: string; message: string }[];
  logs: string;
}

async function getAuthHeaders(includeJson = true): Promise<HeadersInit> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }

  let token = "dev-local-user";
  try {
    const sb = createBrowserSupabase();
    if (sb) {
      const { data } = await sb.auth.getSession();
      if (data.session?.access_token) {
        token = data.session.access_token;
      }
    }
  } catch {
    // Fallback to dev token
  }
  headers["Authorization"] = `Bearer ${token}`;

  if (typeof window !== "undefined") {
    const byok = window.localStorage.getItem(GEMINI_KEY_STORAGE)?.trim();
    if (byok) {
      headers["X-Gemini-Api-Key"] = byok;
    }
  }
  return headers;
}

async function handleResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const errBody = await res.json();
      detail = errBody.detail || errBody.message || detail;
    } catch {
      // ignore parse failure
    }
    throw new Error(detail);
  }
  return res.json() as Promise<T>;
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE_URL}/api/health`);
  return handleResponse<{ status: string; service: string; metadata_mode: string; supported_chart_types: string[] }>(res);
}

export async function fetchDatasets(table?: string): Promise<DatasetsResponse> {
  const qs = table ? `?table=${encodeURIComponent(table)}` : "";
  const res = await fetch(`${API_BASE_URL}/api/datasets${qs}`, {
    headers: await getAuthHeaders(false),
  });
  return handleResponse<DatasetsResponse>(res);
}

export async function uploadDataset(file: File, tableName?: string) {
  const form = new FormData();
  form.append("file", file);
  if (tableName) form.append("table_name", tableName);

  const res = await fetch(`${API_BASE_URL}/api/datasets/upload`, {
    method: "POST",
    headers: await getAuthHeaders(false),
    body: form,
  });
  return handleResponse<{ status: string; fqn: string; rows: number; columns: number; quality_score: number }>(res);
}

export async function seedDemoDatasets() {
  const res = await fetch(`${API_BASE_URL}/api/datasets/demo`, {
    method: "POST",
    headers: await getAuthHeaders(true),
  });
  return handleResponse<{ status: string; orders_rows: number; customers_rows: number; inventory_rows: number; catalog: MedallionCatalog }>(res);
}

export async function promoteDataset(
  tableName: string,
  payload: { target_stage: "silver" | "gold"; target_table_name?: string; sql_query?: string }
) {
  const res = await fetch(`${API_BASE_URL}/api/datasets/${encodeURIComponent(tableName)}/promote`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse<Record<string, unknown>>(res);
}

export async function chatCopilot(query: string, chatHistory?: { role: string; content: string }[]) {
  const res = await fetch(`${API_BASE_URL}/api/copilot/chat`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify({ query, chat_history: chatHistory }),
  });
  return handleResponse<CopilotChatResponse>(res);
}

export async function executeNotebookCell(cellType: "python" | "sql", code: string, sessionId = "default") {
  const res = await fetch(`${API_BASE_URL}/api/notebook/execute`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify({ cell_type: cellType, code, session_id: sessionId }),
  });
  return handleResponse<NotebookExecuteResponse>(res);
}

export async function aiGenerateNotebookCode(prompt: string, targetMode: "python" | "sql" = "python") {
  const res = await fetch(`${API_BASE_URL}/api/notebook/ai-generate`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify({ prompt, target_mode: targetMode }),
  });
  return handleResponse<{ code: string; target_mode: string; key_mode: string; remaining_demo_quota?: number | null }>(res);
}

export async function queryBI(payload: {
  tables: string[];
  slicers: Record<string, unknown>;
  kpis: Record<string, unknown>[];
  charts: Record<string, unknown>[];
}) {
  const res = await fetch(`${API_BASE_URL}/api/bi/query`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse<BIQueryResponse>(res);
}

export async function trainAutoML(payload: {
  table_fqn: string;
  target_column: string;
  task_type?: string | null;
  test_size?: number;
}) {
  const res = await fetch(`${API_BASE_URL}/api/automl/train`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify(payload),
  });
  return handleResponse<AutoMLTrainResponse>(res);
}

export async function fetchAutoMLRuns() {
  const res = await fetch(`${API_BASE_URL}/api/automl/runs`, {
    headers: await getAuthHeaders(false),
  });
  return handleResponse<{ user_id: string; runs: Record<string, unknown>[] }>(res);
}

export async function runWorkflowPipeline(pipelineName: string, steps: { name: string; type: string; config: Record<string, unknown> }[]) {
  const res = await fetch(`${API_BASE_URL}/api/workflows/run`, {
    method: "POST",
    headers: await getAuthHeaders(true),
    body: JSON.stringify({ pipeline_name: pipelineName, steps }),
  });
  return handleResponse<WorkflowRunResponse>(res);
}

export async function fetchWorkflowRuns() {
  const res = await fetch(`${API_BASE_URL}/api/workflows/run`, {
    headers: await getAuthHeaders(false),
  });
  return handleResponse<{ user_id: string; runs: Record<string, unknown>[] }>(res);
}
