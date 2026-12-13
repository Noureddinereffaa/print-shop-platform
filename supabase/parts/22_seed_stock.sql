-- الجزء 22: عناصر مخزون البداية

-- ============================================================
-- 06_stock_seed.sql — عناصر مخزون البداية (قابلة للتعديل والحذف)
-- ⚠️ الرصيد يبدأ صفراً دائماً: أدخل الكمية الأولى بحركة دخول من التطبيق
-- ============================================================
begin;

create unique index if not exists stock_items_name_uk on stock_items (name);

insert into stock_items (name, unit, min_qty, default_supplier, attributes_json) values
  -- الحبر والألواح (بدون ملف — تُدار من التطبيق)
  ('Encre noire (L)',           'L',      2,  null, '{"type": "encre"}'),
  ('Encre cyan (L)',            'L',      1,  null, '{"type": "encre"}'),
  ('Encre magenta (L)',         'L',      1,  null, '{"type": "encre"}'),
  ('Encre jaune (L)',           'L',      1,  null, '{"type": "encre"}'),
  ('Encre enluminure UV (L)',   'L',      1,  null, '{"type": "encre"}'),
  -- الورق والكرتون
  ('Papier 80G A4 (rame)',      'rame',   5,  null, '{"type": "papier"}'),
  ('Papier 150G A3 (feuille)',  'feuille',200, null, '{"type": "papier"}'),
  ('Papier 250G A3 (feuille)',  'feuille',200, null, '{"type": "papier"}'),
  ('Carte 350G A4 (feuille)',   'feuille',100, null, '{"type": "papier"}'),
  ('NCR rouge A6 (feuille)',    'feuille',100, null, '{"type": "papier"}'),
  ('Kraft (feuille)',           'feuille',100, null, '{"type": "papier"}'),
  -- الوسائط الكبيرة
  ('Vinyle blanc (m²)',         'm2',     20, null, '{"type": "media"}'),
  ('Bach PVC (m²)',             'm2',     20, null, '{"type": "media"}'),
  ('Toile Roll UP (m²)',        'm2',     10, null, '{"type": "media"}'),
  ('Film pelliculage (m²)',     'm2',     15, null, '{"type": "media"}'),
  -- المستهلكات
  ('Adhésif découpe (m²)',      'm2',     10, null, '{"type": "consommable"}'),
  ('Plaque sérigraphie (pièce)','pcs',    10, null, '{"type": "serigraphie"}'),
  ('Émulsion sérigraphie (L)',  'L',      1,  null, '{"type": "serigraphie"}'),
  ('T-shirt blanc (pièce)',     'pcs',    20, null, '{"type": "support"}'),
  ('Tote bag blanc (pièce)',    'pcs',    20, null, '{"type": "support"}')
on conflict do nothing;

commit;
-- بعد التنفيذ: افتح تطبيق المخزون وأدخل الأرصدة الفعلية بحركات "دخول/Stock initial"

-- sync:1797149926593
