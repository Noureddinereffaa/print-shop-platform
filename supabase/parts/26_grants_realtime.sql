-- ============================================================
-- 26_grants_realtime.sql — صلاحيات صريحة للوضع المفتوح + تفعيل Realtime
-- السياسات لا تكفي وحدها: يحتاج anon/authenticated صلاحيات GRANT على الجداول
-- والتحديث الحي يحتاج الجداول في publication supabase_realtime
-- ============================================================

-- 1) صلاحيات المخطط والجداول (تصحيح شامل — idempotent)
grant usage on schema public to anon, authenticated, service_role;
grant all on all tables    in schema public to anon, authenticated, service_role;
grant all on all sequences in schema public to anon, authenticated, service_role;
grant all on all functions in schema public to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to anon, authenticated, service_role;

-- 2) Realtime: التحديث الحي في لوحة الطلبات
alter publication supabase_realtime add table orders;
alter publication supabase_realtime add table order_lines;
alter publication supabase_realtime add table notifications;
alter publication supabase_realtime add table stock_moves;
