-- ============================================================
-- 32_print_tracking.sql — نظام تتبع الطباعة المستقل وسجل الطباعة (Print Tracking & History)
-- مستقل تماماً عن Etat التشغيلية ولا يغيّر أي بيانات حالية
-- آمن لإعادة التنفيذ (Idempotent)
-- ============================================================
begin;

-- 1) أعمدة تتبع الطباعة على جدول الطلبات orders
alter table orders
  add column if not exists print_status text not null default 'non_imprime'
  check (print_status in ('non_imprime', 'imprime', 'reimprime'));

alter table orders
  add column if not exists print_count integer not null default 0
  check (print_count >= 0);

alter table orders
  add column if not exists last_printed_at timestamptz default null;

alter table orders
  add column if not exists last_printed_by uuid references users(id) on delete set null;

alter table orders
  add column if not exists last_printed_by_account_id uuid references app_accounts(id) on delete set null;

create index if not exists orders_print_status_idx on orders (print_status);

-- 2) جدول سجل عمليات الطباعة المستقل (Print History)
create table if not exists order_print_logs (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references orders(id) on delete cascade,
  printed_at timestamptz not null default now(),
  user_id uuid references users(id) on delete set null,
  account_id uuid references app_accounts(id) on delete set null,
  account_label text,
  print_type text not null check (print_type in ('first_print', 'reprint')),
  reason text,
  result text not null check (result in ('success', 'failed')),
  error_message text,
  idempotency_key text unique
);

create index if not exists order_print_logs_order_idx on order_print_logs (order_id, printed_at desc);

alter table order_print_logs enable row level security;
do $$
begin
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'order_print_logs' and policyname = 'open_mode'
  ) then
    create policy "open_mode" on order_print_logs for all to anon, authenticated using (true) with check (true);
  end if;
  if not exists (
    select 1 from pg_policies where schemaname = 'public' and tablename = 'order_print_logs' and policyname = 'Public Read'
  ) then
    create policy "Public Read" on order_print_logs for select to anon using (true);
  end if;
end $$;

grant all on order_print_logs to anon, authenticated, service_role;

do $$
begin
  alter publication supabase_realtime add table order_print_logs;
exception when duplicate_object then null;
end $$;

-- 3) دالة ذرّية لتسجيل عملية الطباعة ومنع التكرار المتزامن (Concurrency & Idempotency Safe)
create or replace function public.record_order_print(
  p_order_id uuid,
  p_user_id uuid default null,
  p_account_id uuid default null,
  p_account_label text default null,
  p_reason text default null,
  p_result text default 'success',
  p_error_message text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order orders%rowtype;
  v_existing order_print_logs%rowtype;
  v_print_type text;
  v_new_count integer;
  v_new_status text;
  v_now timestamptz := now();
  v_log order_print_logs%rowtype;
begin
  if p_result not in ('success', 'failed') then
    return jsonb_build_object('ok', false, 'error', 'Invalid print result');
  end if;

  -- منع التكرار عند النقر المتكرر أو الطلبات المتزامنة بنفس idempotency_key
  if p_idempotency_key is not null and length(trim(p_idempotency_key)) > 0 then
    select * into v_existing from order_print_logs where idempotency_key = p_idempotency_key limit 1;
    if found then
      select * into v_order from orders where id = v_existing.order_id;
      return jsonb_build_object(
        'ok', true,
        'deduplicated', true,
        'print_status', v_order.print_status,
        'print_count', v_order.print_count,
        'last_printed_at', v_order.last_printed_at,
        'log', row_to_json(v_existing)
      );
    end if;
  end if;

  -- قفل صف الطلب لمنع تضارب طلبين متزامنين
  select * into v_order from orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'الطلب غير موجود');
  end if;

  v_print_type := case when coalesce(v_order.print_count, 0) = 0 then 'first_print' else 'reprint' end;

  if p_result = 'failed' then
    insert into order_print_logs (
      order_id, printed_at, user_id, account_id, account_label,
      print_type, reason, result, error_message, idempotency_key
    ) values (
      p_order_id, v_now, p_user_id, p_account_id, p_account_label,
      v_print_type, nullif(trim(coalesce(p_reason, '')), ''), 'failed', p_error_message,
      nullif(trim(coalesce(p_idempotency_key, '')), '')
    ) returning * into v_log;

    -- عند الفشل لا نغيّر حالة الطباعة ولا العداد
    return jsonb_build_object(
      'ok', true,
      'deduplicated', false,
      'print_status', v_order.print_status,
      'print_count', v_order.print_count,
      'last_printed_at', v_order.last_printed_at,
      'log', row_to_json(v_log)
    );
  end if;

  -- طباعة ناجحة: تحديث الحالة والعداد وآخر تاريخ
  v_new_count := coalesce(v_order.print_count, 0) + 1;
  v_new_status := case when v_new_count = 1 then 'imprime' else 'reimprime' end;

  update orders
  set print_status = v_new_status,
      print_count = v_new_count,
      last_printed_at = v_now,
      last_printed_by = p_user_id,
      last_printed_by_account_id = p_account_id
  where id = p_order_id;

  insert into order_print_logs (
    order_id, printed_at, user_id, account_id, account_label,
    print_type, reason, result, error_message, idempotency_key
  ) values (
    p_order_id, v_now, p_user_id, p_account_id, p_account_label,
    v_print_type, nullif(trim(coalesce(p_reason, '')), ''), 'success', null,
    nullif(trim(coalesce(p_idempotency_key, '')), '')
  ) returning * into v_log;

  return jsonb_build_object(
    'ok', true,
    'deduplicated', false,
    'print_status', v_new_status,
    'print_count', v_new_count,
    'last_printed_at', v_now,
    'log', row_to_json(v_log)
  );
end;
$$;

grant execute on function public.record_order_print(uuid, uuid, uuid, text, text, text, text, text) to service_role, authenticated, anon;

commit;
