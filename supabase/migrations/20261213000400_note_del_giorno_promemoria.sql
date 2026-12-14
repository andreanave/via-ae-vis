-- 13/12: «Com'è andata oggi» (day_notes) è una voce a parole facoltativa come le altre.
-- Le domande scritte dal coach (chiavi c_...) contano per il promemoria solo se le ha rese obbligatorie;
-- le voci rese obbligatorie dal coach contano sempre, anche se a parole.
create or replace function public.report_optional_keys() returns text[]
language sql immutable as $$
  select array['sleep_notes', 'gi_issues', 'gut_notes', 'neat', 'cycle_notes', 'workouts_comment', 'nutrition_notes', 'day_notes'];
$$;
alter function public.report_optional_keys() set search_path = public;

create or replace function public.report_missing(athlete uuid, d date) returns int
language sql stable security definer set search_path = public as $$
  with cfg as (select config from checkin_settings where athlete_id = athlete),
  shown as (
    select distinct k from cfg, lateral (
      select jsonb_array_elements_text(coalesce(cfg.config->'morning', '[]')) union all
      select jsonb_array_elements_text(coalesce(cfg.config->'evening', '[]'))) x(k)
  ),
  forced as (
    select distinct k from cfg, lateral (
      select jsonb_array_elements_text(case when jsonb_typeof(cfg.config->'requiredDaily'->'morning') = 'array'
                                            then cfg.config->'requiredDaily'->'morning' else '[]'::jsonb end) union all
      select jsonb_array_elements_text(case when jsonb_typeof(cfg.config->'requiredDaily'->'evening') = 'array'
                                            then cfg.config->'requiredDaily'->'evening' else '[]'::jsonb end)) x(k)
  ),
  keys as (
    select k from shown where k <> all (report_optional_keys()) and k not like 'c\_%'
    union
    select f.k from forced f join shown s on s.k = f.k
  ),
  needed as (
    select k from keys
    where not (k = 'bowel_frequency' and exists (select 1 from keys where k = 'bristol'))
  )
  select count(*)::int from needed n
  where not exists (
    select 1 from daily_entries e
    where e.athlete_id = athlete and e.day = d
      and e."values" ? n.k
      and coalesce(e."values"->n.k->'v', 'null'::jsonb) not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)
  );
$$;
revoke all on function public.report_missing(uuid, date) from public, anon, authenticated;
