-- 07_stock_rpc.sql — عمليات مخزون ذرّية (RPC)
-- التاريخ: المرحلة 2 — منع تضارب الحركات المتزامنة
-- التطبيق: نفّذ هذا الملف كاملاً في SQL Editor (Studio) أو psql

-- =========================================================
-- 1) إصلاح منظر المحجوز stock_reserved
-- الخطأ: كان reason like 'RESERVE%' يجمع أيضاً سطور RESERVE_RELEASE
-- فكان "الإفراج عن الحجز" يزيد المحجوز بدل إنقاصه
-- =========================================================
create or replace view stock_reserved as
select item_id,
       sum(case
             when reason like 'RESERVE:%' then qty
             when reason like 'RESERVE_RELEASE%' then -qty
             else 0
           end) as reserved_qty
from stock_moves
where reason like 'RESERVE%'
group by item_id;

-- =========================================================
-- 2) منظر المتاح (عرض فقط — لا يغير أي منطق قائم)
-- =========================================================
create or replace view stock_available as
select b.item_id,
       coalesce(b.on_hand_qty, 0)  as on_hand_qty,
       coalesce(r.reserved_qty, 0) as reserved_qty,
       coalesce(b.on_hand_qty, 0) - coalesce(r.reserved_qty, 0) as available_qty
from stock_balances b
left join stock_reserved r on r.item_id = b.item_id;

-- =========================================================
-- 3) الدالة الذرّية apply_stock_moves
-- تُدرج دفعة حركات في معاملة واحدة مع:
--  - قفل advisory يمنع تضارب طلبين متزامنين على نفس المخزون
--  - تحقق من الرصيد (on_hand) لكل حركة out قبل أي إدراج
--  - إما نجاح الكل أو فشل الكل (لا خصومات جزئية)
-- ملاحظة: التحقق يكون مقابل on_hand (الدفتُر) وليس المتاح، لأن
-- الحجز لا ينقص الرصيد فعلياً والخصم يأتي عادة بعد الإفراج عن الحجز.
-- =========================================================
create or replace function public.apply_stock_moves(
  p_moves jsonb,
  p_user_id uuid default null,
  p_allow_negative boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  m jsonb;
  v_onhand numeric;
  v_item uuid;
  v_qty numeric;
  shortages jsonb := '[]'::jsonb;
begin
  if p_moves is null or jsonb_typeof(p_moves) <> 'array' or jsonb_array_length(p_moves) = 0 then
    return jsonb_build_object('ok', true, 'inserted', 0);
  end if;

  -- قفل ذرّي واحد على مستوى المخزون كله (كافٍ لمطبعة بمقياس محلي)
  perform pg_advisory_xact_lock(867530901);

  -- 1) التحقق من الرصيد لكل حركة out قبل أي إدراج
  for m in select * from jsonb_array_elements(p_moves)
  loop
    if coalesce(m->>'direction', 'out') = 'out' then
      v_item := (m->>'item_id')::uuid;
      v_qty  := (m->>'qty')::numeric;
      select coalesce(sum(case direction when 'in' then qty when 'out' then -qty else 0 end), 0)
        into v_onhand
        from stock_moves
       where item_id = v_item;
      if v_onhand < v_qty and not p_allow_negative then
        shortages := shortages || jsonb_build_object(
          'item_id', v_item,
          'on_hand', v_onhand,
          'need', v_qty
        );
      end if;
    end if;
  end loop;

  if jsonb_array_length(shortages) > 0 then
    return jsonb_build_object('ok', false, 'shortages', shortages);
  end if;

  -- 2) إدراج كل الحركات معاً (معاملة واحدة: كلها أو لا شيء)
  for m in select * from jsonb_array_elements(p_moves)
  loop
    insert into stock_moves (item_id, direction, qty, reason, order_line_id, user_id)
    values (
      (m->>'item_id')::uuid,
      (m->>'direction')::move_dir,
      (m->>'qty')::numeric,
      coalesce(m->>'reason', ''),
      nullif(m->>'order_line_id', '')::uuid,
      p_user_id
    );
  end loop;

  return jsonb_build_object('ok', true, 'inserted', jsonb_array_length(p_moves));
end;
$$;

-- المتصفح يستخدم anon key: اسمح بتنفيذ الدالة
grant execute on function public.apply_stock_moves(jsonb, uuid, boolean) to anon, authenticated;
