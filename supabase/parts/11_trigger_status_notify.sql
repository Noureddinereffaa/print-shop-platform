-- الجزء 11: سجل الحالة + إشعار Finie التلقائي

-- ===== 6) سجل الحالة التلقائي: كل تغيير Etat في order_lines =====
create or replace function fn_status_log() returns trigger as $$
begin
  if OLD.etat is distinct from NEW.etat then
    insert into status_log(order_line_id, old_etat, new_etat, user_id)
    values (NEW.id, OLD.etat, NEW.etat, auth.uid());
  end if;
  return NEW;
end $$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_status_log on order_lines;
create trigger trg_status_log after update of etat on order_lines
  for each row when (OLD.etat is distinct from NEW.etat)
  execute function fn_status_log();

-- ===== 7) إشعار Finie التلقائي: للـ Commercial وللمصور =====
create or replace function fn_notify_finished() returns trigger as $$
declare
  o orders; c_name text; a_text text; q numeric;
begin
  if NEW.etat = 'finie' and OLD.etat is distinct from 'finie' then
    select * into o from orders where id = NEW.order_id;
    select article_text, quantite into a_text, q from order_lines where id = NEW.id;
    select name into c_name from customers where id = o.customer_id;

    insert into notifications(user_id, type, title, body, link)
    values (o.commercial_id, 'order_ready',
      'الطلب جاهز للتسليم',
      c_name || ' — ' || a_text || ' × ' || q, '/line/' || NEW.id::text);

    if NEW.photographer_id is not null then
      insert into notifications(user_id, type, title, body, link)
      values (NEW.photographer_id, 'photo_needed',
        'طلب منتهٍ بانتظار التصوير',
        c_name || ' — ' || a_text || ' × ' || q, '/line/' || NEW.id::text || '/media');
    end if;
  end if;
  return NEW;
end $$ language plpgsql security definer set search_path = public;

drop trigger if exists trg_notify_finished on order_lines;
create trigger trg_notify_finished after update of etat on order_lines
  for each row when (NEW.etat = 'finie')
  execute function fn_notify_finished();

-- sync:1797149893117
