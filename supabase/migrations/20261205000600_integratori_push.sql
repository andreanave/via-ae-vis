-- Integratori all'ora giusta con una notifica push (al posto del promemoria nella home).
-- Gli orari li calcola l'app dal piano alimentare (src/lib/dayPlan.js) e li manda qui per i prossimi 7 giorni;
-- pg_cron li manda all'ora, saltando quelli già segnati come presi nel diario (meal_logs).
-- Nella push solo un titolo generico e l'orario: i nomi degli integratori restano nell'app.

create table public.supplement_pushes (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  due_at timestamptz not null,
  item_key text not null check (length(item_key) between 1 and 200),
  sent_at timestamptz,
  unique (user_id, day, item_key)
);
create index supplement_pushes_due on public.supplement_pushes (due_at) where sent_at is null;
alter table public.supplement_pushes enable row level security;
create policy supplement_pushes_read on public.supplement_pushes for select to authenticated using (user_id = auth.uid());
grant select on public.supplement_pushes to authenticated;

-- L'app riscrive gli orari futuri non ancora mandati: items = [{"day":"2026-12-06","key":"Omega 3","due":"...Z"}].
create or replace function public.supplement_push_sync(items jsonb) returns int
language plpgsql volatile security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'Accesso richiesto'; end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) > 100 then raise exception 'Elenco non valido'; end if;
  delete from supplement_pushes where user_id = auth.uid() and sent_at is null and due_at > now();
  insert into supplement_pushes (user_id, day, due_at, item_key)
    select auth.uid(), (i->>'day')::date, (i->>'due')::timestamptz, left(i->>'key', 200)
    from jsonb_array_elements(items) i
    where (i->>'due')::timestamptz > now() and (i->>'due')::timestamptz < now() + interval '8 days'
      and length(coalesce(i->>'key', '')) > 0
  on conflict (user_id, day, item_key) do update set due_at = excluded.due_at
    where supplement_pushes.sent_at is null;
  get diagnostics n = row_count;
  -- Righe vecchie: non servono più.
  delete from supplement_pushes where user_id = auth.uid() and due_at < now() - interval '2 days';
  return n;
end;
$$;
revoke all on function public.supplement_push_sync(jsonb) from public, anon;
grant execute on function public.supplement_push_sync(jsonb) to authenticated;

-- Solo servizio: integratori arrivati all'ora, raggruppati per utente e orario, senza quelli già presi.
-- Passata mezz'ora non si mandano più. Le righe vengono segnate come mandate.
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
      and not exists (select 1 from meal_logs l where l.athlete_id = d.user_id and l.day = d.day
        and l.kind = 'supplement' and l.item_key = d.item_key and l.status = 'done')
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

-- avvisi_pending (da 20261205000500) più gli integratori arrivati all'ora.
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
            where l.athlete_id = n.recipient_id and l.status = 'active' and g.chat_id is not null and g.linked_at <= n.created_at)));
$$;

do $$
declare f text;
begin
  foreach f in array array['supplement_push_due()', 'avvisi_pending()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
