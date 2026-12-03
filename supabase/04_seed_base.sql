-- ============================================================
-- 04_seed_base.sql — البيانات الأولية: القنوات، الإعدادات، المستخدمون
-- ⚠️ أنشئ حسابات Auth من واجهة Supabase أولاً ثم استبدل UUIDs هنا
-- ============================================================
begin;

-- القنوات بألوانها (كما في النموذج الحي)
insert into channels (name, color) values
  ('Impression',   '#3b82f6'),
  ('Sérigraphie',  '#f59e0b'),
  ('Objets pub',   '#10b981'),
  ('Grand format', '#8b5cf6'),
  ('Sous-traitance','#ef4444')
on conflict (name) do nothing;

-- الإعدادات
insert into settings (key, value) values
  ('shop',        '{"name": "المطبعة", "timezone": "Africa/Algiers"}'),
  ('notify',      '{"whatsapp_provider": "ultramsg", "notify_on": ["order_created", "line_finished", "stock_low"]}'),
  ('stock_alerts', '{"default_min": 0, "adjust_requires_reason": true}'),
  ('order_no',    '{"prefix": "CMD", "daily_reset": true}')
on conflict (key) do update set value = excluded.value;

-- المستخدمون: استبدل '<UUID>' بمعرفات auth.users بعد إنشاء الحسابات
-- مثال:
-- insert into users (id, name, role, phone) values
--   ('<UUID-manager>',      'Reffaa Nono', 'manager',     null),
--   ('<UUID-commercial>',   'Charaf',      'commercial',  null),
--   ('<UUID-infographe>',   'Omar',        'infographe',  null),
--   ('<UUID-serigraphe>',   'Yacin',       'serigraphe',  null);

commit;
