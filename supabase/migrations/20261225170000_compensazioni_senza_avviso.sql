-- Compensare un cambio (Nave 25/12: un po' d'olio o di pasta in più) non è un altro cambio: l'avviso al coach parte per
-- l'alimento sostituito, non anche per il ritocco che riporta il pasto in pari. Nel dettaglio del giorno si legge tutto.
-- Come prima, cambia solo la condizione su 'ricalibra' e 'aggiunta'.
create or replace function public.on_meal_swap() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text; outside text; less text;
begin
  if new.kind <> 'meal' then return new; end if;
  with fresh as (
    select v->'custom' as c from jsonb_each(coalesce(new.choices, '{}'::jsonb)) as e(k, v)
    where jsonb_typeof(v) = 'object' and v ? 'custom'
      and coalesce(v->'custom'->>'by', '') not in ('ricalibra', 'aggiunta')
      and (tg_op = 'INSERT' or not exists (
        select 1 from jsonb_each(coalesce(old.choices, '{}'::jsonb)) as o(k2, v2)
        where o.k2 = e.k and v2->'custom'->>'foodId' is not distinct from v->'custom'->>'foodId'
          and coalesce(v2->'custom'->>'skipped', 'false') = coalesce(v->'custom'->>'skipped', 'false')))
  )
  select string_agg(distinct c->>'name', ', ') filter (where coalesce(c->>'skipped', 'false') <> 'true' and coalesce(c->>'by', '') <> 'quantita'),
    string_agg(distinct case when c->>'skipped' = 'true' then 'non mangiato ' || lower(coalesce(c->>'name', 'un alimento'))
      else lower(coalesce(c->>'name', 'un alimento')) || ' ' || coalesce(c->>'grams', '?') || ' g invece di ' || coalesce(c->'replaces'->>'grams', '?') || ' g' end, ', ')
      filter (where c->>'skipped' = 'true' or c->>'by' = 'quantita')
  into outside, less from fresh;
  if outside is null and less is null then return new; end if;
  if exists (select 1 from meal_logs g where g.athlete_id = new.athlete_id and g.day = new.day and g.kind = 'meal' and g.item_key = 'giornata'
    and g.updated_at between new.updated_at - interval '2 minutes' and new.updated_at) then return new; end if;
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
  for p in select professional_id from care_links
    where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
    perform public.notify(p.professional_id, 'meal_note',
      who || ' ha cambiato ' || lower(coalesce(nullif(new.item_name, ''), 'un pasto')) || case when outside is not null then ' fuori piano' else '' end,
      left(concat_ws('. ', 'Al posto del piano: ' || outside, 'Quantità: ' || less), 300), public.meal_day_link(new.athlete_id, new.day));
  end loop;
  return new;
end;
$$;
revoke execute on function public.on_meal_swap() from public, anon, authenticated;
