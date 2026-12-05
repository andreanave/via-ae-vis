-- Gruppi Telegram coach-atleta (passo 1): il coach aggiunge il bot al gruppo che ha con l'atleta e lo collega
-- con un codice dall'app. Gli avvisi dell'atleta arrivano nel gruppo (al posto della chat privata dell'atleta).
-- Solo titolo e link, come per gli altri canali.

create table public.telegram_groups (
  care_link_id uuid primary key references public.care_links (id) on delete cascade,
  chat_id bigint unique,
  title text not null default '',
  pair_code text unique,
  pair_expires timestamptz,
  linked_at timestamptz
);
alter table public.telegram_groups enable row level security;
-- Le due parti del collegamento vedono se c'è un gruppo; codici e id della chat restano al servizio.
create policy telegram_groups_read on public.telegram_groups for select to authenticated
  using (public.link_party(care_link_id) or public.is_master());
create policy telegram_groups_delete on public.telegram_groups for delete to authenticated
  using (exists (select 1 from public.care_links l where l.id = care_link_id and l.professional_id = auth.uid()));
grant select (care_link_id, title, linked_at, pair_expires) on public.telegram_groups to authenticated;
grant delete on public.telegram_groups to authenticated;

-- Codice per collegare il gruppo: solo il professionista del collegamento, vale 30 minuti.
create or replace function public.telegram_group_code(link uuid) returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
begin
  if not exists (select 1 from care_links l where l.id = link and l.professional_id = auth.uid() and l.status = 'active') then
    raise exception 'Solo il coach dell''atleta può collegare il gruppo';
  end if;
  insert into telegram_groups (care_link_id, pair_code, pair_expires) values (link, c, now() + interval '30 minutes')
    on conflict (care_link_id) do update set pair_code = excluded.pair_code, pair_expires = excluded.pair_expires;
  return c;
end;
$$;
revoke all on function public.telegram_group_code(uuid) from public, anon;
grant execute on function public.telegram_group_code(uuid) to authenticated;

-- ---------------------------------------------------------------- Solo servizio (edge function "telegram")
-- /collega CODICE nel gruppo. Vale solo se chi lo scrive è il coach di quel collegamento e ha già collegato
-- il proprio Telegram all'app (in privato la chat ha lo stesso id dell'utente Telegram).
-- Esiti: 'ok:<nome atleta>', 'codice' (sbagliato o scaduto), 'coach' (non è il coach giusto).
create or replace function public.telegram_group_link(code text, chat bigint, chat_title text, from_user bigint) returns text
language plpgsql volatile security definer set search_path = public as $$
declare g telegram_groups%rowtype; l care_links%rowtype;
begin
  select * into g from telegram_groups where pair_code = upper(trim(code)) and pair_expires > now();
  if g.care_link_id is null then return 'codice'; end if;
  select * into l from care_links where id = g.care_link_id;
  if not exists (select 1 from connections c where c.user_id = l.professional_id and c.kind = 'telegram' and c.chat_id = from_user) then
    return 'coach';
  end if;
  -- Un gruppo appartiene a un solo atleta: se era collegato ad altri, passa a questo.
  update telegram_groups set chat_id = null, linked_at = null where chat_id = chat and care_link_id <> g.care_link_id;
  update telegram_groups set chat_id = chat, title = left(coalesce(chat_title, ''), 120), linked_at = now(), pair_code = null, pair_expires = null
    where care_link_id = g.care_link_id;
  return 'ok:' || (select coalesce(nullif(full_name, ''), 'atleta') from profiles where id = l.athlete_id);
end;
$$;

-- Bot tolto dal gruppo, /scollega del coach o gruppo diventato supergruppo (nuovo id).
create or replace function public.telegram_group_unlink(chat bigint) returns int
language sql volatile security definer set search_path = public as $$
  with d as (delete from telegram_groups where chat_id = chat returning 1) select count(*)::int from d;
$$;
create or replace function public.telegram_group_migrate(old_chat bigint, new_chat bigint) returns void
language sql volatile security definer set search_path = public as $$
  update telegram_groups set chat_id = new_chat where chat_id = old_chat;
$$;
-- Chi può usare /scollega in un gruppo: il coach di quel gruppo.
create or replace function public.telegram_group_is_coach(chat bigint, from_user bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from telegram_groups g join care_links l on l.id = g.care_link_id
    join connections c on c.user_id = l.professional_id and c.kind = 'telegram' and c.chat_id = from_user
    where g.chat_id = chat);
$$;

-- Avvisi da mandare: per l'atleta con un gruppo collegato, il gruppo prende il posto della sua chat privata.
create or replace function public.notify_due(lim int default 50)
returns table (id uuid, title text, link text, chat_id bigint, subs jsonb)
language sql stable security definer set search_path = public as $$
  select n.id, n.title, n.link,
    coalesce(
      (select g.chat_id from telegram_groups g join care_links l on l.id = g.care_link_id
        where l.athlete_id = n.recipient_id and l.status = 'active' and g.chat_id is not null and g.linked_at <= n.created_at
        order by g.linked_at desc limit 1),
      (select c.chat_id from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)),
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at), '[]')
  from notifications n
  where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes'
  order by n.created_at limit lim;
$$;

create or replace function public.avvisi_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from scheduled_pushes where due_at <= now())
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
  foreach f in array array['telegram_group_link(text, bigint, text, bigint)', 'telegram_group_unlink(bigint)',
    'telegram_group_migrate(bigint, bigint)', 'telegram_group_is_coach(bigint, bigint)', 'notify_due(int)', 'avvisi_pending()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
