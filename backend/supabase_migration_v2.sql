-- Vektor Studio Incremental Migration v2 (Idempotent)
-- Safely upgrades an existing Vektor Studio Supabase project without losing data.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Extend public.datasets with lineage, layer ordering, and transformation tracking
ALTER TABLE public.datasets
    ADD COLUMN IF NOT EXISTS parent_table TEXT,
    ADD COLUMN IF NOT EXISTS layer_order INT NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS layer_name TEXT,
    ADD COLUMN IF NOT EXISTS transformations_applied JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Relax the legacy bronze/silver/gold CHECK constraint so user-defined custom layers are supported
ALTER TABLE public.datasets
    DROP CONSTRAINT IF EXISTS datasets_medallion_stage_check;

-- Backfill layer_name and layer_order for existing dataset rows
UPDATE public.datasets
SET
    layer_name = COALESCE(layer_name, medallion_stage, 'bronze'),
    layer_order = CASE
        WHEN COALESCE(layer_name, medallion_stage) = 'bronze' THEN 1
        WHEN COALESCE(layer_name, medallion_stage) = 'silver' THEN 2
        WHEN COALESCE(layer_name, medallion_stage) = 'gold' THEN 3
        ELSE GREATEST(COALESCE(layer_order, 4), 1)
    END
WHERE layer_name IS NULL;

CREATE INDEX IF NOT EXISTS idx_datasets_parent ON public.datasets(user_id, parent_table);
CREATE INDEX IF NOT EXISTS idx_datasets_layer ON public.datasets(user_id, layer_order, layer_name);

-- 2. Custom Medallion Layers
CREATE TABLE IF NOT EXISTS public.custom_layers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    layer_name TEXT NOT NULL,
    layer_order INT NOT NULL DEFAULT 4,
    description TEXT NOT NULL DEFAULT '',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_custom_layers_user ON public.custom_layers(user_id, layer_order);

ALTER TABLE public.custom_layers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "custom_layers_tenant_isolation" ON public.custom_layers;
CREATE POLICY "custom_layers_tenant_isolation" ON public.custom_layers
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3. Saved Workflows / Flows
CREATE TABLE IF NOT EXISTS public.workflows (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    steps_json JSONB NOT NULL DEFAULT '[]'::jsonb,
    last_run_status TEXT,
    last_run_logs JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_workflows_user ON public.workflows(user_id, updated_at DESC);

ALTER TABLE public.workflows ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "workflows_tenant_isolation" ON public.workflows;
CREATE POLICY "workflows_tenant_isolation" ON public.workflows
    FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
