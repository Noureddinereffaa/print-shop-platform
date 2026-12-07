-- الجزء 09: سياسات assets وسجلات المخزون والإشعارات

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
