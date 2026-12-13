-- الجزء 10: Trigger التدقيق الشامل

-- ===== 5) Triggers التدقيق (كل إدراج وتعديل يُسجَّل حقل بحقل) =====
create or replace function fn_audit_row() returns trigger as $$
declare
  rec_old jsonb; rec_new jsonb; k text; v_old text; v_new text;
begin
  if TG_OP = 'UPDATE' then
    rec_old := to_jsonb(OLD); rec_new := to_jsonb(NEW);
    for k in select jsonb_object_keys(rec_new) loop
      v_old := rec_old ->> k; v_new := rec_new ->> k;
      if coalesce(v_old, '~') is distinct from coalesce(v_new, '~') and k not in ('updated_at') then
        insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
        values (TG_TABLE_NAME, coalesce(rec_new->>'id', rec_old->>'id')::uuid, k, v_old, v_new, auth.uid());
      end if;
    end loop;
    return NEW;
  elsif TG_OP = 'INSERT' then
    rec_new := to_jsonb(NEW);
    insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
    values (TG_TABLE_NAME, (rec_new->>'id')::uuid, '__insert', null, rec_new::text, auth.uid());
    return NEW;
  end if;
  return null;
end $$ language plpgsql security definer set search_path = public;

do $$
declare t text;
begin
  foreach t in array array[
    'orders','order_lines','tasks','stock_items','external_jobs',
    'customers','products','bom_lines','bom_versions','settings','users'
  ] loop
    execute format('drop trigger if exists trg_audit_%s on %I;', t, t);
    execute format('create trigger trg_audit_%s after insert or update on %I for each row execute function fn_audit_row();', t, t);
  end loop;
end $$;

-- sync:1797149890218
