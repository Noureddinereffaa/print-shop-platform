-- الجزء 03: الدوال المساعدة للأدوار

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
