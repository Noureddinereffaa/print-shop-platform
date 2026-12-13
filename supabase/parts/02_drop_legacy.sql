-- الجزء 02: تنظيف السياسات القديمة (آمن للتكرار)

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

-- sync:1797149880871
