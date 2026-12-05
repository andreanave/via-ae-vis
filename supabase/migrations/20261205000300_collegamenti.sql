-- Collegamenti esterni (fase di prova): Telegram per gli avvisi, calendario in abbonamento (Google, Apple, Outlook)
-- e dati delle app salute del telefono (Apple Salute tramite app di esportazione, Health Connect su Android).
-- I segreti (link del calendario, chiave dei dati salute) si vedono una volta sola: nel database resta l'impronta sha256.
-- Le edge functions in supabase/functions chiamano le funzioni "solo servizio" con la chiave di servizio.

create table public.connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('telegram', 'calendar', 'health')),
  token_hash text unique,
  pair_code text unique,
  pair_expires timestamptz,
  chat_id bigint,
  label text not null default '',
  linked_at timestamptz,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  unique (user_id, kind)
);
alter table public.connections enable row level security;
-- Ognuno vede e scollega solo i propri collegamenti. Impronte e codici non si leggono dal browser.
create policy connections_own on public.connections for select to authenticated using (user_id = auth.uid());
create policy connections_delete on public.connections for delete to authenticated using (user_id = auth.uid());
grant select (id, user_id, kind, label, linked_at, created_at, last_used_at, pair_expires) on public.connections to authenticated;
grant delete on public.connections to authenticated;

-- Avvisi già inoltrati fuori dall'app (Telegram oggi, notifiche push domani).
alter table public.notifications add column pushed_at timestamptz;

-- Segreto casuale (2 uuid v4 = 244 bit) e la sua impronta.
create or replace function public.connection_secret() returns text
language sql volatile set search_path = public as $$
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
$$;
create or replace function public.connection_hash(t text) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(coalesce(t, ''), 'UTF8')), 'hex');
$$;
revoke all on function public.connection_secret() from public, anon, authenticated;
revoke all on function public.connection_hash(text) from public, anon, authenticated;

-- Crea (o rigenera) il link del calendario o la chiave dei dati salute: il vecchio smette di funzionare.
create or replace function public.connection_token(k text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare t text := public.connection_secret();
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if k not in ('calendar', 'health') then raise exception 'Tipo di collegamento non valido'; end if;
  insert into connections (user_id, kind, token_hash, created_at, linked_at)
    values (auth.uid(), k, public.connection_hash(t), now(), now())
  on conflict (user_id, kind) do update set token_hash = excluded.token_hash, created_at = now(), linked_at = now(), last_used_at = null;
  return t;
end;
$$;
revoke all on function public.connection_token(text) from public, anon;
grant execute on function public.connection_token(text) to authenticated;

-- Codice di abbinamento per il bot Telegram: vale 15 minuti, si manda al bot con /start CODICE.
create or replace function public.telegram_pair_code() returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  insert into connections (user_id, kind, pair_code, pair_expires)
    values (auth.uid(), 'telegram', c, now() + interval '15 minutes')
  on conflict (user_id, kind) do update set pair_code = excluded.pair_code, pair_expires = excluded.pair_expires;
  return c;
end;
$$;
revoke all on function public.telegram_pair_code() from public, anon;
grant execute on function public.telegram_pair_code() to authenticated;

-- ---------------------------------------------------------------- Solo servizio (edge function "telegram")
-- Abbina la chat al codice; restituisce il nome dell'utente, oppure null se il codice è sbagliato o scaduto.
create or replace function public.telegram_link(code text, chat bigint, uname text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare u uuid;
begin
  update connections set chat_id = chat, label = coalesce(nullif('@' || uname, '@'), ''), linked_at = now(),
      pair_code = null, pair_expires = null
    where kind = 'telegram' and pair_code = upper(trim(code)) and pair_expires > now()
    returning user_id into u;
  if u is null then return null; end if;
  return (select coalesce(nullif(full_name, ''), 'utente') from profiles where id = u);
end;
$$;

-- /stop dal bot: la chat smette di ricevere avvisi (per tutti gli utenti abbinati a quella chat).
create or replace function public.telegram_unlink(chat bigint) returns int
language sql volatile security definer set search_path = public as $$
  with d as (delete from connections where kind = 'telegram' and chat_id = chat returning 1) select count(*)::int from d;
$$;

-- Avvisi da inoltrare: già "arrivati" (quelli programmati hanno created_at nel futuro), non letti, non inoltrati,
-- nati dopo l'abbinamento. Solo titolo e link: il testo può contenere dati personali e resta nell'app.
create or replace function public.telegram_due(lim int default 50)
returns table (id uuid, chat_id bigint, title text, link text)
language sql stable security definer set search_path = public as $$
  select n.id, c.chat_id, n.title, n.link
  from notifications n join connections c on c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null
  where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at >= c.linked_at
  order by n.created_at limit lim;
$$;

create or replace function public.telegram_mark_sent(ids uuid[]) returns void
language sql volatile security definer set search_path = public as $$
  update notifications set pushed_at = now() where id = any(ids);
  update connections c set last_used_at = now()
    where c.kind = 'telegram' and c.user_id in (select recipient_id from notifications where id = any(ids));
$$;

-- ---------------------------------------------------------------- Calendario in abbonamento (edge function "calendario")
create or replace function public.ics_text(t text) returns text
language sql immutable set search_path = public as $$
  select replace(replace(replace(replace(coalesce(t, ''), '\', '\\'), ';', '\;'), ',', '\,'), E'\n', '\n');
$$;
create or replace function public.ics_time(t timestamptz) returns text
language sql immutable set search_path = public as $$
  select to_char(t at time zone 'UTC', 'YYYYMMDD"T"HH24MISS"Z"');
$$;

-- Restituisce il file .ics dell'utente del link (null se il link non vale più).
-- Coach: i propri appuntamenti (con il nome dell'atleta). Atleta: gli appuntamenti condivisi con lui.
-- Serie: RRULE; occorrenza annullata = EXDATE; occorrenza spostata = evento con RECURRENCE-ID.
create or replace function public.calendar_feed(tok text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  u uuid; pro boolean; out text; a record; ev text; ex text;
  nl constant text := E'\r\n';
begin
  update connections set last_used_at = now()
    where kind = 'calendar' and token_hash = public.connection_hash(tok) returning user_id into u;
  if u is null then return null; end if;
  select role = 'professional' or is_master into pro from profiles where id = u;

  out := 'BEGIN:VCALENDAR' || nl || 'VERSION:2.0' || nl || 'PRODID:-//Via ae Vis//Agenda//IT' || nl
    || 'CALSCALE:GREGORIAN' || nl || 'METHOD:PUBLISH' || nl || 'X-WR-CALNAME:' || public.ics_text(case when pro then 'Agenda coach' else 'I miei appuntamenti' end) || nl
    || 'X-WR-TIMEZONE:Europe/Rome' || nl || 'REFRESH-INTERVAL;VALUE=DURATION:PT1H' || nl;

  for a in
    select ap.*, coalesce(nullif(p.full_name, ''), '') as athlete_name
    from appointments ap left join profiles p on p.id = ap.athlete_id
    where (case when pro then ap.professional_id = u else ap.athlete_id = u and ap.shared end)
      and ap.series_id is null
      and (ap.status = 'scheduled')
      and (ap.starts_at > now() - interval '90 days' or (ap.repeat is not null and (ap.repeat_until is null or ap.repeat_until > current_date - 90)))
    order by ap.starts_at
  loop
    ev := 'BEGIN:VEVENT' || nl || 'UID:' || a.id || '@via-ae-vis' || nl
      || 'DTSTAMP:' || public.ics_time(a.updated_at) || nl
      || 'DTSTART:' || public.ics_time(a.starts_at) || nl
      || 'DTEND:' || public.ics_time(a.starts_at + make_interval(mins => a.duration_min)) || nl
      || 'SUMMARY:' || public.ics_text(a.title || case when pro and a.athlete_name <> '' then ' · ' || a.athlete_name else '' end) || nl;
    if a.notes <> '' and pro then ev := ev || 'DESCRIPTION:' || public.ics_text(a.notes) || nl; end if;
    if a.repeat is not null then
      ev := ev || 'RRULE:FREQ=' || case a.repeat when 'monthly' then 'MONTHLY' else 'WEEKLY' end
        || case when a.repeat = 'biweekly' then ';INTERVAL=2' else '' end
        || case when a.repeat_until is not null then ';UNTIL=' || to_char(a.repeat_until, 'YYYYMMDD') || 'T225959Z' else '' end || nl;
      for ex in select public.ics_time(e.original_start) from appointments e where e.series_id = a.id order by e.original_start loop
        ev := ev || 'EXDATE:' || ex || nl;
      end loop;
    end if;
    if a.remind_min is not null then
      ev := ev || 'BEGIN:VALARM' || nl || 'ACTION:DISPLAY' || nl || 'DESCRIPTION:Promemoria' || nl
        || 'TRIGGER:-PT' || a.remind_min || 'M' || nl || 'END:VALARM' || nl;
    end if;
    out := out || ev || 'END:VEVENT' || nl;

    -- Occorrenze spostate: eventi a sé (l'originale è già escluso con EXDATE). Più semplice e letto bene da Google.
    for ev in
      select 'BEGIN:VEVENT' || nl || 'UID:' || e.id || '@via-ae-vis' || nl
        || 'DTSTAMP:' || public.ics_time(e.updated_at) || nl
        || 'DTSTART:' || public.ics_time(e.starts_at) || nl
        || 'DTEND:' || public.ics_time(e.starts_at + make_interval(mins => e.duration_min)) || nl
        || 'SUMMARY:' || public.ics_text(e.title || case when pro and a.athlete_name <> '' then ' · ' || a.athlete_name else '' end) || nl
        || 'END:VEVENT' || nl
      from appointments e where e.series_id = a.id and e.status = 'scheduled'
    loop
      out := out || ev;
    end loop;
  end loop;
  return out || 'END:VCALENDAR' || nl;
end;
$$;

-- ---------------------------------------------------------------- Dati delle app salute
-- Campioni grezzi come arrivano dal telefono (un intervallo di passi, una pesata, una notte di sonno...).
-- Reinviare gli stessi campioni non crea doppioni (stessa metrica, fonte e ora).
create table public.health_samples (
  id bigint generated always as identity primary key,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  metric text not null check (metric in ('steps', 'weight', 'sleep_hours', 'resting_hr', 'hrv', 'active_kcal')),
  source text not null check (length(source) between 1 and 40),
  recorded_at timestamptz not null,
  day date not null,
  value numeric not null,
  received_at timestamptz not null default now(),
  unique (athlete_id, metric, source, recorded_at)
);
create index health_samples_day on public.health_samples (athlete_id, day, metric);

-- Valore del giorno per metrica (somma per passi e calorie, prima pesata, sonno totale, media per i battiti).
create table public.health_daily (
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  metric text not null,
  value numeric not null,
  source text not null,
  updated_at timestamptz not null default now(),
  primary key (athlete_id, day, metric)
);

alter table public.health_samples enable row level security;
alter table public.health_daily enable row level security;
-- Li leggono l'atleta, i professionisti con il modulo check-in e il master; li scrive solo il servizio.
create policy health_samples_read on public.health_samples for select to authenticated using (public.can_read_checkin(athlete_id));
create policy health_daily_read on public.health_daily for select to authenticated using (public.can_read_checkin(athlete_id));
grant select on public.health_samples, public.health_daily to authenticated;

-- Ricalcola il valore del giorno e lo porta nel check-in (mattino: peso e sonno; sera: passi),
-- senza mai toccare un valore scritto o corretto a mano dall'atleta.
create or replace function public.health_refresh(ath uuid, d date, m text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare src text; val numeric; mom text; fkey text; cell jsonb;
begin
  -- Se più app mandano la stessa metrica, vale quella che ha scritto per ultima.
  select source into src from health_samples where athlete_id = ath and day = d and metric = m
    order by received_at desc, recorded_at desc limit 1;
  if src is null then return; end if;
  select case
      when m in ('steps', 'active_kcal', 'sleep_hours') then sum(value)
      when m = 'weight' then (array_agg(value order by recorded_at))[1]
      else avg(value) end
    into val from health_samples where athlete_id = ath and day = d and metric = m and source = src;
  val := round(val, case when m in ('steps', 'active_kcal', 'resting_hr') then 0 when m = 'weight' then 1 else 2 end);
  insert into health_daily (athlete_id, day, metric, value, source) values (ath, d, m, val, src)
    on conflict (athlete_id, day, metric) do update set value = excluded.value, source = excluded.source, updated_at = now();

  mom := case m when 'steps' then 'evening' when 'weight' then 'morning' when 'sleep_hours' then 'morning' end;
  if mom is null then return; end if;
  fkey := m;
  insert into daily_entries (athlete_id, day, moment) values (ath, d, mom) on conflict (athlete_id, day, moment) do nothing;
  select "values" -> fkey into cell from daily_entries where athlete_id = ath and day = d and daily_entries.moment = mom;
  if cell is not null and cell ->> 'v' is not null
     and (coalesce(cell ->> 'source', 'manual') <> 'health' or coalesce((cell ->> 'edited')::boolean, false)) then
    return;
  end if;
  update daily_entries set "values" = "values" || jsonb_build_object(fkey, jsonb_build_object('v', val, 'source', 'health', 'edited', false)),
      updated_at = now()
    where athlete_id = ath and day = d and daily_entries.moment = mom;
end;
$$;

-- Riceve i campioni già normalizzati dall'edge function "salute":
-- [{ "metric": "steps", "value": 812, "at": "2026-12-05T09:00:00+01:00", "day": "2026-12-05", "source": "health_connect" }]
-- Restituisce quanti campioni ha salvato, oppure null se la chiave non vale.
create or replace function public.health_ingest(tok text, samples jsonb) returns int
language plpgsql volatile security definer set search_path = public as $$
declare ath uuid; s jsonb; n int := 0; touched text[] := '{}'; k text; m text; v numeric;
begin
  update connections set last_used_at = now()
    where kind = 'health' and token_hash = public.connection_hash(tok) returning user_id into ath;
  if ath is null then return null; end if;
  if jsonb_typeof(samples) <> 'array' or jsonb_array_length(samples) > 5000 then raise exception 'Dati non validi'; end if;
  for s in select * from jsonb_array_elements(samples) loop
    m := s ->> 'metric';
    begin v := (s ->> 'value')::numeric; exception when others then continue; end;
    continue when m is null or v is null or (s ->> 'day') is null or (s ->> 'at') is null;
    -- Valori fuori scala scartati (unità sbagliate, errori del sensore).
    continue when not case m
      when 'steps' then v between 0 and 100000
      when 'weight' then v between 20 and 300
      when 'sleep_hours' then v between 0 and 24
      when 'resting_hr' then v between 20 and 220
      when 'hrv' then v between 1 and 400
      when 'active_kcal' then v between 0 and 20000
      else false end;
    insert into health_samples (athlete_id, metric, source, recorded_at, day, value)
      values (ath, m, left(coalesce(nullif(s ->> 'source', ''), 'app'), 40), (s ->> 'at')::timestamptz, (s ->> 'day')::date, v)
      on conflict (athlete_id, metric, source, recorded_at) do update set value = excluded.value, day = excluded.day, received_at = now();
    n := n + 1;
    k := (s ->> 'day') || '|' || m;
    if not k = any(touched) then touched := touched || k; end if;
  end loop;
  foreach k in array touched loop
    perform public.health_refresh(ath, split_part(k, '|', 1)::date, split_part(k, '|', 2));
  end loop;
  return n;
end;
$$;

-- Le funzioni di servizio non si chiamano dal browser.
do $$
declare f text;
begin
  foreach f in array array['telegram_link(text, bigint, text)', 'telegram_unlink(bigint)', 'telegram_due(int)',
    'telegram_mark_sent(uuid[])', 'calendar_feed(text)', 'health_refresh(uuid, date, text)', 'health_ingest(text, jsonb)',
    'ics_text(text)', 'ics_time(timestamptz)']
  loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;

-- Invio degli avvisi Telegram ogni minuto: pg_cron chiama l'edge function. Solo dove le estensioni esistono
-- (Supabase sì, i test locali no). Se qualcosa va storto la migrazione prosegue: l'invio si può attivare dopo.
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron')
     and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    create extension if not exists pg_cron;
    perform cron.schedule('telegram-invia', '* * * * *',
      $c$select net.http_post(url := 'https://eizgzpfkumigvfzjaudu.supabase.co/functions/v1/telegram?azione=invia',
        headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb)$c$);
  end if;
exception when others then
  raise notice 'Invio Telegram programmato non attivato: %', sqlerrm;
end $$;
