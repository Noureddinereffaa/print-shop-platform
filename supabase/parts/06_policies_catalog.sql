-- الجزء 06: سياسات الكتالوج (channels, products, bom...)

-- channels / products / variants / aliases / bom: قراءة للجميع، كتابة للمدير فقط
do $$
declare t text;
begin
  foreach t in array array['channels','products','product_variants','product_aliases','bom_versions','bom_lines']
  loop
    execute format('drop policy if exists %I on %I;', t || '_select', t);
    execute format('create policy %I on %I for select using (is_active_user());', t || '_select', t);
    execute format('drop policy if exists %I on %I;', t || '_insert', t);
    execute format('create policy %I on %I for insert with check (is_manager());', t || '_insert', t);
    execute format('drop policy if exists %I on %I;', t || '_update', t);
    execute format('create policy %I on %I for update using (is_manager());', t || '_update', t);
    execute format('drop policy if exists %I on %I;', t || '_delete', t);
    execute format('create policy %I on %I for delete using (is_manager());', t || '_delete', t);
  end loop;
end $$;
