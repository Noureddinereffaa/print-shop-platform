-- ============================================================
-- 31_orders_ownership_and_details.sql
-- 1) ربط ملكية الطلب بحساب الكومرسيال: orders.created_by_account_id
-- 2) نقل Vidéographe لمستوى الطلب كاملاً: orders.photographer_id (+ ترحيل البيانات السابقة)
-- 3) تفاصيل إضافية لكل منتج: order_lines.details
-- 4) إضافة Vidéographe 3 في جدول users
-- 5) إضافة حساب Commercial 5 (com5 — PIN مؤقت: 5050) + صلاحية edit_others_orders
-- ============================================================
begin;

-- 1) أعمدة orders الجديدة
alter table orders
  add column if not exists created_by_account_id uuid references app_accounts(id) on delete set null;

alter table orders
  add column if not exists photographer_id uuid references users(id) on delete set null;

create index if not exists orders_created_by_account_idx on orders (created_by_account_id);
create index if not exists orders_photographer_idx on orders (photographer_id);

-- 2) تفاصيل إضافية لكل منتج
alter table order_lines
  add column if not exists details text;

-- 3) ترحيل المصوّر من أول سطر إلى مستوى الطلب (للطلبات السابقة التي ليس لها orders.photographer_id)
update orders o
set photographer_id = sub.photographer_id
from (
  select distinct on (order_id) order_id, photographer_id
  from order_lines
  where photographer_id is not null
  order by order_id, created_at asc
) sub
where o.id = sub.order_id
  and o.photographer_id is null;

-- 4) إضافة الفيديوغراف الثالث ليصبحوا 3 فيديوغراف
insert into users (id, name, role, active)
values ('00000000-0000-4000-8000-000000000016', 'Vidéographe 3', 'photographer', true)
on conflict (id) do nothing;

-- 5) تحديث صلاحية edit_others_orders في جميع الحسابات الحالية
update app_accounts
set permissions = coalesce(permissions, '{}'::jsonb) || jsonb_build_object('edit_others_orders', (group_type = 'admin'))
where not (coalesce(permissions, '{}'::jsonb) ? 'edit_others_orders');

-- 6) إضافة حساب Commercial 5 (com5 — PIN مؤقت: 5050)
insert into app_accounts (username, label, group_type, pin_hash, pin_length, permissions, linked_user_id, sort_order)
values (
  'com5',
  'Commercial 5',
  'commercial',
  'a094bd7b9c9a4241e43e7b80e835e0e2:ea1a40e9396e8b709287143e7bdf8d5da0da727b0f10fe876a0ff5caf3824707e48c4636972f1ff098d8704ef96b15990f0b87f2955cc1fe5d1a71494523c822',
  4,
  '{"view_impression":true,"view_serigraphie":false,"view_dashboard_summary":true,"view_dashboard_stock":false,"view_admin":false,"create_orders":true,"edit_orders":true,"edit_others_orders":false,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":true}'::jsonb,
  '00000000-0000-4000-8000-000000000015',
  14
)
on conflict (username) do nothing;

commit;
