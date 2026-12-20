-- Pasto extra anche al posto di un pasto del piano (Nave 20/12). L'app scrive la stima come nota del pasto,
-- così il coach la trova fra le note da rispondere. Un solo avviso per registrazione: quello del fuori piano,
-- con la stima come testo; la nota scritta insieme non ne manda un secondo.

create or replace function public.on_meal_note() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text;
begin
  if new.kind = 'meal' and new.note <> '' and (tg_op = 'INSERT' or old.note is distinct from new.note) then
    -- Nota arrivata con una nuova registrazione fuori piano: l'avviso lo manda on_meal_off_plan.
    if new.status = 'done' and new.choices->'@composto'->'offPlan' is not null
      and (tg_op = 'INSERT' or (old.choices->'@composto'->'offPlan'->>'at') is distinct from (new.choices->'@composto'->'offPlan'->>'at')) then
      return new;
    end if;
    select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
    for p in select professional_id from care_links
      where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
      perform public.notify(p.professional_id, 'meal_note',
        who || ' ha scritto una nota su ' || lower(coalesce(nullif(new.item_name, ''), 'un pasto')),
        new.note, '/atleti/' || new.athlete_id);
    end loop;
  end if;
  return new;
end;
$$;
revoke execute on function public.on_meal_note() from public, anon, authenticated;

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
      left(coalesce(estimate, names, ''), 300), '/atleti/' || new.athlete_id);
  end loop;
  return new;
end;
$$;
revoke execute on function public.on_meal_off_plan() from public, anon, authenticated;
