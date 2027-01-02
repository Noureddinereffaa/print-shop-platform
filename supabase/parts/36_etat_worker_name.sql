-- 36_etat_worker_name.sql: Require and record worker name on every Etat change
ALTER TABLE public.order_lines
  ADD COLUMN IF NOT EXISTS etat_worker_name text,
  ADD COLUMN IF NOT EXISTS etat_updated_at timestamptz;

ALTER TABLE public.status_log
  ADD COLUMN IF NOT EXISTS worker_name text;
