-- الجزء 01: جدول اشتراكات Web Push (ينفَّذ أولاً قبل السياسات)

-- ===== 0) جدول اشتراكات Web Push أولاً (قبل أي سياسة تشير إليه) =====
create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth_token text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index if not exists push_subs_user on push_subscriptions(user_id);

-- sync:1797149877941
