-- ============================================================
-- 30_app_accounts_pin.sql — نظام حسابات الدخول برمز PIN (4 أو 6 أرقام) + الصلاحيات الديناميكية
-- 1 أدمن + 4 كومرسيال + 3 سيريغرافي + 1 حساب مشترك للعاملين الآخرين = 9 حسابات
-- آمن لإعادة التنفيذ (Idempotent) ولا يعدّل بيانات public.users أو الطلبات السابقة
-- ============================================================
begin;

create table if not exists app_accounts (
  id uuid primary key default gen_random_uuid(),
  username text not null unique,
  label text not null,
  group_type text not null check (group_type in ('admin', 'commercial', 'serigraphe', 'other')),
  pin_hash text not null,
  pin_length smallint not null default 4 check (pin_length in (4, 6)),
  permissions jsonb not null default '{}'::jsonb,
  allowed_channel_ids uuid[] default null,
  linked_user_id uuid references users(id) on delete set null,
  active boolean not null default true,
  failed_attempts integer not null default 0,
  locked_until timestamptz default null,
  last_login_at timestamptz default null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists app_accounts_group_idx on app_accounts (group_type, sort_order);

-- صلاحيات الوصول الأساسية (الإدارة الفعلية عبر مسارات السيرفر service_role فقط)
revoke all on app_accounts from anon, authenticated;
grant all on app_accounts to service_role;

-- البذور الأولية (أكواد PIN مشفّرة بـ scrypt + salt مستقل)
-- الأكواد الافتراضية المؤقتة (يُنصح بتغييرها فوراً من لوحة تحكم الأدمن):
-- admin: 2026 | com1: 1111 | com2: 2222 | com3: 3333 | com4: 4444
-- ser1: 5555 | ser2: 6666 | ser3: 7777 | other: 8888
insert into app_accounts (username, label, group_type, pin_hash, pin_length, permissions, linked_user_id, sort_order) values
  (
    'admin',
    'Admin (المدير)',
    'admin',
    '95bf7fdf61af4ac735b7f0471e6fd7a5:8deb101ab7b8840addc2b6a1ce6759a94a9c132fde3a47ddd25cd4f242f9417d0a28139eb0fba784723287c096d6413fb292e112f5a8366500b56ced217ca546',
    4,
    '{"view_impression":true,"view_serigraphie":true,"view_dashboard_summary":true,"view_dashboard_stock":true,"view_admin":true,"create_orders":true,"edit_orders":true,"change_etat":true,"complete_order":true,"delete_or_archive":true,"upload_assets":true,"manage_stock":true,"see_costs":true,"override_stock":true,"export_csv":true}'::jsonb,
    '00000000-0000-4000-8000-000000000001',
    1
  ),
  (
    'com1',
    'Commercial 1',
    'commercial',
    'b64e5806607cd0bd29746d05933be7a6:83c74a111bad321f4aa3296160d174b46b43af48e21df4600ac70d91f4a337d5697ac456ff65b04b842d442d2ca62633f42b03ef1ea49b84ae7b8d49059916ff',
    4,
    '{"view_impression":true,"view_serigraphie":false,"view_dashboard_summary":true,"view_dashboard_stock":false,"view_admin":false,"create_orders":true,"edit_orders":true,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":true}'::jsonb,
    '00000000-0000-4000-8000-000000000015',
    10
  ),
  (
    'com2',
    'Commercial 2',
    'commercial',
    'f13f1d484db86340f68c7c182472e364:29e18f63881659cfff78ee607470666673c0bc875fed7c5913af9a63dd3e1c4ae6e9dbe98afd70536af786649bb1ad4a06b63fdd7d6b2471879b06c767eda2e9',
    4,
    '{"view_impression":true,"view_serigraphie":false,"view_dashboard_summary":true,"view_dashboard_stock":false,"view_admin":false,"create_orders":true,"edit_orders":true,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":true}'::jsonb,
    '00000000-0000-4000-8000-000000000015',
    11
  ),
  (
    'com3',
    'Commercial 3',
    'commercial',
    '56e0e741dff38fc33cf7f77537df0c10:9fb613899298a3aae10887ce7f9b794d058df63acffd602b7c69458c6e7d03b31aa65326216d128c61f7b992bbd78ff812c55e23a1fd2df481e9d85aee2f3358',
    4,
    '{"view_impression":true,"view_serigraphie":false,"view_dashboard_summary":true,"view_dashboard_stock":false,"view_admin":false,"create_orders":true,"edit_orders":true,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":true}'::jsonb,
    '00000000-0000-4000-8000-000000000015',
    12
  ),
  (
    'com4',
    'Commercial 4',
    'commercial',
    'f8737192e3e5dbca7a15e57e840eadf5:27f8eefc8edba951dbbc3d1170f1e10ee0ffef633202d94d5f385ae5117ddd0d091a74e0f4c0e215641da0196b88d184bba9c7a926d625affe062da1cfa6d901',
    4,
    '{"view_impression":true,"view_serigraphie":false,"view_dashboard_summary":true,"view_dashboard_stock":false,"view_admin":false,"create_orders":true,"edit_orders":true,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":true}'::jsonb,
    '00000000-0000-4000-8000-000000000015',
    13
  ),
  (
    'ser1',
    'Sérigraphe 1',
    'serigraphe',
    '8f3ec88248030d991c4e89c37af9ef83:546e641e9399b829813a24282fedb07b1f4aba526cf890e651a019c2e951f600ad69a8b388da0fbec2ca47a015e679d8a0385b863f658c7778418917cd45cc13',
    4,
    '{"view_impression":false,"view_serigraphie":true,"view_dashboard_summary":false,"view_dashboard_stock":false,"view_admin":false,"create_orders":false,"edit_orders":false,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":false}'::jsonb,
    '00000000-0000-4000-8000-000000000002',
    20
  ),
  (
    'ser2',
    'Sérigraphe 2',
    'serigraphe',
    '3cf14b25a55b1999c22d34502a3a89c8:5e8880235057a73c8b2d8bca6b09f5aa70651afc3235d944175b2cdedf903b6aab66f673fcbf1ba6a2254fd3a3e0efc12d910110886f5810de42f309919d2458',
    4,
    '{"view_impression":false,"view_serigraphie":true,"view_dashboard_summary":false,"view_dashboard_stock":false,"view_admin":false,"create_orders":false,"edit_orders":false,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":false}'::jsonb,
    '00000000-0000-4000-8000-000000000003',
    21
  ),
  (
    'ser3',
    'Sérigraphe 3',
    'serigraphe',
    'b7af771666f861565a31b215e2e8ead0:1537b59c6d5307d026fea06a0cb16881b8f78e8f5de9c3fff1186b2a4dd449efbb181d1af340c024bd6959608e84e77e75c6b55bdbef88ed9a07950f1dff2ffd',
    4,
    '{"view_impression":false,"view_serigraphie":true,"view_dashboard_summary":false,"view_dashboard_stock":false,"view_admin":false,"create_orders":false,"edit_orders":false,"change_etat":true,"complete_order":true,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":false}'::jsonb,
    '00000000-0000-4000-8000-000000000004',
    22
  ),
  (
    'other',
    'Équipe / Autres (العاملون)',
    'other',
    'bd8dde63124b61f93e86a3576c9d6baf:0e4c62ea1486964d4f0b9f56abd15540bed58fcf5f6273fa830612781c241b2b3304bc4df55cd8bf8cf4cf423bd471bdcf45a68beb6da22293aadeb142d83921',
    4,
    '{"view_impression":true,"view_serigraphie":true,"view_dashboard_summary":false,"view_dashboard_stock":false,"view_admin":false,"create_orders":false,"edit_orders":true,"change_etat":true,"complete_order":false,"delete_or_archive":false,"upload_assets":true,"manage_stock":false,"see_costs":false,"override_stock":false,"export_csv":false}'::jsonb,
    null,
    30
  )
on conflict (username) do nothing;

commit;
