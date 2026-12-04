# DataFjord — Deep-Dive Data Lakehouse & AI Analytics Workbench

**Live Application:** [vektor-studio-lemon.vercel.app](https://vektor-studio-lemon.vercel.app)  
**API Health Endpoint:** [vektor-studio.onrender.com/api/health](https://vektor-studio.onrender.com/api/health)

**DataFjord** is a full-stack, multi-tenant data engineering and AI analytics workbench built on a **Medallion Lakehouse architecture (`Bronze → Silver → Gold`)**. It unifies raw data ingestion, no-code visual ETL pipelines, a shared SQL + Python notebook kernel, automated machine learning, and sub-3-second AI-driven BI generation inside a zero-trust, Supabase-backed workspace.

---

## Core Architecture & Studio Modules

| Module | Capability | Engine / Stack |
| :--- | :--- | :--- |
| **Overview** | Project telemetry, Medallion layer lineage, and persisted workspace asset hub | Next.js App Router, Supabase PostgREST |
| **Data Vault** | Multi-format dataset ingestion (`CSV`, `XLSX`, `Parquet`) into Bronze, Silver, and Gold schemas | DuckDB OLAP, Pandas |
| **DataFjord Co-Pilot** | Natural-language analyst generating verified SQL, Plotly charts, and KPI cards via SSE streaming | OpenRouter, Gemini Flash, LangChain |
| **Compute Canvas** | Interactive SQL and Python notebook sharing a live DuckDB execution context (`df` handoff) | AST-Guarded Python Sandbox, Plotly |
| **Live Pulse** | Persistent, multi-chart BI dashboard builder with theme-adaptive visual rendering | React, Plotly.js, Supabase RLS |
| **Model Foundry** | Automated tabular classification and regression training with metric evaluation and feature importance | Scikit-learn, NumPy |
| **Flow Engine** | No-code visual DAG orchestrator for deduplication, null imputation, outlier flagging, and layer promotion | DuckDB SQL Engine, Supabase |

---

## Key Engineering Highlights

* **Sub-3s Streaming AI Pipeline:** Replaces multi-hop ReAct loops with single-pass structured JSON planning, fail-fast latency-sorted OpenRouter + direct Gemini fallback routing, a 5-minute TTL response cache (`0.68s` cache hits), and real-time Server-Sent Events (`SSE`) stage feedback (`2.85s` uncached).
* **Zero-Trust Isolation & Auto-Hydration:** Enforces strict per-user and per-project isolation via Supabase Row-Level Security (`RLS`), JWT verification, and automatic in-memory DuckDB workspace hydration across stateless container restarts.
* **AST-Validated Execution Sandbox:** Parses and restricts Python notebook and AI-generated code at the Abstract Syntax Tree (`AST`) level prior to execution to prevent unauthorized filesystem or network access.
* **Enterprise App-Shell UI:** Features a viewport-locked sidebar, independent workspace scrolling, dual Light/Dark semantic themes, and dynamic OpenGraph/SEO metadata.

---

## Local Development Setup

### 1. Backend (FastAPI + DuckDB)
```bash
cd backend
python -m venv .venv
source .venv/bin/activate  # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cp .env.example .env       # Add OPENROUTER_API_KEY, GEMINI_API_KEY, and SUPABASE_* keys
uvicorn main:app --reload --port 8000
```

### 2. Frontend (Next.js)
```bash
cd frontend
npm install
cp .env.example .env.local # Add NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, NEXT_PUBLIC_API_URL
npm run dev
```

---

## Improvement Areas & Future Roadmap

* **Cloud Object Storage Connectors:** Add native read/write connectors for **Amazon S3**, **Google Cloud Storage (GCS)**, and **Azure Blob Storage** so users can mount external Parquet/CSV buckets directly into Bronze and Silver layers without manual file uploads.
* **External API & Database Integrations:** Support scheduled ingestion from **REST / GraphQL APIs** (with custom auth headers and pagination) alongside direct read connectors for **PostgreSQL**, **MySQL**, **BigQuery**, and **Snowflake**.
* **Scheduled DAG Execution & Alerting:** Upgrade **Flow Engine** from manual runs to cron-scheduled background workers with **Slack, Email, and Webhook alerts** when Row Alert Gates or data-quality checks trigger.
* **Persistent Cloud Lakehouse Storage:** Migrate ephemeral container DuckDB files to **MotherDuck** or S3-backed Parquet storage to support multi-gigabyte datasets and zero-cold-start persistence on serverless infrastructure.
* **Semantic Schema & Business Glossary RAG:** Index table metadata, column descriptions, and domain KPI definitions into `pgvector` so Co-Pilot maintains high SQL accuracy across workspaces with 50+ tables.
* **Team Collaboration & RBAC:** Introduce multi-user workspace invitations with **Viewer / Editor / Admin** roles and public, read-only share links for **Live Pulse** dashboards.
* **Automated CI/CD & E2E Regression Suite:** Add GitHub Actions workflows running **Pytest** sandbox/latency benchmarks and **Playwright** end-to-end UI tests on every pull request.

---

## Contributing & Collaboration

If anyone wants to add value to this project and help me build it further, **you are warmly welcome!** Whether you want to contribute cloud storage connectors, external API integrations, UI/UX refinements, performance optimizations, or bug fixes, feel free to fork the repository, open an issue to discuss your ideas, or submit a pull request.
