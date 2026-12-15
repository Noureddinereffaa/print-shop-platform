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
