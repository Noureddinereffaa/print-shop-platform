-- ============================================================
-- 25_envoyer_pour.sql — خيارات قائمة Envoyer pour (قابلة للتعديل من الإعدادات لاحقاً)
-- ============================================================
insert into settings (key, value) values
  ('envoyer_pour', '{"options": ["Offset", "Découpe", "Pelliculage", "Broderie", "Fabricant T-shirt", "Fabricant sacs", "Carton", "Autre"]}')
on conflict (key) do update set value = excluded.value;
