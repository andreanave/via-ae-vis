-- Google Calendar collegato direttamente (scelta di Nave del 6/12: il calendario in abbonamento .ics
-- su Google si aggiorna ogni 8-24 ore). L'utente autorizza l'app con Google (permesso calendar.app.created):
-- l'app crea un suo calendario "Via ae Vis" e tocca solo quello. Gli appuntamenti si copiano pochi secondi
-- dopo ogni modifica, con gli stessi limiti del link .ics: solo orario e titolo, niente nomi degli atleti né note.

create table public.google_accounts (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  refresh_token text not null,          -- solo il servizio lo legge
  calendar_id text,
  linked_at timestamptz not null default now(),
  last_sync_at timestamptz,
  last_error text
);
alter table public.google_accounts enable row level security;
create policy google_accounts_read on public.google_accounts for select to authenticated using (user_id = auth.uid());
create policy google_accounts_delete on public.google_accounts for delete to authenticated using (user_id = auth.uid());
grant select (user_id, linked_at, last_sync_at, last_error) on public.google_accounts to authenticated;
grant delete on public.google_accounts to authenticated;

-- Avvio dell'autorizzazione: un codice usa e getta che lega il ritorno da Google all'utente (15 minuti).
create table public.google_oauth_states (
  state text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.google_oauth_states enable row level security;
revoke all on public.google_oauth_states from public, anon, authenticated;

create or replace function public.google_oauth_state() returns text
language plpgsql volatile security definer set search_path = public as $$
declare s text := public.connection_secret();
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  delete from google_oauth_states where user_id = auth.uid() or created_at < now() - interval '1 day';
  insert into google_oauth_states (state, user_id) values (s, auth.uid());
  return s;
end;
$$;
revoke all on function public.google_oauth_state() from public, anon;
grant execute on function public.google_oauth_state() to authenticated;

-- Coda: utenti con il calendario da riallineare (qualche secondo dopo l'ultima modifica).
create table public.google_sync_queue (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  due_at timestamptz not null
);
alter table public.google_sync_queue enable row level security;
revoke all on public.google_sync_queue from public, anon, authenticated;

create or replace function public.google_enqueue(u uuid) returns void
language sql volatile security definer set search_path = public as $$
  insert into google_sync_queue (user_id, due_at)
    select u, now() + interval '5 seconds' where exists (select 1 from google_accounts g where g.user_id = u)
  on conflict (user_id) do update set due_at = excluded.due_at;
$$;

create or replace function public.on_appointment_google() returns trigger
language plpgsql security definer set search_path = public as $$
declare r appointments%rowtype;
begin
  foreach r in array array[old, new] loop
    continue when r.id is null;
    perform public.google_enqueue(r.professional_id);
    if r.athlete_id is not null then perform public.google_enqueue(r.athlete_id); end if;
  end loop;
  return null;
end;
$$;
create trigger appointments_google after insert or update or delete on public.appointments
  for each row execute function public.on_appointment_google();

-- Eventi che il calendario Google deve avere, come nel link .ics (calendar_feed): id dell'evento = id
-- dell'appuntamento senza trattini (Google accetta lettere a-v e cifre), ripetizioni con RRULE ed EXDATE
-- nell'ora di Roma, occorrenze spostate come eventi a sé.
create or replace function public.google_events(u uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  with me as (select (role = 'professional' or is_master) as pro from profiles where id = u),
  base as (
    select ap.* from appointments ap, me
    where (case when me.pro then ap.professional_id = u else ap.athlete_id = u and ap.shared end)
      and ap.status = 'scheduled'
  ),
  series as (
    select b.* from base b
    where b.series_id is null
      and (b.starts_at > now() - interval '90 days' or (b.repeat is not null and (b.repeat_until is null or b.repeat_until > current_date - 90)))
  ),
  moved as (
    select b.* from base b where b.series_id in (select id from series)
  )
  select coalesce(jsonb_agg(e), '[]'::jsonb) from (
    select replace(s.id::text, '-', '') as id, coalesce(nullif(s.title, ''), 'Appuntamento') as title,
      s.starts_at as start, s.starts_at + make_interval(mins => s.duration_min) as "end", s.remind_min as remind,
      case when s.repeat is null then null else
        jsonb_build_array('RRULE:FREQ=' || case s.repeat when 'monthly' then 'MONTHLY' else 'WEEKLY' end
          || case when s.repeat = 'biweekly' then ';INTERVAL=2' else '' end
          || case when s.repeat_until is not null then ';UNTIL=' || to_char(s.repeat_until, 'YYYYMMDD') || 'T225959Z' else '' end)
        || coalesce((select jsonb_agg('EXDATE;TZID=Europe/Rome:' || to_char(x.original_start at time zone 'Europe/Rome', 'YYYYMMDD"T"HH24MISS') order by x.original_start)
          from appointments x where x.series_id = s.id), '[]'::jsonb)
      end as recurrence
    from series s
    union all
    select replace(m.id::text, '-', ''), coalesce(nullif(m.title, ''), 'Appuntamento'),
      m.starts_at, m.starts_at + make_interval(mins => m.duration_min), m.remind_min, null
    from moved m
  ) e;
$$;

-- Solo servizio: chi va riallineato adesso (li toglie dalla coda), con quello che serve.
create or replace function public.google_sync_due(lim int default 10)
returns table (user_id uuid, refresh_token text, calendar_id text, events jsonb)
language sql volatile security definer set search_path = public as $$
  with d as (
    delete from google_sync_queue q where q.user_id in (
      select x.user_id from google_sync_queue x where x.due_at <= now() order by x.due_at limit lim)
    returning q.user_id
  )
  select g.user_id, g.refresh_token, g.calendar_id, public.google_events(g.user_id)
  from d join google_accounts g on g.user_id = d.user_id;
$$;

create or replace function public.google_sync_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from google_sync_queue where due_at <= now());
$$;

-- Solo servizio: ritorno da Google. Consuma il codice di avvio e restituisce l'utente (null se scaduto o già usato).
create or replace function public.google_oauth_consume(s text) returns uuid
language sql volatile security definer set search_path = public as $$
  delete from google_oauth_states where state = s and created_at > now() - interval '15 minutes' returning user_id;
$$;

create or replace function public.google_account_save(u uuid, tok text, cal text) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  insert into google_accounts (user_id, refresh_token, calendar_id) values (u, tok, cal)
  on conflict (user_id) do update set refresh_token = excluded.refresh_token, calendar_id = excluded.calendar_id,
    linked_at = now(), last_error = null;
  perform public.google_enqueue(u);
  update google_sync_queue set due_at = now() where user_id = u;
end;
$$;

-- Esito di un riallineamento. 'revocato' = l'utente ha tolto il permesso da Google: il collegamento si chiude.
create or replace function public.google_sync_result(u uuid, err text default null, cal text default null) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if err = 'revocato' then delete from google_accounts where user_id = u; return; end if;
  update google_accounts set last_sync_at = case when err is null then now() else last_sync_at end,
    last_error = left(err, 200), calendar_id = coalesce(cal, calendar_id) where user_id = u;
end;
$$;

revoke all on function public.on_appointment_google() from public, anon, authenticated;
do $$
declare f text;
begin
  foreach f in array array['google_enqueue(uuid)', 'google_events(uuid)', 'google_sync_due(int)', 'google_sync_pending()',
    'google_oauth_consume(text)', 'google_account_save(uuid, text, text)', 'google_sync_result(uuid, text, text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;

-- pg_cron: ogni 10 secondi, solo se c'è qualcuno da riallineare, sveglia "google" con lo stesso gettone di "avvisi".
do $$
declare cmd text := $c$select net.http_post(url := 'https://eizgzpfkumigvfzjaudu.supabase.co/functions/v1/google?azione=sync',
  headers := jsonb_build_object('Content-Type', 'application/json', 'x-avvisi', public.avvisi_token()), body := '{}'::jsonb)
  where public.google_sync_pending()$c$;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  begin perform cron.unschedule('google-sync'); exception when others then null; end;
  begin
    perform cron.schedule('google-sync', '10 seconds', cmd);
  exception when others then
    perform cron.schedule('google-sync', '* * * * *', cmd);
  end;
exception when others then
  raise notice 'Riallineamento Google non programmato: %', sqlerrm;
end $$;
