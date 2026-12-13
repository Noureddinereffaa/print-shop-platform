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
