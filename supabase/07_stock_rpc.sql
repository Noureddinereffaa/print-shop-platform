-- 07_stock_rpc.sql (v2) — عمليات مخزون ذرّية + توافق كامل مع ترقية parts/28
-- التطبيق: نفّذ هذا الملف كاملاً في SQL Editor (Studio) — آمن لإعادة التنفيذ
-- يشمل:
--   1) المناظر مطابق لمنطق 28 (security_invoker + ADJUST_MINUS + greatest)
--   2) trigger فحص الرصيد مع مفتاح تجاوز للمدير (app.allow_negative_stock)
--   3) دالة apply_stock_moves الذرّية (قفل advisory + تحقق مسبق + الكل أو لا شيء)

-- =========================================================
-- 1) المناظر — بنفس منطق 28_upgrade_3pages.sql
-- =========================================================
create or replace view stock_balances with (security_invoker = on) as
select item_id,
       sum(
         case direction
           when 'in' then qty
           when 'out' then -qty
           when 'adjust' then
             case
               when reason like 'RESERVE%' then 0
               when reason like 'ADJUST_MINUS%' then -qty
               else qty
             end
           else 0
         end
       ) as on_hand_qty
from stock_moves
group by item_id;

-- الإصلاح الأساسي: RESERVE_RELEASE يطرح من المحجوز (كان يُجمع خطأً)
create or replace view stock_reserved with (security_invoker = on) as
select item_id,
       greatest(0, sum(
         case
           when reason like 'RESERVE_RELEASE%' then -qty
           when reason like 'RESERVE%' then qty
           else 0
         end
       )) as reserved_qty
from stock_moves
where reason like 'RESERVE%'
group by item_id;

create or replace view stock_available with (security_invoker = on) as
select b.item_id,
       coalesce(b.on_hand_qty, 0)  as on_hand_qty,
       coalesce(r.reserved_qty, 0) as reserved_qty,
       coalesce(b.on_hand_qty, 0) - coalesce(r.reserved_qty, 0) as available_qty
from stock_balances b
left join stock_reserved r on r.item_id = b.item_id;

-- =========================================================
-- 2) trigger فحص الرصيد مع مفتاح تجاوز
-- الرفض يحدث فقط إذا نزل الرصيد تحت الصفر AND المفتاح غير مفعّل.
-- المفتاح يُفعّله محرك المخزون (apply_stock_moves) عند تجاوز المدير.
-- =========================================================
create or replace function fn_check_stock_balance() returns trigger as $$
declare new_bal numeric;
begin
  if NEW.direction = 'out' or (NEW.direction = 'adjust' and NEW.reason like 'ADJUST_MINUS%') then
    -- مفتاح التجاوز (يضبطه apply_stock_moves عند صلاحية المدير)
    if current_setting('app.allow_negative_stock', true) = 'on' then
      return NEW;
    end if;

    select coalesce(sum(
      case direction
        when 'in' then qty
        when 'out' then -qty
        when 'adjust' then
          case
            when reason like 'RESERVE%' then 0
            when reason like 'ADJUST_MINUS%' then -qty
            else qty
          end
        else 0
      end
    ), 0) into new_bal
    from stock_moves where item_id = NEW.item_id;

    if new_bal - NEW.qty < 0 then
      raise exception 'رصيد غير كافٍ: المتاح % والمطلوب %', new_bal, NEW.qty;
    end if;
  end if;
  return NEW;
end $$ language plpgsql;

drop trigger if exists trg_check_stock_balance on stock_moves;
create trigger trg_check_stock_balance
  before insert on stock_moves
  for each row execute function fn_check_stock_balance();

-- =========================================================
-- 3) الدالة الذرّية apply_stock_moves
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

  -- مفتاح التجاوز (محلي للمعاملة فقط) عند صلاحية المدير
  if p_allow_negative then
    perform set_config('app.allow_negative_stock', 'on', true);
  end if;

  -- قفل ذرّي يمنع تضارب الطلبات المتزامنة
  perform pg_advisory_xact_lock(867530901);

  -- 1) التحقق من الرصيد لكل حركة out قبل أي إدراج
  for m in select * from jsonb_array_elements(p_moves)
  loop
    if coalesce(m->>'direction', 'out') = 'out' then
      v_item := (m->>'item_id')::uuid;
      v_qty  := (m->>'qty')::numeric;
      select coalesce(sum(
        case direction
          when 'in' then qty
          when 'out' then -qty
          when 'adjust' then
            case
              when reason like 'RESERVE%' then 0
              when reason like 'ADJUST_MINUS%' then -qty
              else qty
            end
          else 0
        end
      ), 0)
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

grant execute on function public.apply_stock_moves(jsonb, uuid, boolean) to anon, authenticated;
