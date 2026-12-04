-- Chat (vocali del 30/11 e del 4/12): "come Telegram, però con dei post".
-- 1. Risposta che cita un messaggio (reply_to), sempre della stessa conversazione.
-- 2. Post: messaggi con un argomento (es. un esercizio con le serie fatte) a cui si risponde in un filo.
-- 3. La notifica porta direttamente al messaggio (?m=id), mantenendo una sola notifica per conversazione.

alter table public.messages add column reply_to uuid references public.messages (id) on delete set null;
alter table public.messages add column kind text not null default 'chat' check (kind in ('chat', 'post'));
-- Contesto di un post: { "type": "exercise", "exercise": "...", "session": "...", "day": "YYYY-MM-DD", "sets": "80×8 · 80×7" }
alter table public.messages add column context jsonb check (context is null or (jsonb_typeof(context) = 'object' and length(context::text) <= 2000));
create index messages_reply on public.messages (reply_to) where reply_to is not null;

create or replace function public.message_reply_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.reply_to is not null and not exists (
    select 1 from messages m where m.id = new.reply_to and m.care_link_id = new.care_link_id
  ) then
    raise exception 'reply_to must belong to the same conversation';
  end if;
  if new.kind = 'post' and new.reply_to is not null then
    raise exception 'a post cannot be a reply';
  end if;
  return new;
end;
$$;
create trigger messages_reply_check before insert on public.messages for each row execute function public.message_reply_check();

-- Come la versione dei messaggi programmati (20261129000100), con il titolo dei post e il link al messaggio.
create or replace function public.on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare l care_links%rowtype; sender_name text; recipient uuid; title text;
begin
  select * into l from care_links where id = new.care_link_id;
  recipient := case when new.sender_id = l.athlete_id then l.professional_id else l.athlete_id end;
  select coalesce(nullif(full_name, ''), 'Nuovo messaggio') into sender_name from profiles where id = new.sender_id;
  title := case when new.kind = 'post' then sender_name || ' · nuovo post' else sender_name end;
  -- Una sola notifica non letta per conversazione: un messaggio immediato sostituisce le precedenti già visibili.
  if new.created_at <= now() then
    delete from notifications where recipient_id = recipient and kind = 'message' and read_at is null
      and (link = '/messaggi/' || new.care_link_id or link like '/messaggi/' || new.care_link_id || '?%')
      and created_at <= now();
  end if;
  insert into notifications (recipient_id, kind, title, body, link, created_at)
    values (recipient, 'message', title, left(new.body, 200), '/messaggi/' || new.care_link_id || '?m=' || new.id, new.created_at);
  return new;
end;
$$;

-- Annullando un programmato si toglie anche la sua notifica.
create or replace function public.on_message_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where kind = 'message'
    and (link = '/messaggi/' || old.care_link_id or link = '/messaggi/' || old.care_link_id || '?m=' || old.id)
    and created_at = old.created_at and recipient_id <> old.sender_id;
  return old;
end;
$$;

revoke execute on function public.message_reply_check(), public.on_message(), public.on_message_cancel() from public, anon, authenticated;
