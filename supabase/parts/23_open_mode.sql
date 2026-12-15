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
