-- 35_defective_qty.sql: Track defective/spoiled product quantities & reasons per order line
ALTER TABLE public.order_lines
  ADD COLUMN IF NOT EXISTS defective_qty numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS defective_reason text,
  ADD COLUMN IF NOT EXISTS defective_by_account_id uuid,
  ADD COLUMN IF NOT EXISTS defective_at timestamptz;
