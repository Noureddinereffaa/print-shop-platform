-- الجزء 14: منع الرصيد السالب + ترقيم الطلبات + updated_at

-- 3) منع حركات المخزون بكمية سالبة (الرصيد لا ينزل تحت صفر إلا بحركة adjust موثقة)
create or replace function fn_check_stock_balance() returns trigger as $$
declare new_bal numeric;
begin
  if NEW.direction = 'out' then
    select coalesce(sum(case direction when 'in' then qty when 'out' then -qty else 0 end), 0)
      into new_bal from stock_moves where item_id = NEW.item_id;
    if new_bal - NEW.qty < 0 then
      raise exception 'رصيد غير كافٍ: المتاح % والمطلوب %', new_bal, NEW.qty;
    end if;
  end if;
  return NEW;
end $$ language plpgsql;

drop trigger if exists trg_check_stock_balance on stock_moves;
create trigger trg_check_stock_balance before insert on stock_moves
  for each row execute function fn_check_stock_balance();

-- 4) توليد رقم الطلب اليومي تلقائياً: CMD-20261203-01
create or replace function fn_next_order_no() returns trigger as $$
declare seq int; d text := to_char(current_date, 'YYYYMMDD');
begin
  if NEW.order_no is null or NEW.order_no = '' then
    select count(*) + 1 into seq from orders where date = current_date;
    NEW.order_no := 'CMD-' || d || '-' || lpad(seq::text, 2, '0');
  end if;
  return NEW;
end $$ language plpgsql;

drop trigger if exists trg_next_order_no on orders;
create trigger trg_next_order_no before insert on orders
  for each row execute function fn_next_order_no();

-- 5) تحديث updated_at تلقائياً في settings
create or replace function fn_touch_updated_at() returns trigger as $$
begin NEW.updated_at = now(); return NEW; end $$ language plpgsql;
drop trigger if exists trg_touch_settings on settings;
create trigger trg_touch_settings before update on settings
  for each row execute function fn_touch_updated_at();

-- sync:1797149905276
