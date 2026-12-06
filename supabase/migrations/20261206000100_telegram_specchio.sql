-- Gruppo Telegram coach-atleta in specchio con la chat dell'app (passo 3, scelta di Nave del 5/12:
-- "messaggi e commenti sì, dati no").
--  - Un messaggio scritto nell'app (chat o testo di un post) arriva nel gruppo confermato, con il nome di chi scrive.
--    Mai il contesto dei post (serie, valori) né altro: solo il testo che la persona ha scritto.
--  - Un messaggio scritto nel gruppo da coach o atleta (riconosciuti dal loro Telegram collegato) entra nella chat dell'app.
--  - Una risposta a un messaggio resta una risposta da entrambe le parti.

alter table public.messages add column if not exists source text not null default 'app' check (source in ('app', 'telegram'));
alter table public.messages add column if not exists telegram_msg bigint;
create index if not exists messages_telegram on public.messages (care_link_id, telegram_msg) where telegram_msg is not null;

-- Dall'app (ruolo authenticated) un messaggio è sempre "app": source e telegram_msg li scrive solo il servizio.
create or replace function public.message_source_guard() returns trigger
language plpgsql set search_path = public as $$
begin
  if current_user in ('authenticated', 'anon') then new.source := 'app'; new.telegram_msg := null; end if;
  return new;
end;
$$;
drop trigger if exists messages_source_guard on public.messages;
create trigger messages_source_guard before insert on public.messages for each row execute function public.message_source_guard();

-- Coda dei messaggi da copiare nel gruppo (i programmati partono alla loro ora).
create table if not exists public.telegram_outbox (
  message_id uuid primary key references public.messages (id) on delete cascade,
  chat_id bigint not null,
  due_at timestamptz not null,
  sent_at timestamptz
);
create index if not exists telegram_outbox_due on public.telegram_outbox (due_at) where sent_at is null;
alter table public.telegram_outbox enable row level security;
revoke all on public.telegram_outbox from public, anon, authenticated;

-- Il gruppo confermato di un percorso (null se non c'è).
create or replace function public.telegram_group_chat(link uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select g.chat_id from telegram_groups g join care_links l on l.id = g.care_link_id
  where g.care_link_id = link and l.status = 'active' and g.chat_id is not null and g.confirmed_at is not null;
$$;

create or replace function public.on_message_telegram() returns trigger
language plpgsql security definer set search_path = public as $$
declare chat bigint;
begin
  if new.source <> 'app' then return new; end if;
  chat := public.telegram_group_chat(new.care_link_id);
  if chat is not null then
    insert into telegram_outbox (message_id, chat_id, due_at) values (new.id, chat, new.created_at) on conflict do nothing;
  end if;
  return new;
end;
$$;
drop trigger if exists messages_telegram on public.messages;
create trigger messages_telegram after insert on public.messages for each row execute function public.on_message_telegram();

-- Solo servizio: messaggi da copiare adesso (li segna come presi). Passata un'ora non si mandano più.
create or replace function public.telegram_outbox_due(lim int default 30)
returns table (message_id uuid, chat_id bigint, sender text, body text, kind text, reply_msg bigint)
language sql volatile security definer set search_path = public as $$
  with d as (
    update telegram_outbox o set sent_at = now()
    where o.message_id in (select x.message_id from telegram_outbox x where x.sent_at is null and x.due_at <= now() order by x.due_at limit lim)
    returning o.*
  )
  select m.id, d.chat_id, coalesce(nullif(p.full_name, ''), 'Utente'), m.body, m.kind, r.telegram_msg
  from d join messages m on m.id = d.message_id
  join profiles p on p.id = m.sender_id
  left join messages r on r.id = m.reply_to
  where d.due_at > now() - interval '1 hour' and m.created_at <= now()
  order by m.created_at;
$$;

create or replace function public.telegram_outbox_done(msg uuid, tg bigint) returns void
language sql volatile security definer set search_path = public as $$
  update messages set telegram_msg = tg where id = msg;
$$;

-- Solo servizio: un messaggio scritto nel gruppo. Esiti: 'ok', 'gruppo' (non collegato o non confermato),
-- 'sconosciuto' (chi scrive non ha collegato il proprio Telegram all'app).
create or replace function public.telegram_group_message(chat bigint, from_user bigint, txt text, tg bigint, reply_tg bigint default null)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare g telegram_groups%rowtype; l care_links%rowtype; who uuid; parent uuid; mid uuid;
begin
  select * into g from telegram_groups where chat_id = chat and confirmed_at is not null;
  if g.care_link_id is null then return 'gruppo'; end if;
  select * into l from care_links where id = g.care_link_id and status = 'active';
  if l.id is null then return 'gruppo'; end if;
  select c.user_id into who from connections c
    where c.kind = 'telegram' and c.chat_id = from_user and c.user_id in (l.athlete_id, l.professional_id) limit 1;
  if who is null then return 'sconosciuto'; end if;
  if length(trim(coalesce(txt, ''))) = 0 then return 'vuoto'; end if;
  if exists (select 1 from messages where care_link_id = l.id and telegram_msg = tg) then return 'ok'; end if;
  if reply_tg is not null then
    select id into parent from messages where care_link_id = l.id and telegram_msg = reply_tg;
  end if;
  insert into messages (care_link_id, sender_id, body, source, telegram_msg, reply_to)
    values (l.id, who, left(txt, 4000), 'telegram', tg, parent) returning id into mid;
  -- Chi riceve è nel gruppo e lo vede già da Telegram: niente secondo avviso Telegram o push per questo messaggio.
  update notifications set pushed_at = now() where kind = 'message' and link = '/messaggi/' || l.id || '?m=' || mid;
  return 'ok';
end;
$$;

-- avvisi_pending (da 20261205000700) più la coda del gruppo.
create or replace function public.avvisi_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from scheduled_pushes where due_at <= now())
    or exists (select 1 from supplement_pushes p where p.sent_at is null and p.due_at <= now())
    or exists (select 1 from telegram_outbox o where o.sent_at is null and o.due_at <= now())
    or exists (
      select 1 from notifications n
      where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes'
        and (exists (select 1 from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at)
          or exists (select 1 from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)
          or exists (select 1 from telegram_groups g join care_links l on l.id = g.care_link_id
            where l.athlete_id = n.recipient_id and l.status = 'active' and g.chat_id is not null and g.confirmed_at <= n.created_at)));
$$;

revoke all on function public.on_message_telegram() from public, anon, authenticated;
revoke all on function public.message_source_guard() from public, anon;
do $$
declare f text;
begin
  foreach f in array array['telegram_group_chat(uuid)', 'telegram_outbox_due(int)', 'telegram_outbox_done(uuid, bigint)',
    'telegram_group_message(bigint, bigint, text, bigint, bigint)', 'avvisi_pending()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
