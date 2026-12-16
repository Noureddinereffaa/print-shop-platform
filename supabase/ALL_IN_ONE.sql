-- ============================================================
-- ALL_IN_ONE.sql — السكربت النهائي الكامل بالترتيب الصحيح
-- نفّذه مرة واحدة من فراغ (بعد 00_reset.sql إن أردت التصفية)
-- المراحل: مخطط الجداول ← إشعارات ← تنظيف ← دوال ← RLS ← سياسات
--          ← Triggers ← Storage ← ترحيلات ← بذور ← وضع مفتوح
-- آمن لإعادة التنفيذ: كل جزء idempotent
-- ============================================================

-- ######################## 1) مخطط الجداول (الأول دائماً) ########################

-- ============================================================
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
-- security_invoker = on: يفرض RLS للمستعلم بدل المالك (Linter: security_definer_view)
create view stock_balances with (security_invoker = true) as
select item_id,
       sum(case direction when 'in' then qty when 'out' then -qty else 0 end) as on_hand_qty
from stock_moves group by item_id;

create view stock_reserved with (security_invoker = true) as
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
$$$ language sql stable security definer;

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


-- ######################## 1.5) شبكة أمان: دوال الأدوار مبكراً + تدقيق متسامح ########################
alter table audit_log alter column record_id drop not null;

create or replace function current_role_of() returns user_role as $$
  select role from users where id = auth.uid();
$$ language sql stable security definer set search_path = public;

create or replace function is_active_user() returns boolean as $$
  select exists(select 1 from users where id = auth.uid() and active);
$$ language sql stable security definer set search_path = public;

create or replace function is_manager() returns boolean as $$
  select current_role_of() = 'manager';
$$ language sql stable security definer set search_path = public;

-- ######################## جزء: 01_push_table ########################

-- الجزء 01: جدول اشتراكات Web Push (ينفَّذ أولاً قبل السياسات)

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

-- الجزء 02: تنظيف السياسات القديمة (آمن للتكرار)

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

-- الجزء 03: الدوال المساعدة للأدوار

-- ===== 2) دوال مساعدة (Security Definer لتجنب الاستعلام التكراري في RLS) =====
create or replace function current_role_of() returns user_role as $$
  select role from users where id = auth.uid();
$$$ language sql stable security definer set search_path = public;

create or replace function is_manager() returns boolean as $$
  select current_role_of() = 'manager';
$$$ language sql stable security definer set search_path = public;

create or replace function is_active_user() returns boolean as $$
  select exists(select 1 from users where id = auth.uid() and active);
$$$ language sql stable security definer set search_path = public;

-- sync:1797149884073


-- ######################## جزء: 04_rls_enable ########################

-- الجزء 04: تفعيل RLS على كل الجداول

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

-- الجزء 05: سياسات users وsettings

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

-- الجزء 06: سياسات الكتالوج (channels, products, bom...)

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

-- الجزء 07: سياسات settings وcustomers وorders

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

-- الجزء 08: سياسات order_lines وexternal_jobs وtasks

-- order_lines: الكل يقرأ؛ الكتابة حسب الدور
drop policy if exists order_lines_select on order_lines;
create policy order_lines_select on order_lines for select using (is_active_user());
-- دوال وسيطة security definer: تفحص ملكية السطر دون تكرار RLS على order_lines
create or replace function fn_line_allowed_for(p_line_id uuid) returns boolean as $$
  select exists (
    select 1 from order_lines ol join orders o on o.id = ol.order_id
    where ol.id = coalesce(
            (select parent_line_id from order_lines where id = p_line_id),
            p_line_id)
      and o.commercial_id = auth.uid()
      and o.etat not in ('finie','annule')
  );
$$ language sql stable security definer set search_path = public;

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

-- الجزء 09: سياسات assets وسجلات المخزون والإشعارات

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

-- الجزء 10: Trigger التدقيق الشامل

-- ===== 5) Triggers التدقيق (كل إدراج وتعديل يُسجَّل حقل بحقل) =====
-- معرف التدقيق الآمن: يقبل الصفوف بلا id أو بمعرف نصي غير uuid (settings مثلاً)
create or replace function fn_audit_record_id(js jsonb) returns uuid as $$
  select case
    when js is null then null
    when coalesce(nullif(js->>'id',''), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (js->>'id')::uuid
    else null
  end;
$$ language sql stable;

create or replace function fn_audit_row() returns trigger as $$
declare rec_old jsonb; rec_new jsonb; k text; v_old text; v_new text;
begin
  if TG_OP = 'UPDATE' then
    rec_old := to_jsonb(OLD); rec_new := to_jsonb(NEW);
    for k in select jsonb_object_keys(rec_new) loop
      v_old := rec_old ->> k; v_new := rec_new ->> k;
      if coalesce(v_old, '~') is distinct from coalesce(v_new, '~') and k not in ('updated_at') then
        insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
        values (TG_TABLE_NAME, fn_audit_record_id(coalesce(rec_new, rec_old)), k, v_old, v_new, auth.uid());
      end if;
    end loop;
    return NEW;
  elsif TG_OP = 'INSERT' then
    rec_new := to_jsonb(NEW);
    insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
    values (TG_TABLE_NAME, fn_audit_record_id(rec_new), '__insert', null, rec_new::text, auth.uid());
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

-- الجزء 11: سجل الحالة + إشعار Finie التلقائي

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

-- الجزء 12: سياسات Storage لملفات الطلبات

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



-- ######################## جزء: 14_migration_guards ########################

-- الجزء 14: منع الرصيد السالب + ترقيم الطلبات + updated_at

-- 3) منع حركات المخزون بكمية سالبة (الرصيد لا ينزل تحت صفر إلا بحركة adjust موثقة)
create or replace function fn_check_stock_balance() returns trigger as $$
declare new_bal numeric;
begin
  if NEW.direction = 'out' then
    select coalesce(sum(case direction when 'in' then qty when 'out' then -qty else 0 end), 0)
      into new_bal from stock_moves where item_id = NEW.item_id;
    if new_bal - NEW.qty < 0 then
      raise exception 'رصيد غير كافٍ: المتاح % والمطلوب %', new_bal, NEW.qty;
    end if;
  end if;
  return NEW;
end $$ language plpgsql;

drop trigger if exists trg_check_stock_balance on stock_moves;
create trigger trg_check_stock_balance before insert on stock_moves
  for each row execute function fn_check_stock_balance();

-- 4) توليد رقم الطلب اليومي تلقائياً: CMD-20261203-01
create or replace function fn_next_order_no() returns trigger as $$
declare seq int; d text := to_char(current_date, 'YYYYMMDD');
begin
  if NEW.order_no is null or NEW.order_no = '' then
    select count(*) + 1 into seq from orders where date = current_date;
    NEW.order_no := 'CMD-' || d || '-' || lpad(seq::text, 2, '0');
  end if;
  return NEW;
end $$ language plpgsql;

drop trigger if exists trg_next_order_no on orders;
create trigger trg_next_order_no before insert on orders
  for each row execute function fn_next_order_no();

-- 5) تحديث updated_at تلقائياً في settings
create or replace function fn_touch_updated_at() returns trigger as $$
begin NEW.updated_at = now(); return NEW; end $$ language plpgsql;
drop trigger if exists trg_touch_settings on settings;
create trigger trg_touch_settings before update on settings
  for each row execute function fn_touch_updated_at();

-- sync:1797149905276


-- ######################## جزء: 15_seed_catalog_A_C ########################

-- الجزء 15: كتالوج الوسيط — الفئات A-C (76 صنف)

begin;

insert into products (name, default_technique, unit, category, status, attributes_json) values ('Agenda bureau 600da', 'UV / Sérigraphie', 'pcs', 'A', 'approved', '{"sous_traitant_cost":570,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Agenda bureau seinture 700da', 'UV / Sérigraphie', 'pcs', 'A', 'approved', '{"sous_traitant_cost":670,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Agendas journalier 850da', 'UV / Sérigraphie', 'pcs', 'A', 'approved', '{"sous_traitant_cost":820,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Agenda journalier seinture 950da', 'UV / Sérigraphie', 'pcs', 'A', 'approved', '{"sous_traitant_cost":920,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Agendas bureau Grand 950da', 'UV / Sérigraphie', 'pcs', 'A', 'approved', '{"sous_traitant_cost":920,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Agenda bureau seinture Grand 1050da', 'UV / Sérigraphie', 'pcs', 'A', 'approved', '{"sous_traitant_cost":1020,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Autocollant PVC + découpe', 'Grand format', 'm2', 'A', 'approved', '{"sous_traitant_cost":1000,"source":"Liste sous-traitant 2026","condition":"par m²","note":"+1300 Da/m² (نسختان سعرية)"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Autocollant papier sans pelliculage', 'Impression', 'feuille', 'A', 'approved', '{"sous_traitant_cost":120,"source":"Liste sous-traitant 2026","condition":"par feuille"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Autocollant papier avec pelliculage', 'Impression', 'feuille', 'A', 'approved', '{"sous_traitant_cost":150,"source":"Liste sous-traitant 2026","condition":"par feuille"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bach', 'Grand format', 'm2', 'A', 'approved', '{"sous_traitant_cost":1000,"source":"Liste sous-traitant 2026","condition":"par m²"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bloc notes 50p A6 intérieur couleur', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":180,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":145},{"qty":200,"price":130},{"qty":300,"price":120},{"qty":1000,"price":110}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bloc notes 50p A6 intérieur noir&blanc', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":145,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":110},{"qty":200,"price":95},{"qty":300,"price":85},{"qty":1000,"price":75}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bloc notes 50p A5 intérieur couleur + socle imprimé', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":330,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":270},{"qty":200,"price":240},{"qty":300,"price":220},{"qty":1000,"price":200}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bloc notes 50p A5 intérieur noir&blanc + socle imprimé', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":250,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":220},{"qty":200,"price":200},{"qty":300,"price":180},{"qty":1000,"price":160}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bon de livraison simple 40F A6 papier ordinaire', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":140,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":130},{"qty":300,"price":110},{"qty":1000,"price":90}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bon de livraison NCR 40F rouge/blanc A6', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":240,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":230},{"qty":300,"price":210},{"qty":1000,"price":170}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bon de livraison simple 40F A5', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":220,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":200},{"qty":300,"price":160},{"qty":1000,"price":140}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bon de livraison simple 40F DL (10/21cm)', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":150,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":140},{"qty":300,"price":120},{"qty":1000,"price":90}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Bon de livraison simple 40F A4', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":380,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":360},{"qty":300,"price":330},{"qty":1000,"price":290}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carnet d''entretien A6 25F (10/15cm)', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":150,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":130},{"qty":300,"price":110},{"qty":1000,"price":90},{"qty":3000,"price":75}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carnet d''entretien A5 25F (15/21cm)', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":180,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":160},{"qty":300,"price":140},{"qty":1000,"price":120},{"qty":3000,"price":105}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carnet de glycémie / contrôle tension 60F Recto (10/21cm)', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":180,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"depuis 50 pcs","price_tiers":[{"qty":100,"price":170},{"qty":200,"price":160},{"qty":300,"price":145},{"qty":1000,"price":125}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier mural simple', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":170,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier mural 12', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":440,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier mural 06', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":360,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier chevalet spirale 15*21 Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":450,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier chevalet spirale 15*21 Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":560,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier mini chevalet Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":300,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier mini chevalet Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":410,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier chevalet bloc note Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":480,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier chevalet bloc note Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":590,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier chevalet simple', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":130,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier sous mains 350g Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":160,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier sous mains 350g Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":190,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier sous mains gri-gri Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":360,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Calendrier sous mains gri-gri Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":470,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite sans pelliculage Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":9,"source":"Liste sous-traitant 2026","min_qty":300,"condition":"min 300 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite sans pelliculage Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":10,"source":"Liste sous-traitant 2026","min_qty":300,"condition":"min 300 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite avec pelliculage Mat/Brillant Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":11,"source":"Liste sous-traitant 2026","min_qty":300,"condition":"min 300 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite avec pelliculage Mat/Brillant Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":12,"source":"Liste sous-traitant 2026","min_qty":300,"condition":"min 300 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite 3D 700G', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":20,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite 3D 800G', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":23,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite VIP 700G', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":28,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite VIP+3D Papier 700g', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":30,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite VIP Recto + 3D Verso Papier 700g', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":24,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"min 500 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite glacée Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":11,"source":"Liste sous-traitant 2026","min_qty":300,"condition":"min 300 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite glacée Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":14,"source":"Liste sous-traitant 2026","min_qty":300,"condition":"min 300 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite PVC Transparent Normal', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":45,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"min 500 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite PVC Transparent avec Dorure', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":56,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"min 500 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite PVC Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":38,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite PVC Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":48,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite CANAR 900G 500P', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":110,"source":"Liste sous-traitant 2026","condition":"par commande"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite CANAR 900G 1000P', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":90,"source":"Liste sous-traitant 2026","condition":"par commande"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite super VIP 1200G 500P', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":140,"source":"Liste sous-traitant 2026","condition":"par commande"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite super VIP 1200G 1000P', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":110,"source":"Liste sous-traitant 2026","condition":"par commande"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite LUXURY papier noir 600G 500P', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":120,"source":"Liste sous-traitant 2026","condition":"par commande"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Carte visite LUXURY papier noir 600G 1000P', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":100,"source":"Liste sous-traitant 2026","condition":"par commande"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Cartes Parfumées Normales 1000', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":42000,"source":"Liste sous-traitant 2026","condition":"par commande","price_tiers":[{"qty":2000,"price":78000},{"qty":3000,"price":117000},{"qty":5000,"price":185000}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Cartes Parfumées VIP 1000', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":46000,"source":"Liste sous-traitant 2026","condition":"par commande","price_tiers":[{"qty":2000,"price":87000},{"qty":3000,"price":124000},{"qty":5000,"price":205000},{"qty":10000,"price":360000}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Casquette', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":650,"source":"Liste sous-traitant 2026","min_qty":5,"condition":"depuis 5 pcs","price_tiers":[{"qty":50,"price":570}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Canva', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":1700,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 150G Recto sans pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":130,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 150G Recto/Verso sans pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":155,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 150G Recto avec pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":145,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 250G Recto sans pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":150,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 250G Recto/Verso sans pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":175,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 250G Recto avec pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":165,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 250G Recto/Verso avec pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":205,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 350G Recto sans pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":165,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 350G Recto/Verso sans pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":195,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 350G Recto avec pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":180,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise simple 350G Recto/Verso avec pelliculage', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":225,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise à rabat simple 500P Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":95,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":80},{"qty":2000,"price":70},{"qty":3000,"price":60}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise à rabat simple 500P Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":105,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":95},{"qty":2000,"price":90},{"qty":3000,"price":80}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise à rabat Spéciale 500P Recto', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":115,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":100},{"qty":2000,"price":90},{"qty":3000,"price":85}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Chemise à rabat Spéciale 500P Recto/Verso', 'Impression', 'pcs', 'B', 'approved', '{"sous_traitant_cost":125,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":110},{"qty":2000,"price":100},{"qty":3000,"price":90}]}') on conflict do nothing;

commit;

-- sync:1797149908668


-- ######################## جزء: 16_seed_catalog_D_F ########################

-- الجزء 16: كتالوج الوسيط — الفئات D-F (58 صنف)

begin;

insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G A5 (21/15) sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":47,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G A5 (21/15) avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":52,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G A4 (21/29.7) sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":77,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G A4 (21/29.7) avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":87,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G (21*45) sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":147,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G (21*45) avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":167,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G A3 (32*48) sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":167,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant numérique 250G A3 (32*48) avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":187,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G A5 sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":18,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G A5 avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":23,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G A4 sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":33,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G A4 avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":41,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G (21*45) sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":38,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G (21*45) avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":47,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G A3 sans pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":48,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Dépliant OFFSET 250G A3 avec pelliculage', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":61,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Desk PVC carré', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":23000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Desk PVC oval', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":26000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Desk MDF oval', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":29000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Drapeau inox normal', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":1600,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Drapeau inox double', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":2000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Drapeau cristal normal', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":2000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Drapeau cristal double', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":2400,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Drapeau Grand normal (1,5*1 m)', 'Impression', 'pcs', 'D', 'approved', '{"sous_traitant_cost":19000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Enveloppe F10 (114*162mm)', 'Impression', 'pcs', 'E', 'approved', '{"sous_traitant_cost":21,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":18}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Enveloppe F15 (111*220mm)', 'Impression', 'pcs', 'E', 'approved', '{"sous_traitant_cost":24,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":21}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Enveloppe F16 (162*229mm)', 'Impression', 'pcs', 'E', 'approved', '{"sous_traitant_cost":27,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":23}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Enveloppe F23 (229*324mm)', 'Impression', 'pcs', 'E', 'approved', '{"sous_traitant_cost":48,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":43}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Enveloppe F24 (260*328mm)', 'Impression', 'pcs', 'E', 'approved', '{"sous_traitant_cost":53,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":48}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Enveloppe F26 (280*365mm)', 'Impression', 'pcs', 'E', 'approved', '{"sous_traitant_cost":58,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":53}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle X 2,8*0,5', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":14000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle X 3,3*0,6', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":16500,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle X 4,4*0,7', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":20000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle Bidon 2,8*0,5', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":16500,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle Bidon 3,3*0,6', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":19500,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle Bidon 4,4*0,7', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":24000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag modèle Bidon 5,4*0,8', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":30000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flag Cartable 1*0,4', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":16000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A6 (10*15) recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":13,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A6 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":16,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G DL (10*21) recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":20,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G DL recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":25,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A5 (15*21) recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":31,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A5 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":38,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A4 (21*29.7) recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":63,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A4 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":78,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A3 (32*48) recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":128,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer numérique 150G A3 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":158,"source":"Liste sous-traitant 2026","min_qty":100,"condition":"min 100 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A6 recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":7,"source":"Liste sous-traitant 2026","min_qty":3000,"condition":"min 3000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A6 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":8,"source":"Liste sous-traitant 2026","min_qty":3000,"condition":"min 3000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G DL recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":10,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G DL recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":12,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A5 recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":13,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A5 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":15,"source":"Liste sous-traitant 2026","min_qty":2000,"condition":"min 2000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A4 recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":25,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A4 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":30,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A3 recto', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":35,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Flyer OFFSET 150G A3 recto/verso', 'Impression', 'pcs', 'F', 'approved', '{"sous_traitant_cost":40,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"min 1000 pcs"}') on conflict do nothing;

commit;

-- sync:1797149911622


-- ######################## جزء: 17_seed_catalog_G_P ########################

-- الجزء 17: كتالوج الوسيط — الفئات G-P (21 صنف)

begin;

insert into products (name, default_technique, unit, category, status, attributes_json) values ('Gourde simple', 'Impression', 'pcs', 'G', 'approved', '{"sous_traitant_cost":780,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Gourde smart', 'Impression', 'pcs', 'G', 'approved', '{"sous_traitant_cost":1500,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Macaron 4,5', 'Impression', 'pcs', 'M', 'approved', '{"sous_traitant_cost":70,"source":"Liste sous-traitant 2026","min_qty":30,"condition":"min 30 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Note Book UV / Sérigraphie', 'Impression', 'pcs', 'N', 'approved', '{"sous_traitant_cost":620,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('One way', 'Impression', 'pcs', 'O', 'approved', '{"sous_traitant_cost":1000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Pins 1,6', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":75,"source":"Liste sous-traitant 2026","min_qty":30,"condition":"min 30 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Pins 2,3', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":120,"source":"Liste sous-traitant 2026","min_qty":30,"condition":"min 30 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Pins 2,8', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":150,"source":"Liste sous-traitant 2026","min_qty":30,"condition":"min 30 pcs identiques"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Pochette carte chiffa légère', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":26,"source":"Liste sous-traitant 2026","min_qty":250,"condition":"depuis 250 pcs","price_tiers":[{"qty":500,"price":22},{"qty":1000,"price":20}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Pochette carte chiffa moyenne', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":30,"source":"Liste sous-traitant 2026","min_qty":250,"condition":"depuis 250 pcs","price_tiers":[{"qty":500,"price":24},{"qty":1000,"price":22}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte billet d''avion simple sans pelliculage', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":31,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"depuis 1000 pcs","price_tiers":[{"qty":2000,"price":29},{"qty":4000,"price":25},{"qty":8000,"price":23},{"qty":10000,"price":20}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte billet d''avion simple avec pelliculage', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":36,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"depuis 1000 pcs","price_tiers":[{"qty":2000,"price":33},{"qty":4000,"price":30},{"qty":8000,"price":27},{"qty":10000,"price":23}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte billet d''avion découpe sans pelliculage', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":34,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"depuis 1000 pcs","price_tiers":[{"qty":2000,"price":31},{"qty":4000,"price":28},{"qty":8000,"price":26},{"qty":10000,"price":22}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte billet d''avion découpe avec pelliculage', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":41,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"depuis 1000 pcs","price_tiers":[{"qty":2000,"price":37},{"qty":4000,"price":34},{"qty":8000,"price":31},{"qty":10000,"price":26}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte billet d''avion découpe Spéciale sans pelliculage', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":43,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"depuis 1000 pcs","price_tiers":[{"qty":2000,"price":38},{"qty":4000,"price":33},{"qty":8000,"price":31},{"qty":10000,"price":26}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte billet d''avion découpe Spéciale avec pelliculage', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":48,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"depuis 1000 pcs","price_tiers":[{"qty":2000,"price":44},{"qty":4000,"price":38},{"qty":8000,"price":35},{"qty":10000,"price":31}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte clé métal recto', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":260,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte clé métal recto/verso', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":310,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte clé plexi recto', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":160,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte clé plexi recto/verso', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":210,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Porte carte visite UV / Sérigraphie', 'Impression', 'pcs', 'P', 'approved', '{"sous_traitant_cost":500,"source":"Liste sous-traitant 2026"}') on conflict do nothing;

commit;

-- sync:1797149914914


-- ######################## جزء: 18_seed_catalog_R_Z ########################

-- الجزء 18: كتالوج الوسيط — الفئات R-Z (47 صنف)

begin;

insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 20/30', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":4000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 85/200', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":10000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 100/200', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":12000,"source":"Liste sous-traitant 2026","note":"conception 2000/3000 Da"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 120/200', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":15000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 150/200', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":18000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 200/200', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":25000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Roll UP 240/200', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":29000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac plastique 20/30', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":22,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":15},{"qty":1000,"price":13}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac plastique 30/40', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":28,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":21},{"qty":1000,"price":19}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac plastique 40/50', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":33,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":27},{"qty":1000,"price":24}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac plastique 50/60', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":37,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":33},{"qty":1000,"price":31}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac d''expédition 20/30', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":32,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":19},{"qty":1000,"price":17}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac d''expédition 30/40', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":37,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":25},{"qty":1000,"price":23}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac d''expédition 40/50', 'Impression', 'pcs', 'R', 'approved', '{"sous_traitant_cost":42,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":31}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac d''expédition 40/50 (1000 pcs)', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":28,"source":"Liste sous-traitant 2026","min_qty":1000,"condition":"à 1000 pcs","note":"Noir +20 Da"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac kraft Marron 20/25', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":57,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":53},{"qty":1000,"price":50}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac kraft Marron 24/28', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":65,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":61},{"qty":1000,"price":58}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac kraft Marron 28/33', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":77,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":73},{"qty":1000,"price":69}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac kraft Marron 45/33', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":82,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":78},{"qty":1000,"price":75}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac kraft Marron 45/43', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":87,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":82},{"qty":1000,"price":79}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide Blanc 14/18', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":67,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":64},{"qty":1000,"price":61}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide Blanc 17/24', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":72,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":69},{"qty":1000,"price":66}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide Blanc 25/37', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":112,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":109},{"qty":1000,"price":106}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide Blanc 32/45', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":175,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":172},{"qty":1000,"price":168}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide Blanc 35/50', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":182,"source":"Liste sous-traitant 2026","min_qty":200,"condition":"depuis 200 pcs","price_tiers":[{"qty":500,"price":178},{"qty":1000,"price":175}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide OFFSET 11/16 500P', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":90,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":80},{"qty":5000,"price":70}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide OFFSET 16/22 500P', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":110,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":100},{"qty":5000,"price":90}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide OFFSET 25/37 500P', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":125,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":115},{"qty":5000,"price":100}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Sac rigide OFFSET 35/50 500P', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":190,"source":"Liste sous-traitant 2026","min_qty":500,"condition":"depuis 500 pcs","price_tiers":[{"qty":1000,"price":180},{"qty":5000,"price":170}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Shop simple', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":450,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Shop noir', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":550,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Shop transparent', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":600,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Snap Up scratch 2,30*3', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":90000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Stylo simple sublimation', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":80,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Stylo simple UV', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":85,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Stylo Luxe UV', 'Impression', 'pcs', 'S', 'approved', '{"sous_traitant_cost":190,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Tapis de souris', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":360,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs","note":"+60 Da pour impression Argent ou Doré"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('T-shirt demi manche col rond', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":1600,"source":"Liste sous-traitant 2026","min_qty":5,"condition":"depuis 5 pcs","price_tiers":[{"qty":50,"price":1300}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('T-shirt manche longue col rond', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":2000,"source":"Liste sous-traitant 2026","min_qty":5,"condition":"depuis 5 pcs","price_tiers":[{"qty":50,"price":1800}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('T-shirt demi manche Polo', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":1800,"source":"Liste sous-traitant 2026","min_qty":5,"condition":"depuis 5 pcs","price_tiers":[{"qty":50,"price":1600}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('T-shirt manche longue Polo', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":2200,"source":"Liste sous-traitant 2026","min_qty":5,"condition":"depuis 5 pcs","price_tiers":[{"qty":50,"price":2000}]}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Tote bag Blanc recto', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":460,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Tote bag Blanc recto/verso', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":500,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Tote bag Couleur recto', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":650,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('Tote bag Couleur recto/verso', 'Impression', 'pcs', 'T', 'approved', '{"sous_traitant_cost":700,"source":"Liste sous-traitant 2026","min_qty":50,"condition":"min 50 pcs"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('X-Banner 20/30', 'Impression', 'pcs', 'X', 'approved', '{"sous_traitant_cost":4000,"source":"Liste sous-traitant 2026"}') on conflict do nothing;
insert into products (name, default_technique, unit, category, status, attributes_json) values ('X-Banner 80/180', 'Impression', 'pcs', 'X', 'approved', '{"sous_traitant_cost":6500,"source":"Liste sous-traitant 2026"}') on conflict do nothing;

commit;

-- sync:1797149917896


-- ######################## جزء: 19_seed_channels ########################

-- الجزء 19: القنوات الخمس بألوانها

begin;

-- القنوات بألوانها (كما في النموذج الحي)
insert into channels (name, color) values
  ('Impression',   '#3b82f6'),
  ('Sérigraphie',  '#f59e0b'),
  ('Objets pub',   '#10b981'),
  ('Grand format', '#8b5cf6'),
  ('Sous-traitance','#ef4444')
on conflict (name) do nothing;

commit;

-- sync:1797149920809


-- ######################## جزء: 20_seed_settings ########################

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



-- ######################## جزء: 21_seed_users_template ########################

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


-- ######################## جزء: 22_seed_stock ########################

-- الجزء 22: عناصر مخزون البداية

-- ============================================================
-- 06_stock_seed.sql — عناصر مخزون البداية (قابلة للتعديل والحذف)
-- ⚠️ الرصيد يبدأ صفراً دائماً: أدخل الكمية الأولى بحركة دخول من التطبيق
-- ============================================================
begin;

create unique index if not exists stock_items_name_uk on stock_items (name);

insert into stock_items (name, unit, min_qty, default_supplier, attributes) values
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


-- ######################## جزء: 23_open_mode ########################

-- ============================================================
-- 23_open_mode.sql — الوضع المفتوح المؤقت: بلا تسجيل دخول، الكل يرى الكل
-- يُلغى يوم تفعيل المصادقة: drop policy if exists open_mode_... على كل جدول
-- ============================================================

-- 1) ربط users.id بحسابات auth يُلغى مؤقتاً (سيتعاد في يوم الربط)
alter table users drop constraint if exists users_id_fkey;

-- 2) سياسات مفتوحة لكل الجداول: anon + authenticated يرون ويكتبون كل شيء
do $$
declare t text;
begin
  foreach t in array array[
    'users','channels','customers','products','product_variants','product_aliases',
    'bom_versions','bom_lines','stock_items','stock_moves','orders','order_lines',
    'external_jobs','tasks','assets','status_log','notifications','settings',
    'audit_log','push_subscriptions'
  ] loop
    execute format('drop policy if exists open_mode on %I;', t);
    execute format('create policy open_mode on %I for all to anon, authenticated using (true) with check (true);', t);
  end loop;
end $$;

-- 3) Storage: قراءة ورفع مفتوحان مؤقتاً
drop policy if exists open_mode_storage_read on storage.objects;
create policy open_mode_storage_read on storage.objects for select to anon, authenticated
  using (bucket_id = 'assets');
drop policy if exists open_mode_storage_write on storage.objects;
create policy open_mode_storage_write on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'assets');

-- ⚠️ ملاحظة: التدقيق ودفتر الحركات والإشعارات يعملون كما هم،
-- لكن user_id يبقى فارغاً من غير المسجلين — التطبيق يعوّضه بـ "المستخدم الفاعل".


-- ######################## جزء: 24_seed_users_open ########################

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


-- ######################## جزء: 25_envoyer_pour ########################

-- ============================================================
-- 25_envoyer_pour.sql — خيارات قائمة Envoyer pour (قابلة للتعديل من الإعدادات لاحقاً)
-- ============================================================
insert into settings (key, value) values
  ('envoyer_pour', '{"options": ["Offset", "Découpe", "Pelliculage", "Broderie", "Fabricant T-shirt", "Fabricant sacs", "Carton", "Autre"]}')
on conflict (key) do update set value = excluded.value;



-- ============================ نهاية السكربت — قاعدة البيانات جاهزة ============================