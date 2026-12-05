-- Confini dei collegamenti (revisione 5/12 sera): chi può far partire gli invii, cosa esce dall'app,
-- conferma esplicita dei gruppi, iscrizioni push solo verso i servizi di notifica, limiti sulle chiavi.

-- ---------------------------------------------------------------- Invio degli avvisi solo da pg_cron
-- L'edge function "avvisi" manda gli avvisi solo se la chiamata porta questo gettone (lo legge solo il database).
create table if not exists public.service_tokens (name text primary key, token text not null);
alter table public.service_tokens enable row level security;
revoke all on public.service_tokens from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then revoke all on public.service_tokens from service_role; end if;
end $$;
insert into public.service_tokens (name, token) values ('avvisi', public.connection_secret()) on conflict (name) do nothing;

create or replace function public.avvisi_token() returns text
language sql stable security definer set search_path = public as $$
  select token from service_tokens where name = 'avvisi';
$$;
create or replace function public.avvisi_token_ok(t text) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(length(t) = 64, false) and exists (select 1 from service_tokens where name = 'avvisi' and token = t);
$$;
revoke all on function public.avvisi_token() from public, anon, authenticated;
revoke all on function public.avvisi_token_ok(text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke all on function public.avvisi_token() from service_role;
    grant execute on function public.avvisi_token_ok(text) to service_role;
  end if;
end $$;

-- pg_cron manda il gettone in un'intestazione (sostituisce la programmazione senza gettone).
do $$
declare cmd text := $c$select net.http_post(url := 'https://eizgzpfkumigvfzjaudu.supabase.co/functions/v1/avvisi?azione=invia',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-avvisi', public.avvisi_token()), body := '{}'::jsonb)
  where public.avvisi_pending()$c$;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  begin perform cron.unschedule('avvisi-invia'); exception when others then null; end;
  begin
    perform cron.schedule('avvisi-invia', '10 seconds', cmd);
  exception when others then
    perform cron.schedule('avvisi-invia', '* * * * *', cmd);
  end;
exception when others then
  raise notice 'Invio avvisi programmato non aggiornato: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------- Iscrizioni push
-- Solo indirizzi https dei servizi di notifica dei browser; al massimo 10 dispositivi per account.
-- Un dispositivo passa a un altro account solo se chi lo chiede ha le sue stesse chiavi (cioè è quel browser).
create or replace function public.push_endpoint_ok(ep text) returns boolean
language sql immutable set search_path = public as $$
  select ep ~ '^https://[A-Za-z0-9.-]+(:443)?/' and length(ep) <= 1000
    and lower(substring(ep from '^https://([A-Za-z0-9.-]+)')) ~ '(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|push\.apple\.com|push\.services\.mozilla\.com|notify\.windows\.com|push\.microsoft\.com)$';
$$;

create or replace function public.push_subscribe(ep text, key text, secret text, ua text default '') returns void
language plpgsql volatile security definer set search_path = public as $$
declare cur push_subscriptions%rowtype;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if not public.push_endpoint_ok(ep) then raise exception 'Servizio di notifica non riconosciuto'; end if;
  if coalesce(length(key), 0) not between 80 and 100 or coalesce(length(secret), 0) not between 16 and 32 then
    raise exception 'Chiavi del dispositivo non valide';
  end if;
  select * into cur from push_subscriptions where endpoint = ep for update;
  if cur.endpoint is not null and cur.user_id <> auth.uid() and (cur.p256dh <> key or cur.auth <> secret) then
    raise exception 'Dispositivo già associato a un altro account';
  end if;
  if cur.endpoint is null and (select count(*) from push_subscriptions where user_id = auth.uid()) >= 10 then
    raise exception 'Troppi dispositivi: disattivane uno';
  end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (auth.uid(), ep, key, secret, left(coalesce(ua, ''), 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, created_at = now();
end;
$$;
revoke all on function public.push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated;
revoke all on function public.push_endpoint_ok(text) from public, anon;

-- ---------------------------------------------------------------- Gruppi Telegram
-- Il gruppo collegato con /collega riceve avvisi solo dopo la conferma del coach nell'app; l'atleta lo vede e può scollegarlo.
alter table public.telegram_groups add column if not exists confirmed_at timestamptz;
update public.telegram_groups set confirmed_at = linked_at where confirmed_at is null and linked_at is not null;
grant select (confirmed_at) on public.telegram_groups to authenticated;
drop policy if exists telegram_groups_delete on public.telegram_groups;
create policy telegram_groups_delete on public.telegram_groups for delete to authenticated
  using (exists (select 1 from public.care_links l where l.id = care_link_id and (l.professional_id = auth.uid() or l.athlete_id = auth.uid())));

create table if not exists public.telegram_link_attempts (chat bigint not null, at timestamptz not null default now());
create index if not exists telegram_link_attempts_chat on public.telegram_link_attempts (chat, at);
alter table public.telegram_link_attempts enable row level security;
revoke all on public.telegram_link_attempts from public, anon, authenticated;

create or replace function public.telegram_group_confirm(link uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  update telegram_groups g set confirmed_at = now()
    where g.care_link_id = link and g.chat_id is not null
      and exists (select 1 from care_links l where l.id = link and l.professional_id = auth.uid() and l.status = 'active');
  if not found then raise exception 'Gruppo non trovato'; end if;
end;
$$;
revoke all on function public.telegram_group_confirm(uuid) from public, anon;
grant execute on function public.telegram_group_confirm(uuid) to authenticated;

-- /collega CODICE: il codice si consuma alla prima prova (riuscita o no), il collegamento deve essere attivo,
-- al massimo 5 tentativi sbagliati in 30 minuti per gruppo. Esiti: 'ok', 'codice', 'coach', 'troppi'.
create or replace function public.telegram_group_link(code text, chat bigint, chat_title text, from_user bigint) returns text
language plpgsql volatile security definer set search_path = public as $$
declare g telegram_groups%rowtype; l care_links%rowtype;
begin
  if (select count(*) from telegram_link_attempts a where a.chat = telegram_group_link.chat and a.at > now() - interval '30 minutes') >= 5 then
    return 'troppi';
  end if;
  select * into g from telegram_groups where pair_code = upper(trim(code)) and pair_expires > now() for update;
  if g.care_link_id is null then
    insert into telegram_link_attempts (chat) values (telegram_group_link.chat);
    return 'codice';
  end if;
  select * into l from care_links where id = g.care_link_id and status = 'active';
  if l.id is null or not exists (select 1 from connections c where c.user_id = l.professional_id and c.kind = 'telegram' and c.chat_id = from_user) then
    insert into telegram_link_attempts (chat) values (telegram_group_link.chat);
    update telegram_groups set pair_code = null, pair_expires = null where care_link_id = g.care_link_id;
    return 'coach';
  end if;
  update telegram_groups set chat_id = null, linked_at = null, confirmed_at = null where chat_id = telegram_group_link.chat and care_link_id <> g.care_link_id;
  update telegram_groups set chat_id = telegram_group_link.chat, title = left(coalesce(chat_title, ''), 120), linked_at = now(), confirmed_at = null,
      pair_code = null, pair_expires = null
    where care_link_id = g.care_link_id;
  return 'ok';
end;
$$;

-- Avvisi da mandare. Il gruppo prende il posto della chat privata solo se è confermato e l'atleta ha un solo
-- percorso attivo (così l'avviso non finisce nel gruppo di un altro coach); altrimenti resta la chat privata o l'app.
-- group_chat dice all'edge function di scrivere un testo neutro (nel gruppo legge anche il coach).
drop function if exists public.notify_due(int);
create function public.notify_due(lim int default 50)
returns table (id uuid, title text, link text, chat_id bigint, group_chat boolean, subs jsonb)
language sql stable security definer set search_path = public as $$
  with grp as (
    select n.id as nid,
      (select g.chat_id from telegram_groups g join care_links l on l.id = g.care_link_id
        where l.athlete_id = n.recipient_id and l.status = 'active' and g.chat_id is not null and g.confirmed_at <= n.created_at
          and (select count(*) from care_links x where x.athlete_id = n.recipient_id and x.status = 'active') = 1
        limit 1) as gchat
    from notifications n
  )
  select n.id, n.title, n.link,
    coalesce(grp.gchat,
      (select c.chat_id from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)),
    grp.gchat is not null,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at), '[]')
  from notifications n join grp on grp.nid = n.id
  where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes'
  order by n.created_at limit lim;
$$;

create or replace function public.avvisi_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from scheduled_pushes where due_at <= now())
    or exists (select 1 from supplement_pushes p where p.sent_at is null and p.due_at <= now())
    or exists (
      select 1 from notifications n
      where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes'
        and (exists (select 1 from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at)
          or exists (select 1 from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)
          or exists (select 1 from telegram_groups g join care_links l on l.id = g.care_link_id
            where l.athlete_id = n.recipient_id and l.status = 'active' and g.chat_id is not null and g.confirmed_at <= n.created_at)));
$$;

-- ---------------------------------------------------------------- Calendario: solo orari e titoli
-- Il link .ics lo legge chiunque lo abbia: niente nomi degli atleti né note, i dettagli restano nell'app.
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
    select ap.*
    from appointments ap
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
      || 'SUMMARY:' || public.ics_text(coalesce(nullif(a.title, ''), 'Appuntamento')) || nl;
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
        || 'SUMMARY:' || public.ics_text(coalesce(nullif(e.title, ''), 'Appuntamento')) || nl
        || 'END:VEVENT' || nl
      from appointments e where e.series_id = a.id and e.status = 'scheduled'
    loop
      out := out || ev;
    end loop;
  end loop;
  return out || 'END:VCALENDAR' || nl;
end;
$$;

-- ---------------------------------------------------------------- App salute: limite per chiave
alter table public.connections add column if not exists calls int not null default 0;
alter table public.connections add column if not exists calls_window timestamptz not null default now();
-- Una chiave nuova riparte da zero invii.
create or replace function public.connection_token(k text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare t text := public.connection_secret();
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if k not in ('calendar', 'health') then raise exception 'Tipo di collegamento non valido'; end if;
  insert into connections (user_id, kind, token_hash, created_at, linked_at)
    values (auth.uid(), k, public.connection_hash(t), now(), now())
  on conflict (user_id, kind) do update set token_hash = excluded.token_hash, created_at = now(), linked_at = now(), last_used_at = null,
    calls = 0, calls_window = now();
  return t;
end;
$$;
create or replace function public.health_ingest(tok text, samples jsonb) returns int
language plpgsql volatile security definer set search_path = public as $$
declare ath uuid; ncalls int; s jsonb; n int := 0; touched text[] := '{}'; k text; m text; v numeric;
begin
  update connections set last_used_at = now(),
      calls_window = case when calls_window > now() - interval '1 hour' then calls_window else now() end,
      calls = case when calls_window > now() - interval '1 hour' then calls + 1 else 1 end
    where kind = 'health' and token_hash = public.connection_hash(tok) returning user_id, calls into ath, ncalls;
  if ath is null then return null; end if;
  -- Al massimo 120 invii l'ora per chiave: una chiave finita nelle mani sbagliate non riempie il registro.
  if ncalls > 120 then raise exception 'Troppi invii, riprova tra poco' using errcode = 'P0429'; end if;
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

do $$
declare f text;
begin
  foreach f in array array['telegram_group_link(text, bigint, text, bigint)', 'notify_due(int)', 'avvisi_pending()',
    'calendar_feed(text)', 'health_ingest(text, jsonb)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
