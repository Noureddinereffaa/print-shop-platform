-- 37_etat_history.sql: Keep full per-stage worker history on each order line
ALTER TABLE public.order_lines
  ADD COLUMN IF NOT EXISTS etat_history jsonb NOT NULL DEFAULT '[]'::jsonb;

-- Backfill any existing etat_worker_name into etat_history if empty
UPDATE public.order_lines
SET etat_history = jsonb_build_array(
  jsonb_build_object(
    'etat', etat::text,
    'worker', etat_worker_name,
    'at', COALESCE(etat_updated_at, created_at)
  )
)
WHERE etat_worker_name IS NOT NULL
  AND jsonb_array_length(etat_history) = 0;
