-- الجزء 21: المستخدمون (عدّل UUIDs قبل التنفيذ — مؤجل إلى يوم الربط)

-- المستخدمون: استبدل '<UUID>' بمعرفات auth.users بعد إنشاء الحسابات
-- مثال:
-- insert into users (id, name, role, phone) values
--   ('<UUID-manager>',      'Reffaa Nono', 'manager',     null),
--   ('<UUID-commercial>',   'Charaf',      'commercial',  null),
--   ('<UUID-infographe>',   'Omar',        'infographe',  null),
--   ('<UUID-serigraphe>',   'Yacin',       'serigraphe',  null);

commit;

-- ⚠️ هذا الملف قالب فقط ولا ينفَّذ آلياً: يُلغى التعليق يوم الربط بعد إنشاء حسابات Auth
