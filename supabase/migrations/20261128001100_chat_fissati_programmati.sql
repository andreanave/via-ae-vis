-- Chat: messaggi fissati in alto e messaggi programmati (Bibbia, chat coach-atleta).

-- ---------------------------------------------------------------- Messaggi programmati
-- Un messaggio programmato è un messaggio con created_at nel futuro: chi lo riceve lo vede (e ne riceve
-- la notifica) solo da quell'ora. Nessuno può retrodatare un messaggio; si programma al massimo a 60 giorni.
create or replace function public.message_time() returns trigger
language plpgsql set search_path = public as $$
begin
  -- Vale per chi scrive dall'app; i dati di prova caricati dal server tengono le proprie date.
  if current_user not in ('authenticated', 'anon') then return new; end if;
  if new.created_at is null or new.created_at < now() then
    new.created_at := now();
  elsif new.created_at > now() + interval '60 days' then
    raise exception 'Un messaggio si può programmare al massimo a 60 giorni.';
  end if;
  return new;
end;
$$;
create trigger messages_time before insert on public.messages for each row execute function public.message_time();

drop policy messages_read on public.messages;
create policy messages_read on public.messages for select to authenticated
  using ((public.link_party(care_link_id) and (sender_id = auth.uid() or created_at <= now())) or public.is_master());

-- Chi l'ha scritto può annullare un messaggio programmato finché non è partito.
create policy messages_cancel_scheduled on public.messages for delete to authenticated
  using (sender_id = auth.uid() and created_at > now());
grant delete on public.messages to authenticated;

-- Le notifiche nascono con l'ora del messaggio: una notifica "futura" resta nascosta fino ad allora.
drop policy notifications_read on public.notifications;
create policy notifications_read on public.notifications for select to authenticated
  using ((recipient_id = auth.uid() and created_at <= now()) or public.is_master());

create or replace function public.on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare l care_links%rowtype; sender_name text; recipient uuid;
begin
  select * into l from care_links where id = new.care_link_id;
  recipient := case when new.sender_id = l.athlete_id then l.professional_id else l.athlete_id end;
  select coalesce(nullif(full_name, ''), 'Nuovo messaggio') into sender_name from profiles where id = new.sender_id;
  -- Una sola notifica non letta per conversazione: un messaggio immediato sostituisce le precedenti già visibili.
  if new.created_at <= now() then
    delete from notifications where recipient_id = recipient and kind = 'message' and read_at is null
      and link = '/messaggi/' || new.care_link_id and created_at <= now();
  end if;
  insert into notifications (recipient_id, kind, title, body, link, created_at)
    values (recipient, 'message', sender_name, left(new.body, 200), '/messaggi/' || new.care_link_id, new.created_at);
  return new;
end;
$$;

-- Annullando un programmato si toglie anche la sua notifica.
create or replace function public.on_message_cancel() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  delete from notifications where kind = 'message' and link = '/messaggi/' || old.care_link_id
    and created_at = old.created_at and recipient_id <> old.sender_id;
  return old;
end;
$$;
create trigger messages_cancel after delete on public.messages for each row execute function public.on_message_cancel();

-- ---------------------------------------------------------------- Messaggi fissati
alter table public.messages add column pinned_at timestamptz;
alter table public.messages add column pinned_by uuid references public.profiles (id) on delete set null;

-- Le due parti della chat (non il master in assistenza) fissano o tolgono un messaggio già visibile.
create or replace function public.pin_message(msg uuid, pin boolean) returns void
language plpgsql security definer set search_path = public as $$
declare m messages%rowtype;
begin
  select * into m from messages where id = msg;
  if m.id is null or not public.link_party(m.care_link_id) or m.created_at > now() then
    raise exception 'Messaggio non trovato.';
  end if;
  update messages set pinned_at = case when pin then now() end, pinned_by = case when pin then auth.uid() end where id = msg;
end;
$$;
revoke execute on function public.pin_message(uuid, boolean) from public, anon;
grant execute on function public.pin_message(uuid, boolean) to authenticated;

revoke execute on function public.on_message_cancel(), public.message_time() from public, anon, authenticated;
