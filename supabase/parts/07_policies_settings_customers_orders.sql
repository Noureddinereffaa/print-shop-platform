-- الجزء 07: سياسات settings وcustomers وorders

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
