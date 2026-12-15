-- ######################## جزء: 10_trigger_audit (نسخة متسامحة) ########################

-- معرف التدقيق الآمن: يقبل الصفوف بلا id أو بمعرف نصي غير uuid (settings مثلاً)
create or replace function fn_audit_record_id(js jsonb) returns uuid as $$
  select case
    when js is null then null
    when coalesce(nullif(js->>'id',''), '') ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then (js->>'id')::uuid
    else null
  end;
$$ language sql stable;

create or replace function fn_audit_row() returns trigger as $$
declare rec_old jsonb; rec_new jsonb; k text; v_old text; v_new text;
begin
  if TG_OP = 'UPDATE' then
    rec_old := to_jsonb(OLD); rec_new := to_jsonb(NEW);
    for k in select jsonb_object_keys(rec_new) loop
      v_old := rec_old ->> k; v_new := rec_new ->> k;
      if coalesce(v_old, '~') is distinct from coalesce(v_new, '~') and k not in ('updated_at') then
        insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
        values (TG_TABLE_NAME, fn_audit_record_id(coalesce(rec_new, rec_old)), k, v_old, v_new, auth.uid());
      end if;
    end loop;
    return NEW;
  elsif TG_OP = 'INSERT' then
    rec_new := to_jsonb(NEW);
    insert into audit_log(table_name, record_id, field, old_value, new_value, user_id)
    values (TG_TABLE_NAME, fn_audit_record_id(rec_new), '__insert', null, rec_new::text, auth.uid());
    return NEW;
  end if;
  return null;
end $$ language plpgsql security definer set search_path = public;
