-- Integratori divisi (revisione ChatGPT del 6/12): una dose già presa intera (riga "Creatina") vale anche per le
-- sue parti ("Creatina#1", "#2"...) se l'atleta la divide dopo. Niente promemoria push per le parti già coperte.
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
revoke all on function public.supplement_push_due() from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.supplement_push_due() to service_role;
  end if;
end $$;
