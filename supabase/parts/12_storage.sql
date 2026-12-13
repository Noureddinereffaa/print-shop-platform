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
