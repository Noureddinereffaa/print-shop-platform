-- الجزء 04: تفعيل RLS على كل الجداول

-- ===== 3) تفعيل RLS على كل الجداول (بلا استثناء) =====
do $$
declare t text;
begin
  foreach t in array array[
    'users','channels','customers','products','product_variants','product_aliases',
    'bom_versions','bom_lines','stock_items','stock_moves','orders','order_lines',
    'external_jobs','tasks','assets','status_log','notifications','settings',
    'audit_log','push_subscriptions'
  ] loop
    execute format('alter table if exists %I enable row level security;', t);
  end loop;
end $$;

-- sync:1797149887137
