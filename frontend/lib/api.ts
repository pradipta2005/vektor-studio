import type { Session } from "@supabase/supabase-js";
import { createBrowserSupabase } from "@/lib/supabase/client";

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

export const ACTIVE_PROJECT_STORAGE = "vektor_active_project_id";

export function getActiveProjectStorage(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(ACTIVE_PROJECT_STORAGE)?.trim() || null;
}

export function setActiveProjectStorage(projectId: string | null): void {
  if (typeof window === "undefined") return;
  if (projectId && projectId.trim()) {
    window.localStorage.setItem(ACTIVE_PROJECT_STORAGE, projectId.trim());
  } else {
    window.localStorage.removeItem(ACTIVE_PROJECT_STORAGE);
  }
}

const TOKEN_REFRESH_BUFFER_SEC = 60;
let inFlightRefresh: Promise<Session | null> | null = null;

function redirectToLogin(): never {
  if (typeof window !== "undefined" && window.location.pathname !== "/login") {
    const nextPath = `${window.location.pathname}${window.location.search}`;
    window.location.assign(`/login?redirect=${encodeURIComponent(nextPath)}`);
  }
  throw new Error("Your session expired. Redirecting to login...");
}

async function refreshSupabaseSession(): Promise<Session | null> {
  const supabase = createBrowserSupabase();
  if (!supabase) return null;

  if (!inFlightRefresh) {
    inFlightRefresh = supabase.auth
      .refreshSession()
      .then(({ data, error }) => {
        if (error || !data.session?.access_token) {
          return null;
        }
        return data.session;
      })
      .catch(() => null)
      .finally(() => {
        inFlightRefresh = null;
      });
  }

  return inFlightRefresh;
}

async function getValidAccessToken(forceRefresh = false): Promise<string> {
  const supabase = createBrowserSupabase();
  if (!supabase) {
    return "dev-local-user";
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();

  const nowSec = Math.floor(Date.now() / 1000);
  const expiresAt = session?.expires_at ?? 0;
  const needsRefresh =
    forceRefresh ||
    !session ||
    !session.access_token ||
    expiresAt - nowSec <= TOKEN_REFRESH_BUFFER_SEC;

  if (!needsRefresh && session?.access_token) {
    return session.access_token;
  }

  const refreshed = await refreshSupabaseSession();
  if (!refreshed?.access_token) {
    redirectToLogin();
  }

  return refreshed.access_token;
}

export interface LayerMeta {
  layer_name: string;
  layer_order: number;
  description: string;
  is_default?: boolean;
}

export interface CatalogTableMeta {
  fqn: string;
  schema: string;
  table: string;
  rows: number;
  columns: number;
  quality_score: number;
  source_fqn: string;
  transformation_type: string;
  layer_order?: number;
  transformations_applied?: { id: string; params: Record<string, unknown>; summary: string }[];
  notes: string;
  updated_at?: string;
}

export interface MedallionCatalog {
  bronze: CatalogTableMeta[];
  silver: CatalogTableMeta[];
  gold: CatalogTableMeta[];
  [customLayer: string]: CatalogTableMeta[];
}

export interface TransformationRecommendation {
  id: string;
  name: string;
  description: string;
  recommended: boolean;
  params: Record<string, unknown>;
}

export interface RecommendTransformationsResponse {
  table: string;
  row_count: number;
  column_count: number;
  profile: {
    columns: string[];
    analytical_columns: string[];
    numeric_columns: string[];
    categorical_columns: string[];
    text_columns: string[];
    date_candidate_columns: string[];
    duplicate_rows: number;
    missing_cells: number;
    outlier_values: number;
  };
  recommendations: TransformationRecommendation[];
}

export interface TransformDatasetResponse {
  status: string;
  source: string;
  target: string;
  layer_name: string;
  layer_order: number;
  rows: number;
  row_count: number;
  columns: number;
  schema: { column: string; type: string }[];
  quality_before: number;
  quality_after: number;
  transformations_applied: { id: string; params: Record<string, unknown>; summary: string }[];
  notes: string;
}

export interface DownstreamPreviewResponse {
  target: string;
  downstream: string[];
  all_to_delete: string[];
  details: { fqn: string; layer: string; rows: number }[];
}

export interface SavedDashboard {
  id: string;
  user_id: string;
  title: string;
  config_json: Record<string, unknown>;
  updated_at: string;
}

export interface SavedWorkflow {
  id: string;
  user_id: string;
  name: string;
  steps_json: { name: string; type: string; config: Record<string, unknown> }[];
  last_run_status?: string | null;
  last_run_logs?: unknown;
  updated_at: string;
}

export interface NotebookCellData {
  id: string;
  type: string;
  code: string;
  title?: string;
  lang?: string;
  targetAiLang?: string;
  renderedMd?: boolean;
}

export interface SavedNotebook {
  id: string;
  user_id: string;
  project_id?: string | null;
  title: string;
  cells_json: NotebookCellData[];
  updated_at: string;
}

export interface OverviewConversationSummary {
  id: string;
  user_id: string;
  project_id?: string | null;
  title: string;
  created_at?: string;
  updated_at: string;
  message_count?: number;
  last_message_preview?: string;
  last_message_role?: string;
  last_message_at?: string;
}

export interface OverviewDatasetRow {
  id?: string;
  user_id?: string;
  project_id?: string | null;
  table_name: string;
  medallion_stage?: string;
  row_count?: number;
  storage_path?: string;
  parent_table?: string | null;
  layer_order?: number;
  layer_name?: string;
  transformations_applied?: { id: string; params?: Record<string, unknown>; summary?: string; description?: string }[];
  created_at?: string;
}

export interface OverviewAutoMLRun {
  id: string;
  user_id?: string;
  project_id?: string | null;
  target_column: string;
  best_model: string;
  metrics_json: Record<string, unknown>;
  created_at: string;
}

export interface ProjectOverviewResponse {
  user_id: string;
  project_id: string;
  project: {
    id: string;
    user_id: string;
    name: string;
    description?: string;
    created_at?: string;
    updated_at?: string;
  } | null;
  hydration?: {
    hydrated: boolean;
    reason?: string;
    tables_restored: string[];
    count?: number;
  } | null;
  telemetry: {
    datasets_count: number;
    conversations_count: number;
    messages_count: number;
    dashboards_count: number;
    notebooks_count: number;
    automl_runs_count: number;
    workflows_count: number;
    custom_layers_count: number;
  };
  conversations: OverviewConversationSummary[];
  dashboards: SavedDashboard[];
  datasets: OverviewDatasetRow[];
  layers: LayerMeta[];
  catalog: MedallionCatalog;
  notebooks: SavedNotebook[];
  automl_runs: OverviewAutoMLRun[];
  workflows: SavedWorkflow[];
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
  layers?: LayerMeta[];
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

export interface ProjectRecord {
  id: string;
  user_id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
}

export interface UserProfileRecord {
  user_id: string;
  full_name: string;
  role_title: string;
  organization: string;
  bio: string;
  avatar_url: string;
  updated_at: string;
}

export interface ConversationRecord {
  id: string;
  user_id: string;
  project_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface CopilotChatResponse {
  conversation_id?: string;
  project_id?: string;
  summary: string;
  kpis: { id: string; label: string; value: string; delta?: string }[];
  figures: PlotlyFigurePayload[];
  sql_queries: { sql: string; output: string }[];
  python_steps: { code: string; output: string; blocked?: boolean; error?: string | null }[];
  logs: string[];
  execution_time: number;
  model_used?: string;
  key_mode?: string;
  scope?: { selected_layers: string[]; selected_tables: string[] };
  error?: string | null;
}

export interface ConversationMessageRecord {
  id: string;
  conversation_id: string;
  user_id: string;
  role: "user" | "assistant";
  content: string;
  artifacts_json?: {
    kpis?: { id: string; label: string; value: string; delta?: string }[];
    figures?: PlotlyFigurePayload[];
    sql_queries?: { sql: string; output: string }[];
    python_steps?: { code: string; output: string; blocked?: boolean; error?: string | null }[];
    logs?: string[];
    execution_time?: number;
    model_used?: string;
    scope?: { selected_layers: string[]; selected_tables: string[] };
    selected_layers?: string[];
    selected_tables?: string[];
    error?: string | null;
  };
  created_at: string;
}

export interface NotebookExecuteResponse {
  output_text: string;
  dataframe_records: Record<string, unknown>[];
  table_data?: Record<string, unknown>[];
  preview_rows?: Record<string, unknown>[];
  columns: string[];
  figures: PlotlyFigurePayload[];
  has_chart?: boolean;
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

async function getAuthHeaders(
  includeJson = true,
  forceRefresh = false,
  projectIdOverride?: string
): Promise<HeadersInit> {
  const headers: Record<string, string> = {};
  if (includeJson) {
    headers["Content-Type"] = "application/json";
  }

  const token = await getValidAccessToken(forceRefresh);
  headers["Authorization"] = `Bearer ${token}`;

  const pid = (projectIdOverride || getActiveProjectStorage() || "").trim();
  if (pid) {
    headers["X-Project-Id"] = pid;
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

async function apiFetch<T>(
  path: string,
  options: RequestInit & { includeJson?: boolean; projectId?: string } = {}
): Promise<T> {
  const { includeJson = true, projectId, headers: extraHeaders, ...fetchInit } = options;
  const authHeaders = await getAuthHeaders(includeJson, false, projectId);

  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...fetchInit,
    headers: {
      ...(authHeaders as Record<string, string>),
      ...((extraHeaders as Record<string, string>) || {}),
    },
  });

  if (res.status === 401 && createBrowserSupabase()) {
    const refreshedHeaders = await getAuthHeaders(includeJson, true, projectId);
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...fetchInit,
      headers: {
        ...(refreshedHeaders as Record<string, string>),
        ...((extraHeaders as Record<string, string>) || {}),
      },
    });
    if (res.status === 401) {
      redirectToLogin();
    }
  }

  return handleResponse<T>(res);
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE_URL}/api/health`);
  return handleResponse<{
    status: string;
    service: string;
    metadata_mode: string;
    supported_chart_types: string[];
    router_configured?: boolean;
  }>(res);
}

export async function fetchAccountProfile() {
  return apiFetch<{ user_id: string; profile: UserProfileRecord }>("/api/account/profile", {
    includeJson: false,
  });
}

export async function updateAccountProfile(payload: {
  full_name: string;
  role_title: string;
  organization: string;
  bio: string;
  avatar_url: string;
}) {
  return apiFetch<{ status: string; profile: UserProfileRecord }>("/api/account/profile", {
    method: "PUT",
    body: JSON.stringify(payload),
  });
}

export async function fetchProjects() {
  return apiFetch<{ user_id: string; projects: ProjectRecord[] }>("/api/projects", {
    includeJson: false,
  });
}

export async function createProject(payload: { name: string; description?: string }) {
  return apiFetch<{ status: string; project: ProjectRecord }>("/api/projects", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function updateProject(
  projectId: string,
  payload: { name?: string; description?: string }
) {
  return apiFetch<{ status: string; project: ProjectRecord }>(
    `/api/projects/${encodeURIComponent(projectId)}`,
    {
      method: "PUT",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteProject(projectId: string) {
  return apiFetch<{
    status: string;
    project_id: string;
    duckdb_removed: boolean;
    storage_objects_deleted: string[];
  }>(`/api/projects/${encodeURIComponent(projectId)}`, {
    method: "DELETE",
    includeJson: false,
  });
}

export async function fetchProjectConversations(projectId: string) {
  return apiFetch<{
    user_id: string;
    project_id: string;
    conversations: ConversationRecord[];
  }>(`/api/projects/${encodeURIComponent(projectId)}/conversations`, {
    includeJson: false,
    projectId,
  });
}

export async function fetchConversation(conversationId: string) {
  return apiFetch<{
    conversation: ConversationRecord;
    messages: ConversationMessageRecord[];
  }>(`/api/conversations/${encodeURIComponent(conversationId)}`, {
    includeJson: false,
  });
}

export async function deleteConversation(conversationId: string) {
  return apiFetch<{ status: string; conversation_id: string }>(
    `/api/conversations/${encodeURIComponent(conversationId)}`,
    {
      method: "DELETE",
      includeJson: false,
    }
  );
}

export async function deleteProjectConversations(projectId: string) {
  return apiFetch<{ status: string; project_id: string; deleted_count: number }>(
    `/api/projects/${encodeURIComponent(projectId)}/conversations`,
    {
      method: "DELETE",
      includeJson: false,
      projectId,
    }
  );
}

export async function fetchDatasets(table?: string): Promise<DatasetsResponse> {
  const qs = table ? `?table=${encodeURIComponent(table)}` : "";
  return apiFetch<DatasetsResponse>(`/api/datasets${qs}`, { includeJson: false });
}

export async function uploadDataset(file: File, tableName?: string) {
  const form = new FormData();
  form.append("file", file);
  if (tableName) form.append("table_name", tableName);

  return apiFetch<{ status: string; fqn: string; rows: number; columns: number; quality_score: number }>(
    "/api/datasets/upload",
    {
      method: "POST",
      includeJson: false,
      body: form,
    }
  );
}

export async function seedDemoDatasets() {
  return apiFetch<{ status: string; orders_rows: number; customers_rows: number; inventory_rows: number; catalog: MedallionCatalog }>(
    "/api/datasets/demo",
    {
      method: "POST",
    }
  );
}

export async function fetchLayers() {
  return apiFetch<{ user_id: string; layers: LayerMeta[] }>("/api/layers", {
    includeJson: false,
  });
}

export async function createLayer(payload: {
  layer_name: string;
  layer_order?: number;
  description?: string;
}) {
  return apiFetch<{ status: string; layer: LayerMeta; layers: LayerMeta[] }>("/api/layers", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function recommendTransformations(tableName: string) {
  return apiFetch<RecommendTransformationsResponse>(
    `/api/datasets/${encodeURIComponent(tableName)}/recommend-transformations`,
    { includeJson: false }
  );
}

export async function transformDataset(
  tableName: string,
  payload: {
    target_layer: string;
    target_table_name?: string;
    selected_transformations: (string | { id: string; params?: Record<string, unknown>; enabled?: boolean })[];
  }
) {
  return apiFetch<TransformDatasetResponse>(
    `/api/datasets/${encodeURIComponent(tableName)}/transform`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function previewDownstream(tableName: string) {
  return apiFetch<DownstreamPreviewResponse>(
    `/api/datasets/${encodeURIComponent(tableName)}/downstream`,
    { includeJson: false }
  );
}

export async function deleteDatasetCascade(tableName: string) {
  return apiFetch<{
    status: string;
    target: string;
    deleted_tables: string[];
    storage_objects_deleted: string[];
  }>(`/api/datasets/${encodeURIComponent(tableName)}`, {
    method: "DELETE",
    includeJson: false,
  });
}

export async function promoteDataset(
  tableName: string,
  payload: { target_stage: "silver" | "gold"; target_table_name?: string; sql_query?: string }
) {
  return apiFetch<Record<string, unknown>>(
    `/api/datasets/${encodeURIComponent(tableName)}/promote`,
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function chatCopilot(
  query: string,
  chatHistory?: { role: string; content: string }[],
  selectedLayers?: string[],
  selectedTables?: string[],
  conversationId?: string,
  projectId?: string
) {
  return apiFetch<CopilotChatResponse>("/api/copilot/chat", {
    method: "POST",
    projectId,
    body: JSON.stringify({
      query,
      conversation_id: conversationId,
      project_id: projectId,
      chat_history: chatHistory,
      selected_layers: selectedLayers,
      selected_tables: selectedTables,
    }),
  });
}

export async function chatCopilotStream(
  query: string,
  opts: {
    chatHistory?: { role: string; content: string }[];
    selectedLayers?: string[];
    selectedTables?: string[];
    conversationId?: string;
    projectId?: string;
    onStage?: (stage: string) => void;
  }
): Promise<CopilotChatResponse> {
  const {
    chatHistory,
    selectedLayers,
    selectedTables,
    conversationId,
    projectId,
    onStage,
  } = opts;

  const body = JSON.stringify({
    query,
    conversation_id: conversationId,
    project_id: projectId,
    chat_history: chatHistory,
    selected_layers: selectedLayers,
    selected_tables: selectedTables,
  });

  let headers = await getAuthHeaders(true, false, projectId);
  let res = await fetch(`${API_BASE_URL}/api/copilot/chat/stream`, {
    method: "POST",
    headers,
    body,
  });

  if (res.status === 401) {
    headers = await getAuthHeaders(true, true, projectId);
    res = await fetch(`${API_BASE_URL}/api/copilot/chat/stream`, {
      method: "POST",
      headers,
      body,
    });
    if (res.status === 401) {
      redirectToLogin();
    }
  }

  if (!res.ok) {
    const errText = await res.text();
    let msg = `API error ${res.status}`;
    try {
      const parsed = JSON.parse(errText);
      msg = parsed.detail || parsed.message || msg;
    } catch {
      if (errText) msg = errText;
    }
    throw new Error(msg);
  }

  if (!res.body) {
    return chatCopilot(
      query,
      chatHistory,
      selectedLayers,
      selectedTables,
      conversationId,
      projectId
    );
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let finalPayload: CopilotChatResponse | null = null;

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const lines = buffer.split("\n");
    buffer = lines.pop() || "";

    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line.startsWith("data:")) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr) continue;
      try {
        const evt = JSON.parse(jsonStr) as {
          stage?: string;
          done?: boolean;
          payload?: CopilotChatResponse;
          error?: string;
        };
        if (evt.error) {
          throw new Error(evt.error);
        }
        if (evt.stage && onStage) {
          onStage(evt.stage);
        }
        if (evt.done && evt.payload) {
          finalPayload = evt.payload;
        }
      } catch (err) {
        if (err instanceof Error && err.message && !err.message.includes("JSON")) {
          throw err;
        }
      }
    }
  }

  if (!finalPayload) {
    throw new Error("Stream ended without receiving an analytical payload.");
  }
  return finalPayload;
}

export async function executeNotebookCell(cellType: "python" | "sql", code: string, sessionId = "default") {
  return apiFetch<NotebookExecuteResponse>("/api/notebook/execute", {
    method: "POST",
    body: JSON.stringify({ cell_type: cellType, code, session_id: sessionId }),
  });
}

export async function aiGenerateNotebookCode(prompt: string, targetMode: "python" | "sql" = "python") {
  return apiFetch<{ code: string; target_mode: string; key_mode: string; remaining_demo_quota?: number | null }>(
    "/api/notebook/ai-generate",
    {
      method: "POST",
      body: JSON.stringify({ prompt, target_mode: targetMode }),
    }
  );
}

export async function queryBI(payload: {
  tables: string[];
  slicers: Record<string, unknown>;
  kpis: Record<string, unknown>[];
  charts: Record<string, unknown>[];
}) {
  return apiFetch<BIQueryResponse>("/api/bi/query", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchDashboards() {
  return apiFetch<{ user_id: string; dashboards: SavedDashboard[] }>("/api/dashboards", {
    includeJson: false,
  });
}

export async function saveDashboard(payload: {
  id?: string;
  title: string;
  config_json: Record<string, unknown>;
}) {
  return apiFetch<{ status: string; dashboard: SavedDashboard }>("/api/dashboards", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function deleteDashboard(dashboardId: string) {
  return apiFetch<{ status: string; id: string }>(
    `/api/dashboards/${encodeURIComponent(dashboardId)}`,
    {
      method: "DELETE",
      includeJson: false,
    }
  );
}

export async function trainAutoML(payload: {
  table_fqn: string;
  target_column: string;
  task_type?: string | null;
  test_size?: number;
}) {
  return apiFetch<AutoMLTrainResponse>("/api/automl/train", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function fetchAutoMLRuns() {
  return apiFetch<{ user_id: string; runs: Record<string, unknown>[] }>("/api/automl/runs", {
    includeJson: false,
  });
}

export async function fetchWorkflows() {
  return apiFetch<{ user_id: string; workflows: SavedWorkflow[] }>("/api/workflows", {
    includeJson: false,
  });
}

export async function saveWorkflow(payload: {
  id?: string;
  name: string;
  steps: { name: string; type: string; config: Record<string, unknown> }[];
}) {
  return apiFetch<{ status: string; workflow: SavedWorkflow }>("/api/workflows", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export async function executeSavedWorkflow(workflowId: string) {
  return apiFetch<WorkflowRunResponse & { workflow_id: string; workflow?: SavedWorkflow }>(
    `/api/workflows/${encodeURIComponent(workflowId)}/execute`,
    {
      method: "POST",
    }
  );
}

export async function deleteWorkflow(workflowId: string) {
  return apiFetch<{ status: string; id: string }>(
    `/api/workflows/${encodeURIComponent(workflowId)}`,
    {
      method: "DELETE",
      includeJson: false,
    }
  );
}

export async function runWorkflowPipeline(pipelineName: string, steps: { name: string; type: string; config: Record<string, unknown> }[]) {
  return apiFetch<WorkflowRunResponse>("/api/workflows/run", {
    method: "POST",
    body: JSON.stringify({ pipeline_name: pipelineName, steps }),
  });
}

export async function fetchWorkflowRuns() {
  return apiFetch<{ user_id: string; runs: Record<string, unknown>[] }>("/api/workflows/run", {
    includeJson: false,
  });
}

export async function fetchProjectOverview(projectId: string) {
  return apiFetch<ProjectOverviewResponse>(
    `/api/projects/${encodeURIComponent(projectId)}/overview`,
    {
      includeJson: false,
      projectId,
    }
  );
}

export async function fetchNotebooks() {
  return apiFetch<{ user_id: string; project_id: string; notebooks: SavedNotebook[] }>(
    "/api/notebooks",
    {
      includeJson: false,
    }
  );
}

export async function saveNotebook(payload: {
  id?: string;
  title: string;
  cells_json: NotebookCellData[];
}) {
  return apiFetch<{ status: string; project_id: string; notebook: SavedNotebook }>(
    "/api/notebooks",
    {
      method: "POST",
      body: JSON.stringify(payload),
    }
  );
}

export async function deleteNotebook(notebookId: string) {
  return apiFetch<{ status: string; id: string }>(
    `/api/notebooks/${encodeURIComponent(notebookId)}`,
    {
      method: "DELETE",
      includeJson: false,
    }
  );
}
