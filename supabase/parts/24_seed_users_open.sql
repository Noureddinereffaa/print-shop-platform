-- ============================================================
-- 24_seed_users_open.sql — مستخدمو الفريق في الوضع المفتوح
-- معرفات ثابتة (الوضع المفتوح لا يربط بحسابات auth). يوم الربط تُستبدل
-- بهوية حسابات Auth الحقيقية عبر جزء 21.
-- ============================================================
begin;

insert into users (id, name, role, phone, active) values
  ('00000000-0000-4000-8000-000000000001', 'Reffaa Nono', 'manager',    null, true),
  ('00000000-0000-4000-8000-000000000002', 'Charaf',     'commercial', null, true),
  ('00000000-0000-4000-8000-000000000003', 'Omar',       'infographe', null, true),
  ('00000000-0000-4000-8000-000000000004', 'Yacin',      'serigraphe', null, true)
on conflict (id) do update set name = excluded.name, role = excluded.role, active = true;

commit;
