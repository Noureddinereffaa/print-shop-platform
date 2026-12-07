-- الجزء 08: سياسات order_lines وexternal_jobs وtasks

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
