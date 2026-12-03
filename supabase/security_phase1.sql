-- ============================================================
-- 02_security.sql — المرحلة 1 — طبقة الأمان الكاملة
-- يُنفَّذ بعد 01_schema.sql. آمن لإعادة التنفيذ (Idempotent).
-- يشمل: RLS لكل الجداول + مصفوفة صلاحيات كاملة + Triggers التدقيق
--       + جدول اشتراكات Push + سياسات Storage + إشعار Finie التلقائي
-- النظام داخلي لمطبعة واحدة: لا org_id، الأدوار في users.role
-- ============================================================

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

-- ===== 4) مصفوفة الصلاحيات =====

-- users: النشطون يرون زملاءهم، تعديل المدير، وتعديل ذاتي بلا تغيير الدور
create policy users_select_all on users for select
  using (is_active_user());
create policy users_manager_update on users for update
  using (is_manager());
create policy users_self_update on users for update
  using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from users u2 where u2.id = auth.uid()));

-- channels / products / variants / aliases / bom: قراءة للجميع، كتابة للمدير فقط
do $$
declare t text;
begin
  foreach t in array array['channels','products','product_variants','product_aliases','bom_versions','bom_lines']
  loop
    execute format('create policy %I on %I for select using (is_active_user());', t || '_select', t);
    execute format('create policy %I on %I for insert with check (is_manager());', t || '_insert', t);
    execute format('create policy %I on %I for update using (is_manager());', t || '_update', t);
    execute format('create policy %I on %I for delete using (is_manager());', t || '_delete', t);
  end loop;
end $$;

-- settings: قراءة للجميع، كتابة للمدير فقط
create policy settings_select on settings for select using (is_active_user());
create policy settings_write on settings for all using (is_manager()) with check (is_manager());

-- customers: قراءة للجميع، إنشاء للمدير والـ Commercial، تعديل للاثنين، حذف للمدير
create policy customers_select on customers for select using (is_active_user());
create policy customers_insert on customers for insert
  with check (current_role_of() in ('manager','commercial'));
create policy customers_update on customers for update
  using (is_manager() or current_role_of() = 'commercial');
create policy customers_delete on customers for delete using (is_manager());

-- orders: الكل يقرأ، Commercial ينشئ ويعدل طلباته، المدير كل شيء
create policy orders_select on orders for select using (is_active_user());
create policy orders_insert on orders for insert
  with check (current_role_of() in ('manager','commercial') and commercial_id = auth.uid());
create policy orders_update on orders for update
  using (is_manager() or (current_role_of() = 'commercial' and commercial_id = auth.uid()));
create policy orders_delete_none on orders for delete using (is_manager()); -- أرشفة بدل الحذف

-- order_lines: الكل يقرأ؛ الكتابة حسب الدور
create policy order_lines_select on order_lines for select using (is_active_user());
create policy order_lines_insert on order_lines for insert
  with check (
    current_role_of() in ('manager','commercial')
    or exists (
      select 1 from order_lines ol join orders o on o.id = ol.order_id
      where ol.id = coalesce(order_lines.parent_line_id, order_lines.id)
        and (is_manager() or (o.commercial_id = auth.uid() and o.etat not in ('finie','annule')))
    )
  );
create policy order_lines_update on order_lines for update
  using (
    is_manager()
    or (current_role_of() = 'commercial' and exists (
      select 1 from orders o where o.id = order_lines.order_id and o.commercial_id = auth.uid()))
    or (current_role_of() in ('infographe','serigraphe') and exists (
      select 1 from tasks t where t.order_line_id = order_lines.id and t.assignee_id = auth.uid()))
  );

-- external_jobs: تبعية لأسطر الطلبات
create policy external_jobs_select on external_jobs for select using (is_active_user());
create policy external_jobs_write on external_jobs for all
  using (is_manager() or current_role_of() = 'commercial')
  with check (is_manager() or current_role_of() = 'commercial');

-- tasks: العامل يرى مهامه ويحدثها، المدير كل شيء
create policy tasks_select on tasks for select using (
  is_manager() or assignee_id = auth.uid()
  or (current_role_of() = 'commercial' and exists (
    select 1 from order_lines ol join orders o on o.id = ol.order_id
    where ol.id = tasks.order_line_id and o.commercial_id = auth.uid()))
);
create policy tasks_manager_write on tasks for all using (is_manager()) with check (is_manager());
create policy tasks_assignee_update on tasks for update
  using (assignee_id = auth.uid())
  with check (assignee_id = auth.uid());

-- assets: قراءة للجميع، رفع باسمه، حذف للمدير فقط
create policy assets_select on assets for select using (is_active_user());
create policy assets_insert on assets for insert
  with check (uploaded_by = auth.uid() or is_manager());
create policy assets_delete on assets for delete using (is_manager());

-- status_log / audit_log: قراءة للمدير، الإدراج آلي من Triggers (security definer)
create policy status_log_manager_read on status_log for select using (is_manager());
create policy audit_log_manager_read on audit_log for select using (is_manager());

-- stock_items: كل النشطين يقرؤون، كتابة للمدير وأمين المخزن
create policy stock_items_select on stock_items for select using (is_active_user());
create policy stock_items_write on stock_items for all
  using (current_role_of() in ('manager','storekeeper'))
  with check (current_role_of() in ('manager','storekeeper'));

-- stock_moves: قراءة للجميع، إدراج للمخزن/المدير/المنفذ، لا تعديل ولا حذف (دفتر)
create policy stock_moves_select on stock_moves for select using (is_active_user());
create policy stock_moves_insert on stock_moves for insert
  with check (
    current_role_of() in ('manager','storekeeper')
    or (current_role_of() in ('infographe','serigraphe') and user_id = auth.uid())
  );

-- notifications: ملكية شخصية؛ الإدراج من Triggers (security definer يتجاوز RLS)
create policy notifications_select_own on notifications for select using (user_id = auth.uid());
create policy notifications_update_read on notifications for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- push_subscriptions: كل مستخدم يدير اشتراكاته
create policy push_subscriptions_own on push_subscriptions for all
  using (user_id = auth.uid()) with check (user_id = auth.uid());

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
