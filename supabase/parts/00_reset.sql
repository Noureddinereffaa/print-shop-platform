-- ============================================================
-- 00_reset.sql — تصفير كامل لقاعدة البيانات والعودة إلى الصفر
-- ⚠️ لا رجعة: يُلغي كل الجداول والبيانات والسياسات والدوال
-- لا يمس حسابات Authentication (تُدار من واجهة Supabase)
-- لا يمس Storage: احذف bucket assets يدوياً من واجهة Storage عند الحاجة
-- ============================================================

-- 1) حذف مخطط public بالكامل وإعادة إنشائه فارغاً
drop schema public cascade;
create schema public;

-- 2) إعادة صلاحيات Supabase الافتراضية على المخطط الجديد
grant usage on schema public to anon, authenticated, service_role;
grant all on schema public to postgres, service_role;

alter default privileges in schema public
  grant all on tables to postgres, anon, authenticated, service_role;
alter default privileges in schema public
  grant all on functions to postgres, anon, authenticated, service_role;
alter default privileges in schema public
  grant all on sequences to postgres, anon, authenticated, service_role;

-- 3) سياسات Storage القديمة تُحذف (المسموح فقط — حذف bucket من الواجهة)
drop policy if exists assets_bucket_read   on storage.objects;
drop policy if exists assets_bucket_insert on storage.objects;
drop policy if exists assets_bucket_update on storage.objects;
drop policy if exists assets_bucket_delete on storage.objects;

-- 4) تحقق نهائي: يجب أن يعيد قائمة فارغة
select tablename from pg_tables where schemaname = 'public';
