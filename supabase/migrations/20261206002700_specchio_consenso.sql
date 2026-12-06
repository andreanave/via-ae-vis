-- Gruppo Telegram in specchio con la chat (revisione 6/12):
--  - la copia dei messaggi parte solo con un consenso esplicito dell'atleta, legato a quel gruppo (chat_id):
--    se il gruppo cambia, il consenso va ridato;
--  - al momento dell'invio si ricontrolla tutto (percorso attivo, gruppo confermato, stesso gruppo, consenso):
--    quello che nel frattempo non vale più non parte.

alter table public.telegram_groups add column if not exists mirror_chat bigint;
alter table public.telegram_groups add column if not exists mirror_ok_at timestamptz;
grant select (mirror_ok_at) on public.telegram_groups to authenticated;

-- Supergruppo: stesso gruppo con un nuovo id, il consenso resta.
create or replace function public.telegram_group_migrate(old_chat bigint, new_chat bigint) returns void
language sql volatile security definer set search_path = public as $$
  update telegram_groups set chat_id = new_chat,
    mirror_chat = case when mirror_chat = old_chat then new_chat else mirror_chat end
  where chat_id = old_chat;
$$;

-- L'atleta del percorso dà o toglie il consenso alla copia della chat nel gruppo.
create or replace function public.telegram_group_mirror(link uuid, ok boolean) returns void
language plpgsql volatile security definer set search_path = public as $$
begin
  update telegram_groups g
    set mirror_chat = case when ok then g.chat_id end, mirror_ok_at = case when ok then now() end
    where g.care_link_id = link and g.chat_id is not null
      and exists (select 1 from care_links l where l.id = link and l.athlete_id = auth.uid() and l.status = 'active');
  if not found then raise exception 'Gruppo non trovato'; end if;
  if not ok then
    delete from telegram_outbox o using messages m where m.id = o.message_id and m.care_link_id = link and o.sent_at is null;
  end if;
end;
$$;
revoke all on function public.telegram_group_mirror(uuid, boolean) from public, anon;
grant execute on function public.telegram_group_mirror(uuid, boolean) to authenticated;

-- Il gruppo del percorso, solo se confermato dal coach e con il consenso dell'atleta per quel gruppo.
create or replace function public.telegram_group_chat(link uuid) returns bigint
language sql stable security definer set search_path = public as $$
  select g.chat_id from telegram_groups g join care_links l on l.id = g.care_link_id
  where g.care_link_id = link and l.status = 'active' and g.chat_id is not null and g.confirmed_at is not null
    and g.mirror_ok_at is not null and g.mirror_chat = g.chat_id;
$$;

-- Coda: si ricontrolla il gruppo al momento dell'invio.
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
    and public.telegram_group_chat(m.care_link_id) = d.chat_id
  order by m.created_at;
$$;

-- Gruppo -> app: stesse condizioni.
create or replace function public.telegram_group_message(chat bigint, from_user bigint, txt text, tg bigint, reply_tg bigint default null)
returns text
language plpgsql volatile security definer set search_path = public as $$
declare g telegram_groups%rowtype; l care_links%rowtype; who uuid; parent uuid; mid uuid;
begin
  select * into g from telegram_groups where chat_id = chat and confirmed_at is not null;
  if g.care_link_id is null or public.telegram_group_chat(g.care_link_id) is distinct from chat then return 'gruppo'; end if;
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
  update notifications set pushed_at = now() where kind = 'message' and link = '/messaggi/' || l.id || '?m=' || mid;
  return 'ok';
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['telegram_group_chat(uuid)', 'telegram_outbox_due(int)', 'telegram_group_migrate(bigint, bigint)',
    'telegram_group_message(bigint, bigint, text, bigint, bigint)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
