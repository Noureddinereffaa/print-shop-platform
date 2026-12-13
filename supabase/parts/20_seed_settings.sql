-- الجزء 20: الإعدادات

begin;

-- الإعدادات
insert into settings (key, value) values
  ('shop',        '{"name": "المطبعة", "timezone": "Africa/Algiers"}'),
  ('notify',      '{"whatsapp_provider": "ultramsg", "notify_on": ["order_created", "line_finished", "stock_low"]}'),
  ('stock_alerts', '{"default_min": 0, "adjust_requires_reason": true}'),
  ('order_no',    '{"prefix": "CMD", "daily_reset": true}')
on conflict (key) do update set value = excluded.value;

commit;

-- sync:1797149923808
