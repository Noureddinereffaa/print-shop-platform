-- 08_workshop_separators.sql — جدول الفواصل في ورشة السيريغرافي
-- ملاحظة: هذا الجدول كان معرّفاً فقط في supabase/parts/28_upgrade_3pages.sql
-- ولم يكن في 01_schema.sql ولا ALL_IN_ONE.sql — هذا الملف يجعله مستقلاً وآمناً لإعادة التنفيذ.
-- يُنفَّذ في SQL Editor — آمن لإعادة التنفيذ.

create table if not exists workshop_separators (
  id uuid primary key default gen_random_uuid(),
  origin text not null default 'serigraphie' check (origin in ('impression','serigraphie')),
  month text,
  label text not null,
  sort_order int not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists workshop_separators_origin_idx
  on workshop_separators (origin, sort_order);

alter table workshop_separators enable row level security;

drop policy if exists open_mode on workshop_separators;
create policy open_mode on workshop_separators for all to anon, authenticated
  using (true) with check (true);

-- اشتراكات Realtime (كود الواجهة مشترك عبر Realtime في هذا الجدول)
do $$
begin
  begin
    alter publication supabase_realtime add table workshop_separators;
  exception when duplicate_object then null;
  end;
end $$;
