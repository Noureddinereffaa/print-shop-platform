-- الجزء 13: سمات الكتالوج وعرض السعر حسب الكمية

-- 1) عمود سمات JSON للمنتجات: سعر الوسيط، الحد الأدنى، شرائح الكمية، ملاحظات
alter table products add column if not exists attributes_json jsonb not null default '{}';
create index if not exists products_attrs_gin on products using gin (attributes_json);

-- 2) عرض السعر حسب الكمية من شرائح الكتالوج
-- security_invoker = on: يفرض RLS للمستعلم بدل المالك (Linter: security_definer_view)
create or replace view product_price_for_qty with (security_invoker = true) as
select p.id as product_id, p.name, t.qty as from_qty, t.price as unit_cost
from products p,
     jsonb_to_recordset(coalesce(p.attributes_json->'price_tiers', '[]'::jsonb))
       as t(qty numeric, price numeric)
union all
select p.id, p.name, coalesce((p.attributes_json->>'min_qty')::numeric, 0),
       (p.attributes_json->>'sous_traitant_cost')::numeric
from products p
where p.attributes_json->'price_tiers' is null or p.attributes_json->'price_tiers' = '[]'::jsonb;

-- تفرّد اسم المنتج: يجعل on conflict do nothing فعالاً في أجزاء الكتالوج
create unique index if not exists products_name_uk on products (name);
