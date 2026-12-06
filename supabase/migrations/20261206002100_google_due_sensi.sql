-- Google Calendar nei due sensi e riprova dopo un errore (revisione ChatGPT del 6/12).
-- * google_events dà anche quando è cambiato l'appuntamento (upd), se è del coach (own) e le eccezioni di una serie (exc):
--   l'edge function decide chi ha l'ultima parola (supabase/functions/_shared/googlePlan.js).
-- * google_apply riporta nell'agenda spostamenti e annullamenti fatti dal coach su Google; l'avviso all'atleta
--   è quello solito dell'agenda (uno per modifica, solo se l'appuntamento è condiviso).
-- * La coda non perde più il lavoro: il prelievo "presta" la riga per 10 minuti, il successo la toglie, un errore
--   la riprogramma con attese crescenti (1, 2, 4... fino a 60 minuti, poi si smette dopo 24 tentativi).
--   Se nel frattempo arriva una modifica nuova, la riga resta e si riparte subito.

alter table public.google_accounts add column fail_count int not null default 0;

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
      end as recurrence,
      s.updated_at as upd, s.professional_id = u as own,
      case when s.repeat is null then null else
        (select jsonb_agg(x.original_start order by x.original_start) from appointments x where x.series_id = s.id) end as exc
    from series s
    union all
    select replace(m.id::text, '-', ''), coalesce(nullif(m.title, ''), 'Appuntamento'),
      m.starts_at, m.starts_at + make_interval(mins => m.duration_min), m.remind_min, null,
      m.updated_at, m.professional_id = u, null
    from moved m
  ) e;
$$;

-- Solo servizio: le modifiche fatte su Google dal coach. Valgono solo se l'appuntamento è suo e non è stato
-- cambiato nell'app dopo la modifica su Google (gupd). Restituisce quante modifiche ha applicato.
create or replace function public.google_apply(u uuid, changes jsonb) returns int
language plpgsql volatile security definer set search_path = public as $$
declare c jsonb; a appointments; n int := 0; k int; v_start timestamptz; v_len int;
begin
  for c in select * from jsonb_array_elements(coalesce(changes, '[]'::jsonb)) loop
    select * into a from appointments
      where id = (c->>'id')::uuid and professional_id = u and status = 'scheduled'
        and updated_at < coalesce((c->>'gupd')::timestamptz, 'infinity');
    continue when not found;
    v_start := (c->>'start')::timestamptz;
    v_len := greatest(5, least(720, round(extract(epoch from ((c->>'end')::timestamptz - v_start)) / 60)::int));
    case c->>'action'
      when 'cancel' then
        update appointments set status = 'cancelled' where id = a.id;
      when 'move' then
        continue when v_start is null;
        update appointments set starts_at = v_start, duration_min = v_len
          where id = a.id and (starts_at <> v_start or duration_min <> v_len);
      when 'cancel_one', 'move_one' then
        continue when a.repeat is null or (c->>'original_start') is null;
        insert into appointments (professional_id, athlete_id, title, starts_at, duration_min, remind_min, shared, notes,
            series_id, original_start, status)
          values (a.professional_id, a.athlete_id, a.title,
            coalesce(v_start, (c->>'original_start')::timestamptz),
            case when c->>'action' = 'move_one' then v_len else a.duration_min end,
            a.remind_min, a.shared, a.notes, a.id, (c->>'original_start')::timestamptz,
            case when c->>'action' = 'cancel_one' then 'cancelled' else 'scheduled' end)
          on conflict do nothing;
      else continue;
    end case;
    get diagnostics k = row_count;
    n := n + k;
  end loop;
  return n;
end;
$$;

-- Prelievo: la riga resta in coda "prestata" per 10 minuti (se la function si interrompe, si riprova da sola).
drop function public.google_sync_due(int);
create function public.google_sync_due(lim int default 10)
returns table (user_id uuid, refresh_token text, calendar_id text, events jsonb, lease timestamptz)
language sql volatile security definer set search_path = public as $$
  with orphan as (
    delete from google_sync_queue q where not exists (select 1 from google_accounts g where g.user_id = q.user_id)
  ),
  d as (
    update google_sync_queue q set due_at = now() + interval '10 minutes'
    where q.user_id in (select x.user_id from google_sync_queue x where x.due_at <= now() order by x.due_at limit lim)
    returning q.user_id, q.due_at
  )
  select g.user_id, g.refresh_token, g.calendar_id, public.google_events(g.user_id), d.due_at
  from d join google_accounts g on g.user_id = d.user_id;
$$;

-- Esito. Successo: la riga si toglie solo se nessuno l'ha cambiata nel frattempo. Errore: si riprova più tardi.
-- 'revocato' = l'utente ha tolto il permesso da Google: il collegamento si chiude.
drop function public.google_sync_result(uuid, text, text);
create function public.google_sync_result(u uuid, err text default null, cal text default null, lease timestamptz default null)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare fails int;
begin
  if err = 'revocato' then
    delete from google_accounts where user_id = u;
    delete from google_sync_queue where user_id = u;
    return;
  end if;
  update google_accounts set last_sync_at = case when err is null then now() else last_sync_at end,
    last_error = left(err, 200), calendar_id = coalesce(cal, calendar_id),
    fail_count = case when err is null then 0 else fail_count + 1 end
  where user_id = u returning fail_count into fails;
  if err is null then
    delete from google_sync_queue q where q.user_id = u and (q.due_at = lease or (lease is null and q.due_at > now() + interval '1 minute'));
  elsif fails > 24 then
    delete from google_sync_queue q where q.user_id = u and (q.due_at = lease or lease is null);
  else
    update google_sync_queue q set due_at = now() + make_interval(mins => least(60, power(2, greatest(fails, 1) - 1)::int))
    where q.user_id = u and (q.due_at = lease or (lease is null and q.due_at > now() + interval '1 minute'));
  end if;
end;
$$;

revoke all on function public.google_apply(uuid, jsonb), public.google_sync_due(int),
  public.google_sync_result(uuid, text, text, timestamptz), public.google_events(uuid) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.google_apply(uuid, jsonb), public.google_sync_due(int),
      public.google_sync_result(uuid, text, text, timestamptz), public.google_events(uuid) to service_role;
  end if;
end $$;
