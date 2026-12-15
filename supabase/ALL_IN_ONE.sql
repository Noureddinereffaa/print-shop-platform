successfully downloaded text file (SHA: d97663dd7f44be55d2d20a7255c09dbbb2b6daf2)-- ============================================================
-- ALL_IN_ONE.sql — السكربت النهائي الكامل بالترتيب الصحيح
-- نفّذه مرة واحدة من فراغ (بعد 00_reset.sql إن أردت التصفية)
-- المراحل: مخطط الجداول ← إشعارات ← تنظيف ← دوال ← RLS ← سياسات
--          ← Triggers ← Storage ← ترحيلات ← بذور ← وضع مفتوح
-- آمن لإعادة التنفيذ: كل جزء idempotent
-- ============================================================

-- ######################## 1) مخطط الجداول (الأول دائماً) ########################

successfully downloaded text file (SHA: 81af8624e2351587b9887b66b67473a71246d852)-- ============================================================
-- منصة إدارة طلبات المطبعة — مخطط قاعدة البيانات (Supabase / Postgres)
-- مطابق لنموذج البيانات في docs/plan.md قسم 2
-- ============================================================

create extension if not exists "pgcrypto";

-- ===== الأنواع المعددة =====
create type user_role      as enum ('manager','commercial','infographe','serigraphe','photographer','storekeeper');
create type etat           as enum ('en_attente','en_cours','finie','annule');
create type design_state   as enum ('none','wip','approved','rejected');
create type consumption_type as enum ('per_unit','per_n_units','per_area','fixed');
create type move_dir       as enum ('in','out','adjust');
create type asset_kind     as enum ('mockup','bat','photo','video');
create type task_type      as enum ('design','print','photo');

-- ===== المستخدمون والقنوات والعملاء =====
create table users (
  id uuid primary key default gen_random_uuid() references auth.users(id) on delete cascade,
  name text not null, phone text, role user_role not null default 'commercial',
  active boolean not null default true, created_at timestamptz not null default now()
);
create table channels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique, color text not null default '#94a3b8',
  active boolean not null default true
);
create table customers (
  id uuid primary key default gen_random_uuid(),
  name text not null, aliases text[] not null default '{}',
  phone text, notes text,
  price numeric(12,2),            -- اختياري معطل (طبقة الأعمال لاحقاً)
  created_at timestamptz not null default now()
);

-- ===== الكتالوج والوصفات =====
create table products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  default_technique text not null, unit text not null,
  category text, area_m2 numeric(10,4),
  status text not null default 'approved' check (status in ('approved','temp')),
  created_at timestamptz not null default now()
);
create table product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  attributes jsonb not null default '{}'   -- مقاس، لون، عدد ألوان، وجهان
);
create table product_aliases (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references products(id) on delete cascade,
  alias text not null, lang text default 'ar'
);
create table bom_versions (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references product_variants(id),
  version_no int not null default 1, active boolean not null default true,
  created_at timestamptz not null default now()
);
create table bom_lines (
  id uuid primary key default gen_random_uuid(),
  bom_version_id uuid not null references bom_versions(id) on delete cascade,
  stock_item_id uuid not null,
  consumption_type consumption_type not null,
  value numeric(12,4) not null default 1,
  waste_pct numeric(5,2) not null default 0,
  conditions jsonb not null default '{}'
);

-- ===== المخزون ودفتر الحركات =====
create table stock_items (
  id uuid primary key default gen_random_uuid(),
  name text not null, unit text not null,
  min_qty numeric(12,2) not null default 0,
  default_supplier text,
  attributes jsonb not null default '{}'   -- نوع، مقاس، لون
);
create table stock_moves (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references stock_items(id) on delete restrict,
  direction move_dir not null, qty numeric(12,2) not null check (qty > 0),
  reason text not null, user_id uuid references users(id),
  order_line_id uuid, created_at timestamptz not null default now()
);
create index on stock_moves (item_id, created_at);

-- الكمية الحالية تُحسب دائماً من الدفتر ولا تُعدَّل مباشرة
create view stock_balances as
select item_id,
       sum(case direction when 'in' then qty when 'out' then -qty else 0 end) as on_hand_qty
from stock_moves group by item_id;

create view stock_reserved as
select item_id, sum(qty) as reserved_qty
from stock_moves where reason like 'RESERVE%' group by item_id;

-- ===== الطلبات =====
create table orders (
  id uuid primary key default gen_random_uuid(),
  order_no text unique, date date not null default current_date,
  channel_id uuid not null references channels(id),
  customer_id uuid not null references customers(id),
  commercial_id uuid not null references users(id),
  priority text not null default 'normal' check (priority in ('normal','urgent')),
  due_date date, etat etat not null default 'en_attente',
  approval_status text not null default 'none' check (approval_status in ('none','pending','approved','rejected')),
  archived boolean not null default false,
  price numeric(12,2), paid numeric(12,2),   -- اختياري معطل (طبقة الأعمال لاحقاً)
  created_at timestamptz not null default now()
);
create index on orders (date);               -- الشهر = فلتر على التاريخ، لا جداول منفصلة

create table order_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  product_id uuid references products(id), variant_id uuid references product_variants(id),
  article_text text not null, quantite numeric(12,2) not null check (quantite > 0),
  technique text not null,                    -- Déstiner à
  attributes jsonb not null default '{}',     -- مواصفات الكيس وغيرها
  bom_version_id uuid references bom_versions(id),  -- الوصفة المجمدة وقت الإنشاء
  etat etat not null default 'en_attente',
  design_state design_state not null default 'none',
  serigraphe_id uuid references users(id), photographer_id uuid references users(id),
  remarque text, parent_line_id uuid references order_lines(id),  -- ربط الصفحة 1 بالصفحة 2
  origin text not null default 'impression' check (origin in ('impression','serigraphie')),
  created_at timestamptz not null default now()
);
create index on order_lines (order_id);
create index on order_lines (technique) where technique = 'Sérigraphie';

create table external_jobs (    -- Envoyer pour
  id uuid primary key default gen_random_uuid(),
  order_line_id uuid not null references order_lines(id) on delete cascade,
  destination text not null, sent_date date, return_date date, cost numeric(12,2)
);
create table tasks (
  id uuid primary key default gen_random_uuid(),
  order_line_id uuid not null references order_lines(id) on delete cascade,
  assignee_id uuid not null references users(id), type task_type not null,
  status text not null default 'open', started_at timestamptz, finished_at timestamptz,
  done_qty numeric(12,2), actual_waste numeric(12,2)
);
create table assets (
  id uuid primary key default gen_random_uuid(),
  order_line_id uuid not null references order_lines(id) on delete cascade,
  kind asset_kind not null, file_url text not null,
  uploaded_by uuid references users(id), uploaded_at timestamptz not null default now()
);
create table status_log (
  id uuid primary key default gen_random_uuid(),
  order_line_id uuid not null references order_lines(id) on delete cascade,
  old_etat etat, new_etat etat not null, user_id uuid references users(id),
  at timestamptz not null default now()
);
create table notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  type text not null, title text not null, body text, link text,
  read_at timestamptz, created_at timestamptz not null default now()
);
create index on notifications (user_id, read_at);

create table settings (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
create table audit_log (
  id uuid primary key default gen_random_uuid(),
  table_name text not null, record_id uuid not null, field text not null,
  old_value text, new_value text, user_id uuid references users(id),
  at timestamptz not null default now()
);

-- ============================================================
-- Row Level Security: أدوار حسب users.role = auth.uid()
-- ============================================================
alter table orders enable row level security;
alter table order_lines enable row level security;
alter table tasks enable row level security;
alter table stock_items enable row level security;
alter table stock_moves enable row level security;
alter table notifications enable row level security;
alter table settings enable row level security;

create or replace function current_role_of() returns user_role as $$
  select role from users where id = auth.uid();
$$ language sql stable security definer;

-- مدير: كل شيء. أمثلة السياسات (تستكمل لكل جدول بنفس النمط):
create policy orders_manager_all on orders for all
  using (current_role_of() = 'manager');
create policy orders_commercial_own on orders for all
  using (commercial_id = auth.uid() or current_role_of() = 'manager');
create policy tasks_assignee on tasks for all
  using (assignee_id = auth.uid() or current_role_of() in ('manager'));
create policy notifications_own on notifications for all
  using (user_id = auth.uid());
create policy stock_storekeeper on stock_items for select
  using (current_role_of() in ('manager','storekeeper','commercial','infographe','serigraphe','photographer'));
-- ملاحظة: لا حذف نهائي — أرشفة فقط (archived / active = false)


-- ######################## جزء: 01_push_table ########################

successfully downloaded text file (SHA: 1e4d9c897269c5c22e3af851f0a056bfd4b72faf)-- الجزء 01: جدول اشتراكات Web Push (ينفَّذ أولاً قبل السياسات)

-- ===== 0) جدول اشتراكات Web Push أولاً (قبل أي سياسة تشير إليه) =====
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_token text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on push_subscriptions(user_id);

-- sync:1797149877941


-- ######################## جزء: 02_drop_legacy ########################

successfully downloaded text file (SHA: ae2b33c234e20135e8602a7021b3b2b788a884c0)-- الجزء 02: تنظيف السياسات القديمة (آمن للتكرار)

-- ===== 1) حذف السياسات النموذجية القديمة من 01_schema.sql (تتعارض مع الجديدة) =====
do $$
declare p record;
begin
  for p in
    select schemaname, tablename, policyname from pg_policies
    where schemaname = 'public'
  loop
    execute format('drop policy if exists %I on %I.%I;', p.policyname, p.schemaname, p.tablename);
  end loop;
end $$;

-- sync:1797149880871


-- ######################## جزء: 03_helper_functions ########################

successfully downloaded text file (SHA: b02c210c082a7e9e4a2ac36b087955473a33a59a)-- الجزء 03: الدوال المساعدة للأدوار

-- ===== 2) دوال مساعدة (Security Definer لتجنب الاستعلام التكراري في RLS) =====
create or replace function current_role_of() returns user_role as $$
  select role from users where id = auth.uid();
$$ language sql stable security definer set search_path = public;

create or replace function is_manager() returns boolean as $$
  select current_role_of() = 'manager';
$$ language sql stable security definer set search_path = public;

create or replace function is_active_user() returns boolean as $$
  select exists(select 1 from users where id = auth.uid() and active);
$$ language sql stable security definer set search_path = public;

-- sync:1797149884073


-- ######################## جزء: 04_rls_enable ########################

successfully downloaded text file (SHA: 49012e37564d72850106624b2b2fe6e0375ffafc)-- الجزء 04: تفعيل RLS على كل الجداول

-- ===== 3) تفعيل RLS على كل الجداول (بلا استثناء) =====
do $$
declare t text;
begin
  foreach t in array array[
    'users','channels','customers','products','product_variants','product_aliases',
    'bom_versions','bom_lines','stock_items','stock_moves','orders','order_lines',
    'external_jobs','tasks','assets','status_log','notifications','settings',
    'audit_log','push_subscriptions'
  ] loop
    execute format('alter table if exists %I enable row level security;', t);
  end loop;
end $$;

-- sync:1797149887137


-- ######################## جزء: 05_policies_users_settings ########################

successfully downloaded text file (SHA: f92f39e7a6f93dd2f6d4a879afcb4c688fb3c7ab)-- الجزء 05: سياسات users وsettings

-- users: النشطون يرون زملاءهم، تعديل المدير، وتعديل ذاتي بلا تغيير الدور
drop policy if exists users_select_all on users;
create policy users_select_all on users for select
  using (is_active_user());
drop policy if exists users_manager_update on users;
create policy users_manager_update on users for update
  using (is_manager());
drop policy if exists users_self_update on users;
create policy users_self_update on users for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = current_role_of()); -- current_role_of صلاحيتها security definer: بلا تكرار


-- ######################## جزء: 06_policies_catalog ########################

successfully downloaded text file (SHA: 80ef63a1bc2311cb2b12515a5660f165dea67cc7)-- الجزء 06: سياسات الكتالوج (channels, products, bom...)

-- channels / products / variants / aliases / bom: قراءة للجميع، كتابة للمدير فقط
do $$
declare t text;
begin
  foreach t in array array['channels','products','product_variants','product_aliases','bom_versions','bom_lines']
  loop
    execute format('drop policy if exists %I on %I;', t || '_select', t);
    execute format('create policy %I on %I for select using (is_active_user());', t || '_select', t);
    execute format('drop policy if exists %I on %I;', t || '_insert', t);
    execute format('create policy %I on %I for insert with check (is_manager());', t || '_insert', t);
    execute format('drop policy if exists %I on %I;', t || '_update', t);
    execute format('create policy %I on %I for update using (is_manager());', t || '_update', t);
    execute format('drop policy if exists %I on %I;', t || '_delete', t);
    execute format('create policy %I on %I for delete using (is_manager());', t || '_delete', t);
  end loop;
end $$;


-- ######################## جزء: 07_policies_settings_customers_orders ########################

successfully downloaded text file (SHA: 873cfccfb8c0dca1c4afb4041d5a90eafc21497e)-- الجزء 07: سياسات settings وcustomers وorders

-- settings: قراءة للجميع، كتابة للمدير فقط
drop policy if exists settings_select on settings;
create policy settings_select on settings for select using (is_active_user());
drop policy if exists settings_write on settings;
create policy settings_write on settings for all using (is_manager()) with check (is_manager());

-- customers: قراءة للجميع، إنشاء للمدير والـ Commercial، تعديل للاثنين، حذف للمدير
drop policy if exists customers_select on customers;
create policy customers_select on customers for select using (is_active_user());
drop policy if exists customers_insert on customers;
create policy customers_insert on customers for insert
  with check (current_role_of() in ('manager','commercial'));
drop policy if exists customers_update on customers;
create policy customers_update on customers for update
  using (is_manager() or current_role_of() = 'commercial');
drop policy if exists customers_delete on customers;
create policy customers_delete on customers for delete using (is_manager());

-- orders: الكل يقرأ، Commercial ينشئ ويعدل طلباته، المدير كل شيء
drop policy if exists orders_select on orders;
create policy orders_select on orders for select using (is_active_user());
drop policy if exists orders_insert on orders;
create policy orders_insert on orders for insert
  with check (current_role_of() in ('manager','commercial') and commercial_id = auth.uid());
drop policy if exists orders_update on orders;
create policy orders_update on orders for update
  using (is_manager() or (current_role_of() = 'commercial' and commercial_id = auth.uid()));
drop policy if exists orders_delete_none on orders;
create policy orders_delete_none on orders for delete using (is_manager()); -- أرشفة بدل الحذف


-- ######################## جزء: 08_policies_lines_tasks ########################

successfully downloaded text file (SHA: c8cb81ad32d0eca3978371635d29924dd1902769)-- الجزء 08: سياسات order_lines وexternal_jobs وtasks

-- order_lines: الكل يقرأ؛ الكتابة حسب الدور
drop policy if exists order_lines_select on order_lines;
create policy order_lines_select on order_lines for select using (is_active_user());
-- دوال وسيطة security definer: تفحص ملكية السطر دون تكرار RLS على order_lines
create or replace function fn_line_allowed_for(p_line_id uuid) returns boolean as $
  select exists (
    select 1 from order_lines ol join orders o on o.id = ol.order_id
    where ol.id = coalesce(
            (select parent_line_id from order_lines where id = p_line_id),
            p_line_id)
      and o.commercial_id = auth.uid()
      and o.etat not in ('finie','annule')
  );
$ language sql stable security definer set search_path = public;

drop policy if exists order_lines_insert on order_lines;
create policy order_lines_insert on order_lines for insert
  with check (
    current_role_of() in ('manager','commercial')
    or (current_role_of() in ('infographe','serigraphe') and fn_line_allowed_for(order_lines.id))
  );
drop policy if exists order_lines_update on order_lines;
create policy order_lines_update on order_lines for update
  using (
    is_manager()
    or (current_role_of() = 'commercial' and exists (
      select 1 from orders o where o.id = order_lines.order_id and o.commercial_id = auth.uid()))
    or (current_role_of() in ('infographe','serigraphe') and exists (
      select 1 from tasks t where t.order_line_id = order_lines.id and t.assignee_id = auth.uid()))
  );

-- external_jobs: تبعية لأسطر الطلبات
drop policy if exists external_jobs_select on external_jobs;
create policy external_jobs_select on external_jobs for select using (is_active_user());
drop policy if exists external_jobs_write on external_jobs;
create policy external_jobs_write on external_jobs for all
  using (is_manager() or current_role_of() = 'commercial')
  with check (is_manager() or current_role_of() = 'commercial');

-- tasks: العامل يرى مهامه ويحدثها، المدير كل شيء
drop policy if exists tasks_select on tasks;
create policy tasks_select on tasks for select using (
  is_manager() or assignee_id = auth.uid()
  or (current_role_of() = 'commercial' and exists (
    select 1 from order_lines ol join orders o on o.id = ol.order_id
    where ol.id = tasks.order_line_id and o.commercial_id = auth.uid()))
);
drop policy if exists tasks_manager_write on tasks;
create policy tasks_manager_write on tasks for all using (is_manager()) with check (is_manager());
drop policy if exists tasks_assignee_update on tasks;
create policy tasks_assignee_update on tasks for update
  using (assignee_id = auth.uid())
  with check (assignee_id = auth.uid());


-- ######################## جزء: 09_policies_assets_logs_stock ########################

successfully downloaded text file (SHA: 163e0a8ed77715e4a8cf93ac6d049332549e771a)-- الجزء 09: سياسات assets وسجلات المخزون والإشعارات

-- assets: قراءة للجميع، رفع باسمه، حذف للمدير فقط
drop policy if exists assets_select on assets;
create policy assets_select on assets for select using (is_active_user());
drop policy if exists assets_insert on assets;
create policy assets_insert on assets for insert
  with check (uploaded_by = auth.uid() or is_manager());
drop policy if exists assets_delete on assets;
create policy assets_delete on assets for delete using (is_manager());

-- status_log / audit_log: قراءة للمدير، الإدراج آلي من Triggers (security definer)
drop policy if exists status_log_manager_read on status_log;
create policy status_log_manager_read on status_log for select using (is_manager());
drop policy if exists audit_log_manager_read on audit_log;
create policy audit_log_manager_read on audit_log for select using (is_manager());

-- stock_items: كل النشطين يقرؤون، كتابة للمدير وأمين المخزن
drop policy if exists stock_items_select on stock_items;
create policy stock_items_select on stock_items for select using (is_active_user());
drop policy if exists stock_items_write on stock_items;
create policy stock_items_write on stock_items for all
  using (current_role_of() in ('manager','storekeeper'))
  with check (current_role_of() in ('manager','storekeeper'));

-- stock_moves: قراءة للجميع، إدراج للمخزن/المدير/المنفذ، لا تعديل ولا حذف (دفتر)
drop policy if exists stock_moves_select on stock_moves;
create policy stock_moves_select on stock_moves for select using (is_active_user());
drop policy if exists stock_moves_insert on stock_moves;
create policy stock_moves_insert on stock_moves for insert
  with check (
    current_role_of() in ('manager','storekeeper')
    or (current_role_of() in ('infographe','serigraphe') and user_id = auth.uid())
  );

-- notifications: ملكية شخصية؛ الإدراج من Triggers (security definer يتجاوز RLS)
drop policy if exists notifications_select_own on notifications;
create policy notifications_select_own on notifications for select using (user_id = auth.uid());
drop policy if exists notifications_update_read on notifications;
create policy notifications_update_read on notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- push_subscriptions: كل مستخدم يدير اشتراكاته
drop policy if exists push_subscriptions_own on push_subscriptions;
create policy push_subscriptions_own on push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());


-- ######################## جزء: 10_trigger_audit ########################

successfully downloaded text file (SHA: 3753283ea4b0ed9db2cf9a2e73f13c5c04f38f6f)-- الجزء 10: Trigger التدقيق الشامل

-- ===== 5) Triggers التدقيق (كل إدراج وتعديل يُسجَّل حقل بحقل) =====
create or replace function fn_audit_row() returns trigger as $$
declare
  rec_old jsonb; rec_new jsonb; k text; v_old text; v_new text;
begin
  if TG_OP = 'UPDATE' then
    rec_old := to_jsonb(OLD); rec_new := to_jsonb(NEW);
    for k in select jsonb_object_keys(rec_new) loop
      v_old := rec_old ->> k; v_new := rec_new ->> k;
      if coalesce(v_old, '~') is distinct from coalesce(v_new, '~') and k not in ('updated_at') then
        insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
        values (TG_TABLE_NAME, coalesce(rec_new->>'id', rec_old->>'id')::uuid, k, v_old, v_new, auth.uid());
      end if;
    end loop;
    return NEW;
  elsif TG_OP = 'INSERT' then
    rec_new := to_jsonb(NEW);
    insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
    values (TG_TABLE_NAME, (rec_new->>'id')::uuid, '__insert', null, rec_new::text, auth.uid());
    return NEW;
  end if;
  return null;
end $$ language plpgsql security definer set search_path = public;

do $$
declare t text;
begin
  foreach t in array array[
    'orders','order_lines','tasks','stock_items','external_jobs',
    'customers','products','bom_lines','bom_versions','settings','users'
  ] loop
    execute format('drop trigger if exists trg_audit_%s on %I;', t, t);
    execute format('create trigger trg_audit_%s after insert or update on %I for each row execute function fn_audit_row();', t, t);
  end loop;
end $$;

-- sync:1797149890218


-- ######################## جزء: 11_trigger_status_notify ########################

successfully downloaded text file (SHA: a7183079b2f5940e8a14f848e2766ab242635c60)-- الجزء 11: سجل الحالة + إشعار Finie التلقائي

-- ===== 6) سجل الحالة التلقائي: كل تغيير Etat في order_lines =====
create or replace function fn_status_log() returns trigger as $$
begin
  if OLD.etat is distinct from NEW.etat then
    insert into status_log(order_line_id, old_etat, new_etat, user_id)
    values (NEW.id, OLD.etat, NEW.etat, auth.uid());
  end if;
  return NEW;
end $$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_status_log on order_lines;
create trigger trg_status_log after update of etat on order_lines
  for each row when (OLD.etat is distinct from NEW.etat)
  execute function fn_status_log();

-- ===== 7) إشعار Finie التلقائي: للـ Commercial وللمصور =====
create or replace function fn_notify_finished() returns trigger as $$
declare
  o orders; c_name text; a_text text; q numeric;
begin
  if NEW.etat = 'finie' and OLD.etat is distinct from 'finie' then
    select * into o from orders where id = NEW.order_id;
    select article_text, quantite into a_text, q from order_lines where id = NEW.id;
    select name into c_name from customers where id = o.customer_id;

    insert into notifications(user_id, type, title, body, link)
    values (o.commercial_id, 'order_ready',
      'الطلب جاهز للتسليم',
      c_name || ' — ' || a_text || ' × ' || q, '/line/' || NEW.id::text);

    if NEW.photographer_id is not null then
      insert into notifications(user_id, type, title, body, link)
      values (NEW.photographer_id, 'photo_needed',
        'طلب منتهٍ بانتظار التصوير',
        c_name || ' — ' || a_text || ' × ' || q, '/line/' || NEW.id::text || '/media');
    end if;
  end if;
  return NEW;
end $$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_notify_finished on order_lines;
create trigger trg_notify_finished after update of etat on order_lines
  for each row when (NEW.etat = 'finie')
  execute function fn_notify_finished();

-- sync:1797149893117


-- ######################## جزء: 12_storage ########################

successfully downloaded text file (SHA: 1e05e867925482947ef8d987eb332ae6eab3326f)-- الجزء 12: سياسات Storage لملفات الطلبات

-- ===== 8) سياسات Storage لمجلد ملفات الطلبات =====
insert into storage.buckets (id, name, public) values ('assets', 'assets', false)
  on conflict (id) do nothing;

drop policy if exists assets_bucket_read on storage.objects;
create policy assets_bucket_read on storage.objects for select
  using (bucket_id = 'assets' and is_active_user());

drop policy if exists assets_bucket_insert on storage.objects;
create policy assets_bucket_insert on storage.objects for insert
  with check (bucket_id = 'assets' and is_active_user());

drop policy if exists assets_bucket_update on storage.objects;
create policy assets_bucket_update on storage.objects for update
  using (bucket_id = 'assets' and is_active_user()
         and (owner_id = auth.uid()::text or is_manager()));

drop policy if exists assets_bucket_delete on storage.objects;
create policy assets_bucket_delete on storage.objects for delete
  using (bucket_id = 'assets' and is_manager());

-- ===== 9) ملاحظات تشغيلية =====
-- - لا حذف نهائي: archived/active فقط؛ الحذف للمدير لطوارئ الجرد.
-- - الدوال security definer تتجاوز RLS عمداً للتسجيل الآلي.
-- - تحديث المخزون = حركة جديدة في stock_moves دائماً.
-- - عمود p256dh/auth في push_subscriptions: الحقل اسمه auth_token لتجنب التعارض.

-- sync:1797149896261


-- ######################## جزء: 13_migration_catalog_attrs ########################

successfully downloaded text file (SHA: 4ab36fc689a7f285f1922a42c290ee41e3186628)-- الجزء 13: سمات الكتالوج وعرض السعر حسب الكمية

-- 1) عمود سمات JSON للمنتجات: سعر الوسيط، الحد الأدنى، شرائح الكمية، ملاحظات
alter table products add column if not exists attributes_json jsonb not null default '{}';
create index if not exists products_attrs_gin on products using gin (attributes_json);

-- 2) عرض السعر حسب الكمية من شرائح الكتالوج
create or replace view product_price_for_qty as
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



-- (يتبع في الدفعة التالية...)
