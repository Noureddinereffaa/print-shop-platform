-- 38_defective_worker_name.sql: Record worker name(s) responsible for defective/spoiled quantities
ALTER TABLE public.order_lines
  ADD COLUMN IF NOT EXISTS defective_worker_name text;
