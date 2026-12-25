-- Avvisi dei pasti più corti per il coach (Nave 24/12: «troppe righe»). La giornata variata ha un avviso solo: se cambia
-- soltanto il riassunto scritto dall'app si aggiorna quello che c'è, uno nuovo arriva solo se l'atleta scrive altro.
-- Tutti gli avvisi dei pasti aprono la finestra di quel giorno nella scheda dell'atleta.
create or replace function public.meal_day_link(athlete uuid, d date) returns text
language sql immutable set search_path = public as $$
  select '/atleti/' || athlete || '?sezione=nutrizione&giorno=' || to_char(d, 'YYYY-MM-DD');
$$;
revoke execute on function public.meal_day_link(uuid, date) from public, anon, authenticated;

-- La parte scritta dall'atleta, senza la riga del riassunto.
create or replace function public.meal_own_note(note text) returns text
language sql immutable set search_path = public as $$
  select coalesce(string_agg(l, E'\n'), '') from regexp_split_to_table(coalesce(note, ''), E'\n') as l where l not like 'Rispetto al piano:%';
$$;
revoke execute on function public.meal_own_note(text) from public, anon, authenticated;

create or replace function public.on_meal_note() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text; heading text; target text;
begin
  if new.kind = 'meal' and new.note <> '' and (tg_op = 'INSERT' or old.note is distinct from new.note) then
    -- Nota arrivata con una nuova registrazione fuori piano: l'avviso lo manda on_meal_off_plan.
    if new.status = 'done' and new.choices->'@composto'->'offPlan' is not null
      and (tg_op = 'INSERT' or (old.choices->'@composto'->'offPlan'->>'at') is distinct from (new.choices->'@composto'->'offPlan'->>'at')) then
      return new;
    end if;
    select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
    target := public.meal_day_link(new.athlete_id, new.day);
    heading := case when new.item_key = 'giornata' then who || ' ha variato i pasti del ' || to_char(new.day, 'DD/MM')
      else who || ' ha scritto una nota su ' || lower(coalesce(nullif(new.item_name, ''), 'un pasto')) end;
    for p in select professional_id from care_links
      where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
      if new.item_key = 'giornata' and tg_op = 'UPDATE' then
        if public.meal_own_note(old.note) = public.meal_own_note(new.note) then
          update notifications set body = left(new.note, 200) where recipient_id = p.professional_id and kind = 'meal_note' and link = target and title = heading;
          if found then continue; end if;
        else
          delete from notifications where recipient_id = p.professional_id and kind = 'meal_note' and link = target and title = heading and read_at is null;
        end if;
      end if;
      perform public.notify(p.professional_id, 'meal_note', heading, new.note, target);
    end loop;
  end if;
  return new;
end;
$$;
revoke execute on function public.on_meal_note() from public, anon, authenticated;

-- Come prima, cambia solo il collegamento.
create or replace function public.on_meal_off_plan() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text; names text; extra boolean; meal text; estimate text;
begin
  if new.kind <> 'meal' or new.status <> 'done' or new.choices->'@composto'->'offPlan' is null then return new; end if;
  if tg_op = 'UPDATE' and (old.choices->'@composto'->'offPlan'->>'at') is not distinct from (new.choices->'@composto'->'offPlan'->>'at') then return new; end if;
  extra := new.item_key like 'extra:%';
  meal := lower(coalesce(nullif(new.item_name, ''), 'un pasto'));
  select string_agg(i->>'name', ', ') into names
  from jsonb_array_elements(case when jsonb_typeof(new.choices->'@composto'->'items') = 'array' then new.choices->'@composto'->'items' else '[]'::jsonb end) as i;
  -- La riga di stima che l'app mette nella nota (cosa, kcal, scostamento dal piano), se c'è.
  select l into estimate from regexp_split_to_table(new.note, E'\n') as l where l like 'Stima del pasto:%' limit 1;
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
  for p in select professional_id from care_links
    where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
    perform public.notify(p.professional_id, 'meal_note',
      who || case
        when extra then ' ha registrato un pasto extra'
        when new.choices->'@composto'->'offPlan'->>'from' = 'extra' then ' ha mangiato altro al posto di ' || meal
        else ' ha registrato ' || meal || ' fuori piano' end,
      left(coalesce(estimate, names, ''), 300), public.meal_day_link(new.athlete_id, new.day));
  end loop;
  return new;
end;
$$;
revoke execute on function public.on_meal_off_plan() from public, anon, authenticated;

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
      left(concat_ws('. ', 'Al posto del piano: ' || outside, 'Quantità: ' || less), 300), public.meal_day_link(new.athlete_id, new.day));
  end loop;
  return new;
end;
$$;
revoke execute on function public.on_meal_swap() from public, anon, authenticated;
