-- «Variazioni di oggi» (Nave 24/12): quantità ridotte e alimenti tolti non sono alimenti fuori piano, quindi l'avviso
-- dice cosa è successo davvero. Se l'atleta ha variato la giornata intera (riga «giornata» con il riassunto, scritta
-- subito prima dei pasti) l'avviso è uno solo, quello della nota del giorno, non uno per pasto.
create or replace function public.on_meal_swap() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text; outside text; less text;
begin
  if new.kind <> 'meal' then return new; end if;
  with fresh as (
    select v->'custom' as c from jsonb_each(coalesce(new.choices, '{}'::jsonb)) as e(k, v)
    where jsonb_typeof(v) = 'object' and v ? 'custom'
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
      left(concat_ws('. ', 'Al posto del piano: ' || outside, 'Quantità: ' || less), 300), '/atleti/' || new.athlete_id);
  end loop;
  return new;
end;
$$;
revoke execute on function public.on_meal_swap() from public, anon, authenticated;
