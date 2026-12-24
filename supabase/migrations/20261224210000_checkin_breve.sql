-- Solo alimentazione (Nave 24/12): chi non è seguito da nessuno per l'allenamento ha un check-in più breve.
-- Le configurazioni salvate non cambiano: si chiedono meno voci, e i promemoria devono contare solo quelle.

-- Uso interno (promemoria): almeno un collegamento attivo e nessuno con l'allenamento.
create or replace function public.is_nutrition_only(athlete uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(bool_or('nutrition' = any(modules)) and not bool_or('training' = any(modules)), false)
  from care_links where athlete_id = athlete and status = 'active';
$$;
revoke all on function public.is_nutrition_only(uuid) from public, anon, authenticated;

-- Per l'app: risponde solo all'atleta, a chi lo segue e al master. Agli altri dice sempre no.
create or replace function public.nutrition_only(athlete uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select case when athlete = (select auth.uid()) or (select public.is_master())
      or exists (select 1 from care_links l where l.athlete_id = athlete and l.professional_id = (select auth.uid()) and l.status = 'active')
    then is_nutrition_only(athlete) else false end;
$$;
revoke all on function public.nutrition_only(uuid) from public, anon;
grant execute on function public.nutrition_only(uuid) to authenticated;

-- Voci del check-in breve, le stesse di SHORT_KEYS in src/lib/checkinFields.js.
create or replace function public.checkin_short_keys() returns text[]
language sql immutable set search_path = public as $$
  select array['weight', 'diet_adherence', 'hunger', 'nutrition_notes', 'bristol', 'day_notes'];
$$;
revoke all on function public.checkin_short_keys() from public, anon, authenticated;

create or replace function public.report_missing(athlete uuid, d date, moment text) returns int
language sql stable security definer set search_path = public as $$
  with cfg as (select config from checkin_settings where athlete_id = athlete),
  shown as (
    select distinct k, m from cfg, lateral (
      select jsonb_array_elements_text(coalesce(cfg.config->'morning', '[]')), 'morning' union all
      select jsonb_array_elements_text(coalesce(cfg.config->'evening', '[]')), 'evening') x(k, m)
  ),
  forced as (
    select distinct k from cfg, lateral (
      select jsonb_array_elements_text(case when jsonb_typeof(cfg.config->'requiredDaily'->'morning') = 'array'
                                            then cfg.config->'requiredDaily'->'morning' else '[]'::jsonb end) union all
      select jsonb_array_elements_text(case when jsonb_typeof(cfg.config->'requiredDaily'->'evening') = 'array'
                                            then cfg.config->'requiredDaily'->'evening' else '[]'::jsonb end)) x(k)
  ),
  -- Voci che restano nel check-in breve; vuoto = check-in normale (come shortConfig nell'app).
  brief as (
    select s.k from shown s, cfg
    where is_nutrition_only(athlete) and coalesce(cfg.config->>'chosen', '') <> 'true'
      and (s.k = any (checkin_short_keys()) or s.k like 'c\_%' or exists (select 1 from forced f where f.k = s.k))
  ),
  is_brief as (select exists (select 1 from brief where k <> 'bristol' and k not like 'c\_%' and k <> all (report_optional_keys())) as yes),
  keys as (
    select distinct s.k from shown s, is_brief b
    where (moment is null or s.m = moment)
      and ((s.k <> all (report_optional_keys()) and s.k not like 'c\_%') or exists (select 1 from forced f where f.k = s.k))
      and (not b.yes or ((s.k <> 'bristol' or exists (select 1 from forced f where f.k = s.k)) and exists (select 1 from brief x where x.k = s.k)))
  ),
  needed as (
    select k from keys where not (k = 'bowel_frequency' and exists (select 1 from shown where k = 'bristol'))
  )
  select count(*)::int from needed n
  where not exists (
    select 1 from daily_entries e
    where e.athlete_id = athlete and e.day = d and e."values" ? n.k
      and (coalesce(e."values"->n.k->'v', 'null'::jsonb) not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)
           or e."values"->n.k->>'status' = 'skipped')
  );
$$;
revoke all on function public.report_missing(uuid, date, text) from public, anon, authenticated;
