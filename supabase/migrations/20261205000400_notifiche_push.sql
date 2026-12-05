-- Notifiche push della web app (anche su Apple Watch, che ripete le notifiche dell'iPhone).
-- Un'iscrizione per dispositivo; l'edge function "avvisi" manda gli avvisi nuovi su push e Telegram
-- e la fine del recupero programmata dalla seduta, così arriva anche con il telefono bloccato.

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  endpoint text not null unique check (endpoint like 'https://%' and length(endpoint) <= 1000),
  p256dh text not null check (length(p256dh) between 60 and 120),
  auth text not null check (length(auth) between 16 and 40),
  user_agent text not null default '',
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);
create index push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
create policy push_own_read on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy push_own_delete on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
grant select (id, user_id, endpoint, user_agent, created_at, last_ok_at) on public.push_subscriptions to authenticated;
grant delete on public.push_subscriptions to authenticated;

-- Iscrive questo dispositivo (se era di un altro account, ora è di chi è entrato).
create or replace function public.push_subscribe(ep text, key text, secret text, ua text default '') returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
    values (auth.uid(), ep, key, secret, left(coalesce(ua, ''), 200))
  on conflict (endpoint) do update set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
    user_agent = excluded.user_agent, created_at = now();
end;
$$;
revoke all on function public.push_subscribe(text, text, text, text) from public, anon;
grant execute on function public.push_subscribe(text, text, text, text) to authenticated;

-- Fine del recupero: una sola per utente, la riscrive ogni +15/-15 e la toglie "Salta" o la fine in primo piano.
create table public.scheduled_pushes (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  due_at timestamptz not null,
  title text not null,
  body text not null default '',
  url text not null default '/',
  tag text not null default 'rest'
);
alter table public.scheduled_pushes enable row level security;

create or replace function public.rest_push_schedule(due timestamptz, t text, b text default '', u text default '/') returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if due < now() - interval '10 seconds' or due > now() + interval '1 hour' then raise exception 'Orario non valido'; end if;
  insert into scheduled_pushes (user_id, due_at, title, body, url) values (auth.uid(), due, left(t, 80), left(coalesce(b, ''), 160), left(coalesce(u, '/'), 200))
    on conflict (user_id) do update set due_at = excluded.due_at, title = excluded.title, body = excluded.body, url = excluded.url;
end;
$$;
create or replace function public.rest_push_cancel() returns void
language sql volatile security definer set search_path = public as $$
  delete from scheduled_pushes where user_id = auth.uid();
$$;
revoke all on function public.rest_push_schedule(timestamptz, text, text, text) from public, anon;
revoke all on function public.rest_push_cancel() from public, anon;
grant execute on function public.rest_push_schedule(timestamptz, text, text, text) to authenticated;
grant execute on function public.rest_push_cancel() to authenticated;

-- ---------------------------------------------------------------- Solo servizio (edge function "avvisi")
create index notifications_to_push on public.notifications (created_at) where pushed_at is null and read_at is null;

-- C'è qualcosa da mandare? (lo chiede pg_cron prima di svegliare l'edge function)
create or replace function public.avvisi_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from scheduled_pushes where due_at <= now())
    or exists (
      select 1 from notifications n
      where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes'
        and (exists (select 1 from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at)
          or exists (select 1 from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)));
$$;

-- Avvisi da mandare, con la chat Telegram (se c'è) e i dispositivi iscritti. Solo titolo e link.
create or replace function public.notify_due(lim int default 50)
returns table (id uuid, title text, link text, chat_id bigint, subs jsonb)
language sql stable security definer set search_path = public as $$
  select n.id, n.title, n.link,
    (select c.chat_id from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at),
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at), '[]')
  from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes'
  order by n.created_at limit lim;
$$;

-- Fine recupero arrivata: le toglie dalla coda e restituisce cosa mandare.
create or replace function public.rest_push_due()
returns table (title text, body text, url text, tag text, subs jsonb)
language sql volatile security definer set search_path = public as $$
  with d as (delete from scheduled_pushes where due_at <= now() returning *)
  select d.title, d.body, d.url, d.tag,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = d.user_id), '[]')
  from d;
$$;

create or replace function public.push_result(ok text[], gone text[]) returns void
language sql volatile security definer set search_path = public as $$
  update push_subscriptions set last_ok_at = now() where endpoint = any(ok);
  delete from push_subscriptions where endpoint = any(gone);
$$;

-- Le funzioni di servizio non si chiamano dal browser.
do $$
declare f text;
begin
  foreach f in array array['avvisi_pending()', 'notify_due(int)', 'rest_push_due()', 'push_result(text[], text[])'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;

-- pg_cron: ogni 10 secondi controlla nel database se c'è qualcosa da mandare e solo allora sveglia "avvisi".
-- Se la versione di pg_cron non accetta i secondi, ogni minuto. Il vecchio invio "telegram-invia" si spegne.
do $$
declare cmd text := $c$select net.http_post(url := 'https://eizgzpfkumigvfzjaudu.supabase.co/functions/v1/avvisi?azione=invia',
  headers := '{"Content-Type": "application/json"}'::jsonb, body := '{}'::jsonb) where public.avvisi_pending()$c$;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  begin perform cron.unschedule('telegram-invia'); exception when others then null; end;
  begin
    perform cron.schedule('avvisi-invia', '10 seconds', cmd);
  exception when others then
    perform cron.schedule('avvisi-invia', '* * * * *', cmd);
  end;
exception when others then
  raise notice 'Invio avvisi programmato non attivato: %', sqlerrm;
end $$;
