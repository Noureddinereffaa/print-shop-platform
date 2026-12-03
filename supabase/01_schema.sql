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
