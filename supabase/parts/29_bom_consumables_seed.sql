-- ============================================================
-- 29_bom_consumables_seed.sql — خامات وأدوات المطبعة + وصفات BOM الافتراضية + فهارس البحث السريع
-- آمن لإعادة التنفيذ (Idempotent)
-- ============================================================
begin;

-- 1) فهارس البحث السريع بالثلاثيات (pg_trgm) على العملاء والمنتجات والأسطر
create extension if not exists pg_trgm;
create index if not exists customers_name_trgm_idx on customers using gin (name gin_trgm_ops);
create index if not exists products_name_trgm_idx on products using gin (name gin_trgm_ops);
create index if not exists order_lines_article_trgm_idx on order_lines using gin (article_text gin_trgm_ops);

-- 2) استكمال القيود المرجعية الناقصة في المخطط بأمان
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'bom_lines_stock_item_fkey') then
    alter table bom_lines add constraint bom_lines_stock_item_fkey
      foreign key (stock_item_id) references stock_items(id) on delete restrict;
  end if;
  if not exists (select 1 from pg_constraint where conname = 'stock_moves_order_line_fkey') then
    alter table stock_moves add constraint stock_moves_order_line_fkey
      foreign key (order_line_id) references order_lines(id) on delete set null;
  end if;
exception when others then null;
end $$;

create unique index if not exists product_aliases_prod_alias_uk on product_aliases (product_id, alias);

-- 3) خامات وأدوات المطبعة الكاملة (أحبار، أفلام، دعامات، وأدوات ورشة)
insert into stock_items (name, unit, min_qty, attributes) values
  -- أحبار السيريغرافي و DTF و UV DTF
  ('Encre Sérigraphie blanche (L)',  'L',       2,   '{"type":"encre","family":"encre"}'),
  ('Encre Sérigraphie noire (L)',    'L',       2,   '{"type":"encre","family":"encre"}'),
  ('Encre Sérigraphie verte (L)',    'L',       2,   '{"type":"encre","family":"encre"}'),
  ('Encre Sérigraphie bleue (L)',    'L',       1,   '{"type":"encre","family":"encre"}'),
  ('Encre Sérigraphie rouge (L)',    'L',       1,   '{"type":"encre","family":"encre"}'),
  ('Encre Sérigraphie dorée (L)',    'L',       1,   '{"type":"encre","family":"encre"}'),
  ('Encre DTF (L)',                  'L',       1,   '{"type":"encre","family":"encre"}'),
  ('Encre UV DTF (L)',               'L',       1,   '{"type":"encre","family":"encre"}'),
  -- أفلام ومواد الطباعة الحرارية
  ('Film DTF (m)',                   'm',       20,  '{"type":"media","family":"media"}'),
  ('Film UV DTF A+B (m)',            'm',       15,  '{"type":"media","family":"media"}'),
  ('Poudre DTF (kg)',                'kg',      2,   '{"type":"consommable","family":"consommable"}'),
  -- ظروف فارغة
  ('Enveloppe vierge F15 (pcs)',     'pcs',     250, '{"type":"papier","family":"papier"}'),
  ('Enveloppe vierge F16 (pcs)',     'pcs',     250, '{"type":"papier","family":"papier"}'),
  ('Enveloppe vierge F23 (pcs)',     'pcs',     200, '{"type":"papier","family":"papier"}'),
  -- دعامات وهياكل جاهزة
  ('Stylo vierge simple (pcs)',      'pcs',     200, '{"type":"support","family":"support"}'),
  ('Stylo vierge luxe (pcs)',        'pcs',     50,  '{"type":"support","family":"support"}'),
  ('Mug vierge blanc (pcs)',         'pcs',     36,  '{"type":"support","family":"support"}'),
  ('Note book vierge A5 (pcs)',      'pcs',     50,  '{"type":"support","family":"support"}'),
  ('Porte-clé métal vierge (pcs)',   'pcs',     50,  '{"type":"support","family":"support"}'),
  ('Tapis de souris vierge (pcs)',   'pcs',     50,  '{"type":"support","family":"support"}'),
  ('Structure Roll UP 85*200 (pcs)', 'pcs',     5,   '{"type":"support","family":"support"}'),
  ('Structure Roll UP 100*200 (pcs)','pcs',     3,   '{"type":"support","family":"support"}'),
  ('Structure Flag + bidon (pcs)',   'pcs',     3,   '{"type":"support","family":"support"}'),
  -- أدوات ومستهلكات ورشة السيريغرافي والقص
  ('Cadre sérigraphie (pcs)',        'pcs',     5,   '{"type":"outil","family":"outil"}'),
  ('Décapant sérigraphie (L)',       'L',       2,   '{"type":"outil","family":"outil"}'),
  ('Solvant / Diluant (L)',          'L',       2,   '{"type":"outil","family":"outil"}'),
  ('Racle sérigraphie (pcs)',        'pcs',     2,   '{"type":"outil","family":"outil"}')
on conflict (name) do update set attributes = excluded.attributes;

-- 4) ضبط المساحة والتقنية الافتراضية لأشهر منتجات الكتالوج
update products set area_m2 = 1.70, default_technique = 'Résine/Roll Up/Desk' where name = 'Roll UP 85/200';
update products set area_m2 = 2.00, default_technique = 'Résine/Roll Up/Desk' where name = 'Roll UP 100/200';
update products set area_m2 = 2.40, default_technique = 'Résine/Roll Up/Desk' where name = 'Roll UP 120/200';
update products set area_m2 = 1.40, default_technique = 'Flag / Drapeau'      where name like 'Flag modèle Bidon 2,8%';
update products set area_m2 = 1.98, default_technique = 'Flag / Drapeau'      where name like 'Flag modèle Bidon 3,3%';
update products set default_technique = 'UV DTF' where name in ('Stylo simple UV', 'Stylo Luxe UV');
update products set default_technique = 'DTF'    where name like 'Tote bag%';

-- 5) ربط أشهر المنتجات بوصفات استهلاك BOM تلقائياً (بشكل idempotent)
create or replace function pg_temp.ensure_bom(p_name text, s_name text, c_type consumption_type, c_val numeric, c_waste numeric default 0) returns void as $$
declare
  pid uuid;
  vid uuid;
  bvid uuid;
  sid uuid;
begin
  select id into pid from products where name = p_name limit 1;
  select id into sid from stock_items where name = s_name limit 1;
  if pid is null or sid is null then return; end if;

  select id into vid from product_variants where product_id = pid limit 1;
  if vid is null then
    insert into product_variants (product_id, attributes) values (pid, '{}') returning id into vid;
  end if;

  select id into bvid from bom_versions where variant_id = vid and active = true limit 1;
  if bvid is null then
    insert into bom_versions (variant_id, version_no, active) values (vid, 1, true) returning id into bvid;
  end if;

  if not exists (select 1 from bom_lines where bom_version_id = bvid and stock_item_id = sid) then
    insert into bom_lines (bom_version_id, stock_item_id, consumption_type, value, waste_pct)
    values (bvid, sid, c_type, c_val, c_waste);
  end if;
end $$ language plpgsql;

-- بطاقات العمل (24 بطاقة في ورقة A4/350G + هدر 5%)
select pg_temp.ensure_bom('Carte visite glacée Recto',                      'Carte 350G A4 (feuille)', 'per_n_units', 24, 5);
select pg_temp.ensure_bom('Carte visite glacée Recto',                      'Encre noire (L)',         'per_unit', 0.0001, 0);
select pg_temp.ensure_bom('Carte visite glacée Recto/Verso',                'Carte 350G A4 (feuille)', 'per_n_units', 24, 5);
select pg_temp.ensure_bom('Carte visite glacée Recto/Verso',                'Encre noire (L)',         'per_unit', 0.0002, 0);
select pg_temp.ensure_bom('Carte visite avec pelliculage Mat/Brillant Recto','Carte 350G A4 (feuille)','per_n_units', 24, 5);
select pg_temp.ensure_bom('Carte visite avec pelliculage Mat/Brillant Recto','Film pelliculage (m²)',  'per_unit', 0.0045, 5);
select pg_temp.ensure_bom('Carte visite avec pelliculage Mat/Brillant Recto/Verso','Carte 350G A4 (feuille)','per_n_units', 24, 5);
select pg_temp.ensure_bom('Carte visite avec pelliculage Mat/Brillant Recto/Verso','Film pelliculage (m²)','per_unit', 0.009, 5);
select pg_temp.ensure_bom('Carte visite sans pelliculage Recto',            'Carte 350G A4 (feuille)', 'per_n_units', 24, 5);
select pg_temp.ensure_bom('Carte visite sans pelliculage Recto/Verso',      'Carte 350G A4 (feuille)', 'per_n_units', 24, 5);

-- الفلايرات (ورقة A3 تعطي 4 A5 أو 2 A4)
select pg_temp.ensure_bom('Flyer numérique 150G A5 (15*21) recto',          'Papier 150G A3 (feuille)','per_n_units', 4, 3);
select pg_temp.ensure_bom('Flyer numérique 150G A5 (15*21) recto',          'Encre cyan (L)',          'per_unit', 0.0002, 0);
select pg_temp.ensure_bom('Flyer numérique 150G A5 recto/verso',            'Papier 150G A3 (feuille)','per_n_units', 4, 3);
select pg_temp.ensure_bom('Flyer numérique 150G A5 recto/verso',            'Encre cyan (L)',          'per_unit', 0.0003, 0);
select pg_temp.ensure_bom('Flyer numérique 150G A4 (21*29.7) recto',        'Papier 150G A3 (feuille)','per_n_units', 2, 3);
select pg_temp.ensure_bom('Flyer numérique 150G A4 recto/verso',            'Papier 150G A3 (feuille)','per_n_units', 2, 3);

-- الكارنيهات وسو مان والبلوك نوت
select pg_temp.ensure_bom('Carnet de glycémie / contrôle tension 60F Recto (10/21cm)', 'Papier 80G A4 (rame)', 'per_n_units', 16, 3);
select pg_temp.ensure_bom('Carnet d''entretien A5 25F (15/21cm)',           'NCR rouge A6 (feuille)',  'per_unit', 2, 3);
select pg_temp.ensure_bom('Carnet d''entretien A6 25F (10/15cm)',           'NCR rouge A6 (feuille)',  'per_unit', 1, 3);
select pg_temp.ensure_bom('Calendrier sous mains 350g Recto',               'Carte 350G A4 (feuille)', 'per_unit', 2, 5);
select pg_temp.ensure_bom('Calendrier sous mains 350g Recto/Verso',         'Carte 350G A4 (feuille)', 'per_unit', 2, 5);
select pg_temp.ensure_bom('Bloc notes 50p A5 intérieur couleur + socle imprimé','Papier 80G A4 (rame)',  'per_n_units', 20, 3);

-- الأقلام و Roll UP و Tote Bag و الظروف و Tapis de souris
select pg_temp.ensure_bom('Stylo simple UV',          'Stylo vierge simple (pcs)',     'per_unit', 1, 2);
select pg_temp.ensure_bom('Stylo simple UV',          'Film UV DTF A+B (m)',           'per_unit', 0.02, 5);
select pg_temp.ensure_bom('Stylo simple UV',          'Encre UV DTF (L)',              'fixed',    0.005, 0);
select pg_temp.ensure_bom('Stylo Luxe UV',            'Stylo vierge luxe (pcs)',       'per_unit', 1, 1);
select pg_temp.ensure_bom('Stylo Luxe UV',            'Film UV DTF A+B (m)',           'per_unit', 0.02, 5);

select pg_temp.ensure_bom('Roll UP 85/200',           'Structure Roll UP 85*200 (pcs)','per_unit', 1, 0);
select pg_temp.ensure_bom('Roll UP 85/200',           'Toile Roll UP (m²)',            'per_area', 1, 5);
select pg_temp.ensure_bom('Roll UP 85/200',           'Encre enluminure UV (L)',       'per_area', 0.02, 0);
select pg_temp.ensure_bom('Roll UP 100/200',          'Structure Roll UP 100*200 (pcs)','per_unit', 1, 0);
select pg_temp.ensure_bom('Roll UP 100/200',          'Toile Roll UP (m²)',            'per_area', 1, 5);

select pg_temp.ensure_bom('Tote bag Blanc recto',     'Tote bag blanc (pièce)',        'per_unit', 1, 1);
select pg_temp.ensure_bom('Tote bag Blanc recto',     'Film DTF (m)',                  'per_unit', 0.25, 5);
select pg_temp.ensure_bom('Tote bag Blanc recto',     'Encre DTF (L)',                 'per_unit', 0.003, 0);

select pg_temp.ensure_bom('Tapis de souris',          'Tapis de souris vierge (pcs)',  'per_unit', 1, 2);
select pg_temp.ensure_bom('Tapis de souris',          'Encre enluminure UV (L)',       'per_unit', 0.002, 0);
select pg_temp.ensure_bom('Porte clé métal recto',    'Porte-clé métal vierge (pcs)',  'per_unit', 1, 1);
select pg_temp.ensure_bom('Enveloppe F15 (111*220mm)','Enveloppe vierge F15 (pcs)',    'per_unit', 1, 2);
select pg_temp.ensure_bom('Enveloppe F16 (162*229mm)','Enveloppe vierge F16 (pcs)',    'per_unit', 1, 2);
select pg_temp.ensure_bom('Enveloppe F23 (229*324mm)','Enveloppe vierge F23 (pcs)',    'per_unit', 1, 2);
select pg_temp.ensure_bom('Flag modèle Bidon 2,8*0,5','Structure Flag + bidon (pcs)',  'per_unit', 1, 0);
select pg_temp.ensure_bom('Flag modèle Bidon 2,8*0,5','Bach PVC (m²)',                 'per_area', 1, 5);

-- 6) أسماء شائعة واختصارات (product_aliases) للمطابقة الذكية مع الكتابة الحرة
insert into product_aliases (product_id, alias, lang)
select p.id, a.alias, 'fr'
from (values
  ('Carte visite glacée Recto', 'cv glace'),
  ('Carte visite glacée Recto', 'carte de visite'),
  ('Carte visite glacée Recto/Verso', 'cv glace r/v'),
  ('Carte visite glacée Recto/Verso', 'cv r/v'),
  ('Flyer numérique 150G A5 (15*21) recto', 'flyer a5'),
  ('Flyer numérique 150G A4 (21*29.7) recto', 'flyer a4'),
  ('Carnet de glycémie / contrôle tension 60F Recto (10/21cm)', 'carnet tension'),
  ('Carnet de glycémie / contrôle tension 60F Recto (10/21cm)', 'carnet glycemie'),
  ('Carnet d''entretien A5 25F (15/21cm)', 'carnet entretien a5'),
  ('Carnet d''entretien A6 25F (10/15cm)', 'carnet entretien a6'),
  ('Calendrier sous mains 350g Recto', 'sous main'),
  ('Stylo simple UV', 'stylo'),
  ('Stylo simple UV', 'stylo uv dtf'),
  ('Roll UP 85/200', 'roll up 85'),
  ('Roll UP 85/200', 'rollup 85/200'),
  ('Roll UP 100/200', 'roll up 100'),
  ('Tote bag Blanc recto', 'tot bag'),
  ('Tote bag Blanc recto', 'tote bag'),
  ('Tapis de souris', 'tapis de souris'),
  ('Porte clé métal recto', 'porte cle metal'),
  ('Enveloppe F15 (111*220mm)', 'enveloppe f15'),
  ('Enveloppe F16 (162*229mm)', 'enveloppe f16'),
  ('Enveloppe F23 (229*324mm)', 'enveloppe f23'),
  ('Flag modèle Bidon 2,8*0,5', 'flag bidon')
) as a(p_name, alias)
join products p on p.name = a.p_name
on conflict do nothing;

-- 7) ضمان صلاحيات Open Mode للجداول
grant all on product_variants, bom_versions, bom_lines, product_aliases to anon, authenticated, service_role;

commit;
