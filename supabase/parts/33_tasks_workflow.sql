-- 33_tasks_workflow.sql: Event-Driven Task Automation & Unassigned Tasks Support
-- Safe, idempotent, backward-compatible migration

ALTER TABLE public.tasks
  ALTER COLUMN assignee_id DROP NOT NULL;

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.orders(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS title text,
  ADD COLUMN IF NOT EXISTS unassigned_reason text,
  ADD COLUMN IF NOT EXISTS dedupe_key text,
  ADD COLUMN IF NOT EXISTS priority text NOT NULL DEFAULT 'normal',
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

-- Backfill order_id for any existing tasks
UPDATE public.tasks t
SET order_id = ol.order_id
FROM public.order_lines ol
WHERE t.order_line_id = ol.id
  AND t.order_id IS NULL;

-- Backfill dedupe_key for existing tasks (keep newest if any legacy duplicates exist)
WITH ranked AS (
  SELECT id,
         type::text || ':' || order_line_id::text AS k,
         ROW_NUMBER() OVER (PARTITION BY type::text || ':' || order_line_id::text ORDER BY finished_at DESC NULLS LAST, started_at DESC NULLS LAST, id DESC) AS rn
  FROM public.tasks
  WHERE dedupe_key IS NULL
)
UPDATE public.tasks t
SET dedupe_key = r.k
FROM ranked r
WHERE t.id = r.id
  AND r.rn = 1;

-- Unique index to strictly prevent duplicate tasks under concurrent events (NULLs remain allowed)
DROP INDEX IF EXISTS public.idx_tasks_dedupe_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_tasks_dedupe_key
  ON public.tasks(dedupe_key);

CREATE INDEX IF NOT EXISTS idx_tasks_status ON public.tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_assignee_status ON public.tasks(assignee_id, status);
CREATE INDEX IF NOT EXISTS idx_tasks_order_id ON public.tasks(order_id);
