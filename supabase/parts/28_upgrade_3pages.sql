-- ============================================================
-- 28_upgrade_3pages.sql — ترقية القاعدة لمنصة 3 صفحات + بيانات الشيت الحقيقية
-- آمن لإعادة التنفيذ (Idempotent)
-- ============================================================
begin;

-- 1) أعمدة وجداول جديدة للعمل اليومي والربط والاستيراد
alter table orders add column if not exists notes text;

alter table order_lines add column if not exists infographe_id uuid references users(id);
alter table order_lines add column if not exists sort_order int not null default 0;
alter table order_lines add column if not exists qty_detail text;
alter table order_lines add column if not exists montage_state text;
alter table order_lines add column if not exists source_sheet text;
alter table order_lines add column if not exists source_row int;

create index if not exists order_lines_infographe_idx on order_lines(infographe_id);
create index if not exists order_lines_serigraphe_idx on order_lines(serigraphe_id);
create index if not exists order_lines_parent_idx on order_lines(parent_line_id);
create unique index if not exists order_lines_import_uk
  on order_lines (source_sheet, source_row)
  where source_sheet is not null and source_row is not null;

create table if not exists workshop_separators (
  id uuid primary key default gen_random_uuid(),
  origin text not null default 'serigraphie' check (origin in ('impression','serigraphie')),
  month text,
  label text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

-- 2) إصلاح دالة فحص الرصيد وعرض الرصيد/المحجوز لدعم adjust و RESERVE_RELEASE
create or replace view stock_balances with (security_invoker = on) as
select item_id,
       sum(
         case direction
           when 'in' then qty
           when 'out' then -qty
           when 'adjust' then
             case
               when reason like 'RESERVE%' then 0
               when reason like 'ADJUST_MINUS%' then -qty
               else qty
             end
           else 0
         end
       ) as on_hand_qty
from stock_moves
group by item_id;

create or replace view stock_reserved with (security_invoker = on) as
select item_id,
       greatest(0, sum(
         case
           when reason like 'RESERVE_RELEASE%' then -qty
           when reason like 'RESERVE%' then qty
           else 0
         end
       )) as reserved_qty
from stock_moves
where reason like 'RESERVE%'
group by item_id;

create or replace function fn_check_stock_balance() returns trigger as $$
declare new_bal numeric;
begin
  if NEW.direction = 'out' or (NEW.direction = 'adjust' and NEW.reason like 'ADJUST_MINUS%') then
    select coalesce(sum(
      case direction
        when 'in' then qty
        when 'out' then -qty
        when 'adjust' then
          case
            when reason like 'RESERVE%' then 0
            when reason like 'ADJUST_MINUS%' then -qty
            else qty
          end
        else 0
      end
    ), 0) into new_bal
    from stock_moves where item_id = NEW.item_id;

    if new_bal - NEW.qty < 0 then
      raise exception 'رصيد غير كافٍ: المتاح % والمطلوب %', new_bal, NEW.qty;
    end if;
  end if;
  return NEW;
end $$ language plpgsql;

-- 3) إصلاح ترقيم الطلبات ليستخدم NEW.date + قفل تزامن يمنع التكرار
create or replace function fn_next_order_no() returns trigger as $$
declare
  target_date date := coalesce(NEW.date, current_date);
  d text := to_char(target_date, 'YYYYMMDD');
  seq int;
begin
  if NEW.order_no is null or NEW.order_no = '' then
    perform pg_advisory_xact_lock(hashtext('order_no_' || d));
    select coalesce(max(
      case when order_no ~ ('^CMD-' || d || '-[0-9]+$')
           then substring(order_no from '[0-9]+$')::int
           else 0 end
    ), 0) + 1
    into seq
    from orders
    where date = target_date;
    NEW.order_no := 'CMD-' || d || '-' || lpad(seq::text, 2, '0');
  end if;
  return NEW;
end $$ language plpgsql;

-- 4) إصلاح روابط إشعار انتهاء الطلب
create or replace function fn_notify_finished() returns trigger as $$
declare
  o orders; c_name text; a_text text; q numeric; target_path text;
begin
  if NEW.etat = 'finie' and OLD.etat is distinct from 'finie' then
    select * into o from orders where id = NEW.order_id;
    select article_text, quantite into a_text, q from order_lines where id = NEW.id;
    select name into c_name from customers where id = o.customer_id;
    target_path := case when NEW.origin = 'serigraphie' then '/serigraphie?line=' else '/impression?line=' end || NEW.id::text;

    insert into notifications(user_id, type, title, body, link)
    values (o.commercial_id, 'order_ready',
      'الطلب جاهز للتسليم',
      c_name || ' — ' || a_text || ' × ' || q, target_path);

    if NEW.photographer_id is not null then
      insert into notifications(user_id, type, title, body, link)
      values (NEW.photographer_id, 'photo_needed',
        'طلب منتهٍ بانتظار التصوير',
        c_name || ' — ' || a_text || ' × ' || q, target_path);
    end if;
  end if;
  return NEW;
end $$ language plpgsql security definer set search_path = public;

-- 4b) مزامنة الحالة تلقائياً بين الصفحة 1 والصفحة 2 عبر parent_line_id
create or replace function fn_sync_linked_line() returns trigger as $$
begin
  if pg_trigger_depth() > 1 then
    return NEW;
  end if;
  if OLD.etat is distinct from NEW.etat then
    if NEW.parent_line_id is not null then
      update order_lines set etat = NEW.etat where id = NEW.parent_line_id and etat is distinct from NEW.etat;
    end if;
    update order_lines set etat = NEW.etat where parent_line_id = NEW.id and etat is distinct from NEW.etat;
  end if;
  return NEW;
end $$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_sync_linked_line on order_lines;
create trigger trg_sync_linked_line after update of etat on order_lines
  for each row when (OLD.etat is distinct from NEW.etat)
  execute function fn_sync_linked_line();

-- 5) فتح دلو التخزين assets للعرض المباشر مع سياسات Open Mode كاملة
update storage.buckets set public = true where id = 'assets';
drop policy if exists open_mode_storage_update on storage.objects;
create policy open_mode_storage_update on storage.objects
  for update to anon, authenticated
  using (bucket_id = 'assets')
  with check (bucket_id = 'assets');
drop policy if exists open_mode_storage_delete on storage.objects;
create policy open_mode_storage_delete on storage.objects
  for delete to anon, authenticated
  using (bucket_id = 'assets');

-- 6) تفعيل Open Mode و Realtime للجدول الجديد وبقية الجداول التفاعلية
alter table workshop_separators enable row level security;
drop policy if exists open_mode on workshop_separators;
create policy open_mode on workshop_separators for all to anon, authenticated using (true) with check (true);
grant all on workshop_separators to anon, authenticated, service_role;
grant select on stock_balances, stock_reserved, product_price_for_qty to anon, authenticated, service_role;

do $$
declare t text;
begin
  foreach t in array array['workshop_separators', 'tasks', 'assets', 'external_jobs', 'customers'] loop
    begin
      execute format('alter publication supabase_realtime add table %I;', t);
    exception when duplicate_object then null;
    end;
  end loop;
end $$;

-- 7) تحديث القنوات الـ 11 الحقيقية من Google Sheets (وتعطيل القنوات التجريبية إذا لم تكن مستخدمة)
update channels set active = false
where name in ('Impression', 'Sérigraphie', 'Objets pub', 'Grand format', 'Sous-traitance');

insert into channels (name, color, active) values
  ('Service Sérigraphie', '#be185d', true),
  ('Service Dz',          '#7c3aed', true),
  ('مطبعة الفخامة',       '#e11d48', true),
  ('Ilyas',               '#0284c7', true),
  ('Sabrina',             '#ec4899', true),
  ('Golden letter',       '#d97706', true),
  ('Yacoub',              '#0d9488', true),
  ('Houda',               '#6366f1', true),
  ('Rafik',               '#ea580c', true),
  ('AZIZ',                '#16a34a', true),
  ('Twenty print',        '#334155', true)
on conflict (name) do update set color = excluded.color, active = true;

-- 8) تحديث الطاقم الفعلي بأدواره الصحيحة من Google Sheets
insert into users (id, name, role, active) values
  ('00000000-0000-4000-8000-000000000001', 'Reffaa Nono', 'manager',      true),
  ('00000000-0000-4000-8000-000000000002', 'Charaf',      'serigraphe',   true),
  ('00000000-0000-4000-8000-000000000003', 'Omar',        'serigraphe',   true),
  ('00000000-0000-4000-8000-000000000004', 'Yacin',       'serigraphe',   true),
  ('00000000-0000-4000-8000-000000000005', 'Ilyas',       'serigraphe',   true),
  ('00000000-0000-4000-8000-000000000006', 'Mhamed',      'infographe',   true),
  ('00000000-0000-4000-8000-000000000007', 'Yacoub',      'infographe',   true),
  ('00000000-0000-4000-8000-000000000008', 'Juventus',    'infographe',   true),
  ('00000000-0000-4000-8000-000000000009', 'Sorya',       'infographe',   true),
  ('00000000-0000-4000-8000-000000000010', 'Lamia',       'infographe',   true),
  ('00000000-0000-4000-8000-000000000011', 'Raouf',       'infographe',   true),
  ('00000000-0000-4000-8000-000000000012', 'Oussama',     'infographe',   true),
  ('00000000-0000-4000-8000-000000000013', 'Rafik',       'photographer', true),
  ('00000000-0000-4000-8000-000000000014', 'Fadia',       'photographer', true),
  ('00000000-0000-4000-8000-000000000015', 'Commercial',  'commercial',   true)
on conflict (id) do update set name = excluded.name, role = excluded.role, active = true;

-- 9) تحديث إعدادات Envoyer pour والتقنيات الـ 11 الفعلية
insert into settings (key, value) values
  ('envoyer_pour', '{"options": ["UV", "Offset", "Imprimerie Istanbul", "Découpe", "Pelliculage", "Broderie", "Autre"]}'),
  ('techniques',   '{"options": ["Impression", "Sérigraphie", "Résine/Roll Up/Desk", "UV", "Offset", "UV DTF", "DTF", "Etiquette Xerox", "Etiquette Grand Format", "Etiquette Flexo", "Flag / Drapeau"]}')
on conflict (key) do update set value = excluded.value;

-- 10) إضافة أصناف المخزون الحقيقية الـ 42+ من ورقة Stock
insert into stock_items (name, unit, min_qty, attributes) values
  ('Plastique blanc 20*30',              'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"20*30","color":"blanc"}'),
  ('Plastique noir 20*30',               'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"20*30","color":"noir"}'),
  ('Plastique blanc 30*40',              'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"30*40","color":"blanc"}'),
  ('Plastique noir 30*40',               'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"30*40","color":"noir"}'),
  ('Plastique blanc 40*50',              'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"40*50","color":"blanc"}'),
  ('Plastique noir 40*50',               'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"40*50","color":"noir"}'),
  ('Plastique blanc 50*60',              'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"50*60","color":"blanc","note":"300 STORECHAM EN PLUS"}'),
  ('Plastique noir 50*60',               'pcs', 500, '{"type":"sac","family":"Plastique","dimension":"50*60","color":"noir"}'),
  ('Plastique rose 30*40',               'pcs', 200, '{"type":"sac","family":"Plastique","dimension":"30*40","color":"rose"}'),
  ('Sac expédition rose 30*40',          'pcs', 200, '{"type":"sac","family":"Expédition","dimension":"30*40","color":"rose"}'),
  ('Sac expédition blanc 40*50',         'pcs', 200, '{"type":"sac","family":"Expédition","dimension":"40*50","color":"blanc"}'),
  ('Sac expédition blanc 25*35',         'pcs', 200, '{"type":"sac","family":"Expédition","dimension":"25*35","color":"blanc"}'),
  ('Sac ZIP 20*30',                      'pcs', 200, '{"type":"sac","family":"ZIP","dimension":"20*30","color":"transparent"}'),
  ('TNT simple blanc 22*30',             'pcs', 250, '{"type":"sac","family":"TNT","dimension":"22*30","color":"blanc"}'),
  ('TNT simple blanc 35*45',             'pcs', 250, '{"type":"sac","family":"TNT","dimension":"35*45","color":"blanc"}'),
  ('TNT hand bag blanc 35*45',           'pcs', 250, '{"type":"sac","family":"TNT","dimension":"35*45","color":"blanc","style":"hand bag"}'),
  ('TNT simple blanc 45*60',             'pcs', 250, '{"type":"sac","family":"TNT","dimension":"45*60","color":"blanc"}'),
  ('TNT hand bag blanc 40*50',           'pcs', 250, '{"type":"sac","family":"TNT","dimension":"40*50","color":"blanc","style":"hand bag"}'),
  ('Rigide blanc 11*17',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"11*17","color":"blanc"}'),
  ('Rigide blanc 17*24',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"17*24","color":"blanc"}'),
  ('Rigide blanc 19*23',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"19*23","color":"blanc"}'),
  ('Rigide blanc 20*25',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"20*25","color":"blanc"}'),
  ('Rigide blanc 25*37',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"25*37","color":"blanc"}'),
  ('Rigide noir 25*37',                  'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"25*37","color":"noir"}'),
  ('Rigide blanc 28*32',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"28*32","color":"blanc"}'),
  ('Rigide blanc 32*45',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"32*45","color":"blanc"}'),
  ('Rigide blanc 35*50',                 'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"35*50","color":"blanc"}'),
  ('Rigide noir 35*50',                  'pcs', 200, '{"type":"sac","family":"Rigide","dimension":"35*50","color":"noir"}'),
  ('Rigide blanc 58*44',                 'pcs', 100, '{"type":"sac","family":"Rigide","dimension":"58*44","color":"blanc"}'),
  ('Rigide blanc personnalisé 37*25',    'pcs', 100, '{"type":"sac","family":"Rigide","dimension":"37*25","color":"blanc"}'),
  ('Rigide noir personnalisé 37*25',     'pcs', 100, '{"type":"sac","family":"Rigide","dimension":"37*25","color":"noir"}'),
  ('Kraft blanc 18*22',                  'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"18*22","color":"blanc"}'),
  ('Kraft blanc 20*25',                  'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"20*25","color":"blanc"}'),
  ('Kraft marron 20*25',                 'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"20*25","color":"marron"}'),
  ('Kraft blanc 24*28',                  'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"24*28","color":"blanc"}'),
  ('Kraft marron 24*28',                 'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"24*28","color":"marron"}'),
  ('Kraft blanc 28*33',                  'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"28*33","color":"blanc"}'),
  ('Kraft marron 28*33',                 'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"28*33","color":"marron"}'),
  ('Kraft bleu 28*33',                   'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"28*33","color":"bleu"}'),
  ('Kraft blanc 43*45',                  'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"43*45","color":"blanc"}'),
  ('Kraft marron 45*33',                 'pcs', 200, '{"type":"sac","family":"Kraft","dimension":"45*33","color":"marron"}'),
  ('Pochette carte chifa blanche',       'pcs', 500, '{"type":"sac","family":"Pochette","dimension":"standard","color":"blanc"}'),
  ('Pochette carte chifa verte',         'pcs', 500, '{"type":"sac","family":"Pochette","dimension":"standard","color":"vert"}'),
  ('Pochette carte chifa marron',        'pcs', 250, '{"type":"sac","family":"Pochette","dimension":"standard","color":"marron"}')
on conflict (name) do update set attributes = excluded.attributes, min_qty = excluded.min_qty;

-- 11) إدخال أرصدة البداية الحقيقية من ورقة Stock (بتاريخ 26/11، لمرة واحدة فقط)
insert into stock_moves (item_id, direction, qty, reason, user_id)
select si.id, 'in', v.qty, 'Stock initial (feuille Stock 26/11)', '00000000-0000-4000-8000-000000000001'
from (values
  ('Plastique blanc 20*30', 1000::numeric),
  ('Plastique noir 20*30',  1500::numeric),
  ('Plastique blanc 30*40', 5500::numeric),
  ('Plastique blanc 40*50', 5500::numeric),
  ('Plastique blanc 50*60', 4000::numeric),
  ('TNT simple blanc 45*60', 400::numeric)
) as v(name, qty)
join stock_items si on si.name = v.name
where not exists (
  select 1 from stock_moves sm where sm.item_id = si.id and sm.reason = 'Stock initial (feuille Stock 26/11)'
);

commit;
