-- Preferenze delle notifiche (Nave 23/12) e guida al primo accesso.
--  - notification_prefs: categorie spente e fascia «Non disturbare», valide per push e Telegram.
--    Nell'app gli avvisi si vedono sempre tutti: qui si sceglie solo cosa fa suonare il telefono.
--  - app_guides: quali guide ha già visto ogni persona (su qualunque dispositivo).
--  - notify_due restituisce anche destinatario, tipo e quanti avvisi restano da leggere: più messaggi della stessa
--    chat diventano una notifica sola e il numero sull'icona è quello giusto anche con l'app chiusa.

create table public.notification_prefs (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  muted text[] not null default '{}'
    check (muted <@ array['messaggi', 'checkin', 'pasti', 'piani', 'appuntamenti', 'bacheca', 'quote', 'integratori']),
  quiet_on boolean not null default false,
  quiet_from time not null default '22:30',
  quiet_to time not null default '07:00',
  updated_at timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
create policy notification_prefs_read on public.notification_prefs for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_master()));
create policy notification_prefs_insert on public.notification_prefs for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy notification_prefs_update on public.notification_prefs for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
revoke all on public.notification_prefs from anon, authenticated;
grant select, insert, update on public.notification_prefs to authenticated;

create table public.app_guides (
  user_id uuid not null references public.profiles (id) on delete cascade,
  guide text not null check (guide in ('benvenuto', 'notifiche')),
  done_at timestamptz not null default now(),
  primary key (user_id, guide)
);
alter table public.app_guides enable row level security;
create policy app_guides_read on public.app_guides for select to authenticated using (user_id = (select auth.uid()));
create policy app_guides_insert on public.app_guides for insert to authenticated with check (user_id = (select auth.uid()));
revoke all on public.app_guides from anon, authenticated;
grant select, insert on public.app_guides to authenticated;

-- Chi usa già l'app non rifà il benvenuto: al prossimo aggiornamento vede solo la parte sulle notifiche.
insert into public.app_guides (user_id, guide)
  select p.id, 'benvenuto' from public.profiles p join auth.users u on u.id = p.id where u.last_sign_in_at is not null
  on conflict do nothing;

-- ---------------------------------------------------------------- Regole di invio
-- Categoria di un avviso. 'promemoria' e 'sistema' non si spengono da qui: i promemoria hanno il loro interruttore
-- (reminder_settings), gli avvisi della piattaforma arrivano sempre.
create or replace function public.notify_category(kind text, link text default '') returns text
language sql immutable set search_path = public as $$
  select case
    when kind = 'message' then 'messaggi'
    when kind in ('weekly_confirmed', 'checkin_comment') then 'checkin'
    when kind = 'meal_note' then 'pasti'
    when kind = 'program_active' then 'piani'
    when kind = 'appointment' then 'appuntamenti'
    when kind = 'community' then 'bacheca'
    when kind = 'reminder' and link like '/quote%' then 'quote'
    when kind in ('reminder', 'digest') then 'promemoria'
    else 'sistema'
  end;
$$;

-- Quando un avviso può uscire dall'app: null = categoria spenta; dentro la fascia «Non disturbare» aspetta la fine;
-- altrimenti subito. Appuntamenti e promemoria hanno un orario scelto apposta: non aspettano mai. Ore di Roma.
create or replace function public.notify_release(target uuid, kind text, link text, created timestamptz) returns timestamptz
language plpgsql stable security definer set search_path = public as $$
declare p notification_prefs%rowtype; cat text := public.notify_category(kind, link); loc timestamp; hm time; fine timestamp;
begin
  select * into p from notification_prefs where user_id = target;
  if p.user_id is null then return created; end if;
  if cat = any (p.muted) then return null; end if;
  if not p.quiet_on or p.quiet_from = p.quiet_to or cat in ('appuntamenti', 'promemoria') then return created; end if;
  loc := created at time zone 'Europe/Rome';
  hm := loc::time;
  if p.quiet_from < p.quiet_to then
    if hm < p.quiet_from or hm >= p.quiet_to then return created; end if;
    fine := loc::date + p.quiet_to;
  elsif hm >= p.quiet_from then
    fine := loc::date + 1 + p.quiet_to;
  elsif hm < p.quiet_to then
    fine := loc::date + p.quiet_to;
  else
    return created;
  end if;
  return fine at time zone 'Europe/Rome';
end;
$$;

-- Avvisi da mandare adesso. L'ultimo giorno basta: oltre, solo una fascia silenziosa potrebbe trattenerli.
drop function if exists public.notify_due(int);
create function public.notify_due(lim int default 50)
returns table (id uuid, title text, link text, chat_id bigint, group_chat boolean, subs jsonb, recipient uuid, kind text, unread int, badge int)
language sql stable security definer set search_path = public as $$
  with due as (
    select n.*, public.notify_release(n.recipient_id, n.kind, n.link, n.created_at) as at
    from notifications n
    where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '25 hours'
  ), ready as (
    select d.*,
      (select g.chat_id from telegram_groups g join care_links l on l.id = g.care_link_id
        where l.athlete_id = d.recipient_id and l.status = 'active' and g.chat_id is not null and g.confirmed_at <= d.created_at
          and (select count(*) from care_links x where x.athlete_id = d.recipient_id and x.status = 'active') = 1
        limit 1) as gchat
    from due d
    where d.at <= now() and d.at > now() - interval '30 minutes'
    order by d.created_at limit lim
  )
  select r.id, r.title, r.link,
    coalesce(r.gchat,
      (select c.chat_id from connections c where c.user_id = r.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= r.created_at)),
    r.gchat is not null,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = r.recipient_id and s.created_at <= r.created_at), '[]'),
    r.recipient_id, r.kind,
    (select count(*)::int from notifications u where u.recipient_id = r.recipient_id and u.read_at is null and u.created_at <= now()
      and u.kind = r.kind and split_part(u.link, '?', 1) = split_part(r.link, '?', 1)),
    (select count(*)::int from notifications u where u.recipient_id = r.recipient_id and u.read_at is null and u.created_at <= now())
  from ready r
  order by r.created_at;
$$;

create or replace function public.avvisi_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from scheduled_pushes where due_at <= now())
    or exists (select 1 from supplement_pushes p where p.sent_at is null and p.due_at <= now())
    or exists (select 1 from telegram_outbox o where o.sent_at is null and o.due_at <= now())
    or exists (
      select 1 from notifications n
        cross join lateral (select public.notify_release(n.recipient_id, n.kind, n.link, n.created_at) as at) r
      where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '25 hours'
        and r.at <= now() and r.at > now() - interval '30 minutes'
        and (exists (select 1 from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at)
          or exists (select 1 from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)
          or exists (select 1 from telegram_groups g join care_links l on l.id = g.care_link_id
            where l.athlete_id = n.recipient_id and l.status = 'active' and g.chat_id is not null and g.confirmed_at <= n.created_at)));
$$;

-- Integratori all'ora: come prima, ma non per chi li ha spenti.
create or replace function public.supplement_push_due()
returns table (title text, body text, url text, tag text, subs jsonb)
language sql volatile security definer set search_path = public as $$
  with d as (
    update supplement_pushes p set sent_at = now()
    where p.sent_at is null and p.due_at <= now()
    returning p.*
  ), todo as (
    select d.* from d
    where d.due_at > now() - interval '30 minutes'
      and not exists (select 1 from notification_prefs np where np.user_id = d.user_id and 'integratori' = any (np.muted))
      and not exists (select 1 from meal_logs l where l.athlete_id = d.user_id and l.day = d.day
        and l.kind = 'supplement' and l.status = 'done'
        and (l.item_key = d.item_key or l.item_key = regexp_replace(d.item_key, '#[0-9]+$', '')))
  ), g as (
    select user_id, due_at, count(*) as n from todo group by user_id, due_at
  )
  select case when g.n = 1 then 'Integratore da prendere' else g.n || ' integratori da prendere' end,
    'Ore ' || to_char(g.due_at at time zone 'Europe/Rome', 'HH24:MI') || ' · tocca per segnarli',
    '/alimentazione?integratori=1', 'supp-' || extract(epoch from g.due_at)::bigint,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = g.user_id), '[]')
  from g
  where exists (select 1 from push_subscriptions s where s.user_id = g.user_id);
$$;

do $$
declare f text;
begin
  foreach f in array array['notify_category(text, text)', 'notify_release(uuid, text, text, timestamptz)', 'notify_due(int)',
    'avvisi_pending()', 'supplement_push_due()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
