-- 13/12 sera (Nave: «stamattina non mi sono pesato»): una voce del report si può saltare solo per quel giorno.
-- La cella resta senza valore ({"v": null, "status": "skipped"}), quindi non entra in medie e grafici,
-- ma non conta più come mancante: niente promemoria per una voce che l'atleta ha deciso di saltare.
--
-- Il giro dei promemoria usa la versione con il momento (mattino/sera): ora segue le stesse regole di quella
-- del giorno intero (20261213000400): domande del coach c_... solo se obbligatorie, voci rese obbligatorie sempre.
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
  keys as (
    select distinct s.k from shown s
    where (moment is null or s.m = moment)
      and ((s.k <> all (report_optional_keys()) and s.k not like 'c\_%') or exists (select 1 from forced f where f.k = s.k))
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

create or replace function public.report_missing(athlete uuid, d date) returns int
language sql stable security definer set search_path = public as $$
  select report_missing(athlete, d, null);
$$;
revoke all on function public.report_missing(uuid, date) from public, anon, authenticated;
