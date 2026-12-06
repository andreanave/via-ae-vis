-- Sostituzioni fuori piano segnalate al coach (revisione ChatGPT del 6/12): scegliere un'alternativa già nel
-- piano (yogurt greco o proteine del siero, un frutto) non avvisa nessuno; un alimento fuori piano sì,
-- una volta per alimento e pasto, al professionista dell'alimentazione.
create or replace function public.on_meal_swap() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text; names text;
begin
  if new.kind <> 'meal' then return new; end if;
  select string_agg(distinct v->'custom'->>'name', ', ') into names
  from jsonb_each(coalesce(new.choices, '{}'::jsonb)) as e(k, v)
  where jsonb_typeof(v) = 'object' and v ? 'custom'
    and (tg_op = 'INSERT' or not exists (
      select 1 from jsonb_each(coalesce(old.choices, '{}'::jsonb)) as o(k2, v2)
      where o.k2 = e.k and v2->'custom'->>'foodId' is not distinct from v->'custom'->>'foodId'));
  if names is null then return new; end if;
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
  for p in select professional_id from care_links
    where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
    perform public.notify(p.professional_id, 'meal_note',
      who || ' ha cambiato ' || lower(coalesce(nullif(new.item_name, ''), 'un pasto')) || ' fuori piano',
      'Al posto del piano: ' || names, '/atleti/' || new.athlete_id);
  end loop;
  return new;
end;
$$;
create trigger meal_swap_notify after insert or update of choices on public.meal_logs
  for each row execute function public.on_meal_swap();
revoke execute on function public.on_meal_swap() from public, anon, authenticated;
