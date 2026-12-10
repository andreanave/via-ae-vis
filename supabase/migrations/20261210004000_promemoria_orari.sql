-- Promemoria del report legati agli orari dell'atleta (Nave 10/12):
-- - sera: check-out poco prima dell'ora in cui va a dormire (mezz'ora prima), se mancano voci;
-- - mattina: al risveglio il check-in nuovo e, se manca, il check-out di ieri.
-- Gli orari si leggono da profiles.day_times (gli orari della giornata, dal questionario di avvio):
-- "checkin:morning" = sveglia, "checkin:evening" = check-out della sera, "pref:dormire" = ora di andare a dormire,
-- con le varianti per giorni della settimana, turno, periodo e il singolo giorno ("day:YYYY-MM-DD").
-- wake_at e bed_at qui sotto servono solo di riserva, quando day_times non ha l'orario.
alter table public.reminder_settings
  add column if not exists wake_at time not null default '07:00',
  add column if not exists bed_at time not null default '23:00',
  add column if not exists morning_sent_on date;

-- Voci obbligatorie mancanti di un momento ('morning' o 'evening'), o di tutto il giorno se moment è null.
create or replace function public.report_missing(athlete uuid, d date, moment text) returns int
language sql stable security definer set search_path = public as $$
  with cfg as (select config from checkin_settings where athlete_id = athlete),
  keys as (
    select distinct k from cfg, lateral (
      select jsonb_array_elements_text(coalesce(cfg.config->'morning', '[]')) where moment is null or moment = 'morning' union all
      select jsonb_array_elements_text(coalesce(cfg.config->'evening', '[]')) where moment is null or moment = 'evening') x(k)
    where k <> all (report_optional_keys())
  ),
  allkeys as (
    select distinct k from cfg, lateral (
      select jsonb_array_elements_text(coalesce(cfg.config->'morning', '[]')) union all
      select jsonb_array_elements_text(coalesce(cfg.config->'evening', '[]'))) x(k)
  ),
  needed as (
    select k from keys where not (k = 'bowel_frequency' and exists (select 1 from allkeys where k = 'bristol'))
  )
  select count(*)::int from needed n
  where not exists (
    select 1 from daily_entries e
    where e.athlete_id = athlete and e.day = d and e."values" ? n.k
      and coalesce(e."values"->n.k->'v', 'null'::jsonb) not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)
  );
$$;
revoke all on function public.report_missing(uuid, date, text) from public, anon, authenticated;

create or replace function public.report_missing(athlete uuid, d date) returns int
language sql stable security definer set search_path = public as $$
  select report_missing(athlete, d, null);
$$;
revoke all on function public.report_missing(uuid, date) from public, anon, authenticated;


-- Gli orari di un giorno come in src/lib/dayVariants.js (usualTimesFor) + spostamenti del giorno solo:
-- base < giorni della settimana < turno < periodo < "day:<data>".
create or replace function public.times_for_day(uid uuid, d date) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  t jsonb;
  res jsonb;
  dow int := extract(dow from d)::int;
  iso text := to_char(d, 'YYYY-MM-DD');
  v jsonb;
  vdays int[];
  shift_id text;
  s jsonb;
  cyc jsonb;
  weeks int;
  len int;
  kind text;
begin
  select coalesce(day_times, '{}'::jsonb) into t from profiles where id = uid;
  t := coalesce(t, '{}'::jsonb);
  res := t - 'varianti' - 'turni';
  -- Turno del giorno: scelta a mano, poi rotazione a settimane dal lunedì di start.
  s := t->'turni';
  if jsonb_typeof(s) = 'object' then
    if s->'picks' ? iso then
      shift_id := nullif(s->'picks'->>iso, 'none');
    elsif coalesce(s->>'start', '') ~ '^\d{4}-\d{2}-\d{2}$' and jsonb_typeof(s->'cycle') = 'array' and jsonb_array_length(s->'cycle') > 0 then
      cyc := s->'cycle';
      len := jsonb_array_length(cyc);
      weeks := floor(((d - ((extract(isodow from d)::int - 1))) - ((s->>'start')::date - (extract(isodow from (s->>'start')::date)::int - 1))) / 7.0);
      shift_id := cyc->>(((weeks % len) + len) % len);
    end if;
  end if;
  foreach kind in array array['days', 'shift', 'period'] loop
    for v in select x from jsonb_array_elements(case when jsonb_typeof(t->'varianti') = 'array' then t->'varianti' else '[]'::jsonb end) x
      where x->>'kind' = kind and jsonb_typeof(x->'times') = 'object'
    loop
      select coalesce(array_agg(e::int), '{}') into vdays
        from jsonb_array_elements_text(case when jsonb_typeof(v->'days') = 'array' then v->'days' else '[]'::jsonb end) e;
      if (kind = 'days' and dow = any (vdays))
        or (kind = 'shift' and v->>'id' = shift_id and dow = any (case when cardinality(vdays) > 0 then vdays else array[1,2,3,4,5] end))
        or (kind = 'period' and coalesce(v->>'from', '') ~ '^\d{4}-\d{2}-\d{2}$' and iso >= v->>'from'
            and (coalesce(v->>'to', '') = '' or iso <= v->>'to') and (cardinality(vdays) = 0 or dow = any (vdays))) then
        res := res || (v->'times');
      end if;
    end loop;
  end loop;
  if jsonb_typeof(t->('day:' || iso)) = 'object' then
    res := res || (t->('day:' || iso));
  end if;
  return res;
end;
$$;
revoke all on function public.times_for_day(uuid, date) from public, anon, authenticated;

-- Un orario HH:MM letto dagli orari del giorno, o null.
create or replace function public.hm_of(times jsonb, k text) returns time
language sql immutable as $$
  select case when coalesce(times->>k, '') ~ '^\d{2}:\d{2}$' then (times->>k)::time end;
$$;

-- Ora del promemoria della sera: mezz'ora prima di dormire; chi va a dormire dopo mezzanotte lo riceve alle 23:30.
create or replace function public.evening_reminder_at(bed time) returns time
language sql immutable as $$
  select case when bed < '04:00'::time then '23:30'::time else (bed - interval '30 minutes')::time end;
$$;

create or replace function public.promemoria_run(at_time timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  local timestamp := at_time at time zone 'Europe/Rome';
  today date := local::date;
  n int := 0;
  r record;
  missing int;
  yest int;
  who int;
  tt jsonb;
  at_ev time;
  at_mo time;
begin
  -- Sera: check-out prima di dormire.
  for r in
    select distinct l.athlete_id as uid, s.bed_at as bed
    from care_links l
    join checkin_settings c on c.athlete_id = l.athlete_id
    left join reminder_settings s on s.user_id = l.athlete_id
    where l.status = 'active' and 'checkin' = any (l.modules)
      and coalesce(s.checkin_on, true)
      and (s.checkin_sent_on is null or s.checkin_sent_on < today)
  loop
    tt := times_for_day(r.uid, today);
    -- Il check-out della sera dagli orari della giornata; se manca, mezz'ora prima di dormire.
    at_ev := coalesce(hm_of(tt, 'checkin:evening'), evening_reminder_at(coalesce(hm_of(tt, 'pref:dormire'), r.bed, '23:00'::time)));
    continue when local::time - at_ev < interval '0' or local::time - at_ev >= interval '1 hour';
    missing := report_missing(r.uid, today, null);
    insert into reminder_settings (user_id, checkin_sent_on) values (r.uid, today)
      on conflict (user_id) do update set checkin_sent_on = today;
    if missing > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'reminder', 'Check-out di oggi',
        case when missing = 1 then 'Prima di dormire manca ancora una voce. Bastano pochi secondi.'
             else 'Prima di dormire mancano ancora ' || missing || ' voci. Bastano un paio di minuti.' end,
        '/report?flusso=sera', at_time);
      n := n + 1;
    end if;
  end loop;

  -- Mattina, appena sveglio: check-in nuovo e, se manca, il check-out di ieri.
  for r in
    select distinct l.athlete_id as uid, s.wake_at as wake
    from care_links l
    join checkin_settings c on c.athlete_id = l.athlete_id
    left join reminder_settings s on s.user_id = l.athlete_id
    where l.status = 'active' and 'checkin' = any (l.modules)
      and coalesce(s.checkin_on, true)
      and (s.morning_sent_on is null or s.morning_sent_on < today)
  loop
    at_mo := coalesce(hm_of(times_for_day(r.uid, today), 'checkin:morning'), r.wake, '07:00'::time);
    continue when local::time - at_mo < interval '0' or local::time - at_mo >= interval '2 hours';
    missing := report_missing(r.uid, today, 'morning');
    yest := report_missing(r.uid, today - 1, null);
    insert into reminder_settings (user_id, morning_sent_on) values (r.uid, today)
      on conflict (user_id) do update set morning_sent_on = today;
    if missing > 0 or yest > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'reminder',
        case when yest > 0 then 'Buongiorno: il report di ieri' else 'Buongiorno: check-in' end,
        case when yest > 0 and missing > 0 then 'Completa il check-out di ieri e poi il check-in di stamattina.'
             when yest > 0 then 'Manca ancora qualcosa del check-out di ieri. Lo chiudi in un minuto.'
             else 'Appena sveglio: il check-in di stamattina ti aspetta.' end,
        case when yest > 0 then '/report?giorno=' || to_char(today - 1, 'YYYY-MM-DD') || '&flusso=sera' else '/report?flusso=mattina' end,
        at_time);
      n := n + 1;
    end if;
  end loop;

  -- Riepilogo del coach: nel giorno scelto, dall'ora scelta, una volta.
  for r in
    select s.user_id as uid, s.digest_sent_on as last
    from reminder_settings s
    join profiles p on p.id = s.user_id and p.role = 'professional'
    where s.digest_weekday = extract(dow from local)::int
      and (s.digest_sent_on is null or s.digest_sent_on < today)
      and local::time >= s.digest_at
  loop
    update reminder_settings set digest_sent_on = today where user_id = r.uid;
    who := digest_athletes(r.uid, greatest(coalesce(r.last, today - 7), today - 7));
    if who > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'digest', 'Riepilogo della settimana',
        case when who = 1 then 'Un atleta ha delle variazioni da guardare.' else who || ' atleti hanno delle variazioni da guardare.' end,
        '/riepilogo', at_time);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.promemoria_run(timestamptz) from public, anon, authenticated;
