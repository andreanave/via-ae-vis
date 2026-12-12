-- Messaggi ricorrenti del coach (Nave 11/12): "ogni lunedì mattina il coach manda la richiesta del report",
-- con giorno e ora diversi per ogni atleta (lunedì, domenica, mercoledì...). Partono da soli in chat,
-- con la notifica di sempre. {nome} diventa il soprannome o il primo nome dell'atleta. Ora di Roma.

create table public.recurring_messages (
  id uuid primary key default gen_random_uuid(),
  care_link_id uuid not null references public.care_links (id) on delete cascade,
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null default '' check (length(title) <= 80),
  body text not null check (length(trim(body)) > 0 and length(body) <= 2000),
  weekdays smallint[] not null check (cardinality(weekdays) between 1 and 7 and weekdays <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]), -- 0 = domenica
  send_at time not null default '08:00',
  active boolean not null default true,
  last_sent_on date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recurring_messages_link on public.recurring_messages (care_link_id);
create index recurring_messages_owner on public.recurring_messages (owner_id);
alter table public.recurring_messages enable row level security;

-- Li vede e li gestisce solo il professionista della conversazione (l'atleta riceve i messaggi, non le regole).
create or replace function public.is_link_professional(link uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from care_links l where l.id = link and l.professional_id = auth.uid() and l.status = 'active');
$$;
revoke execute on function public.is_link_professional(uuid) from public, anon;
grant execute on function public.is_link_professional(uuid) to authenticated;

create policy recurring_messages_read on public.recurring_messages for select to authenticated
  using (owner_id = auth.uid() or public.is_master());
create policy recurring_messages_insert on public.recurring_messages for insert to authenticated
  with check (owner_id = auth.uid() and public.is_link_professional(care_link_id));
create policy recurring_messages_update on public.recurring_messages for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid() and public.is_link_professional(care_link_id));
create policy recurring_messages_delete on public.recurring_messages for delete to authenticated
  using (owner_id = auth.uid());
grant select, insert, delete on public.recurring_messages to authenticated;
grant update (title, body, weekdays, send_at, active, updated_at) on public.recurring_messages to authenticated;

-- Nome con cui chiamare l'atleta: soprannome, altrimenti il primo nome senza titoli (come callName in src/lib/format.js).
create or replace function public.call_name(who uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(nickname), ''),
    split_part(btrim(regexp_replace(coalesce(full_name, ''), '^((dott|dr|prof|ing|avv|sig)(\.?ssa|ra)?\.?\s+)+', '', 'i')), ' ', 1))
  from profiles where id = who;
$$;
revoke all on function public.call_name(uuid) from public, anon, authenticated;

-- Ogni 5 minuti (pg_cron): manda i messaggi arrivati all'ora, una volta al giorno per regola.
-- Se il giro salta per più di un'ora, quel giorno non si recupera (meglio nessun messaggio che uno a mezzanotte).
create or replace function public.recurring_run(at_time timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  local timestamp := at_time at time zone 'Europe/Rome';
  today date := local::date;
  n int := 0;
  r record;
begin
  for r in
    select m.id, m.care_link_id, m.owner_id, m.body, l.athlete_id
    from recurring_messages m
    join care_links l on l.id = m.care_link_id and l.status = 'active' and l.professional_id = m.owner_id
    where m.active
      and extract(dow from local)::smallint = any (m.weekdays)
      and (m.last_sent_on is null or m.last_sent_on < today)
      and local::time >= m.send_at and local::time < m.send_at + interval '1 hour'
    for update of m skip locked
  loop
    update recurring_messages set last_sent_on = today where id = r.id;
    insert into messages (care_link_id, sender_id, body, created_at)
      values (r.care_link_id, r.owner_id,
        left(regexp_replace(replace(r.body, '{nome}', coalesce(call_name(r.athlete_id), '')), ' ([,.!?])', '\1', 'g'), 4000), at_time);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.recurring_run(timestamptz) from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('messaggi-ricorrenti'); exception when others then null; end;
    perform cron.schedule('messaggi-ricorrenti', '*/5 * * * *', 'select public.recurring_run()');
  end if;
exception when others then
  raise notice 'Messaggi ricorrenti non attivati: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------- Richieste con «Fatto» (Nave 11/12, settimo giro)
-- Un messaggio del coach può essere una richiesta (foto, misure, video, report): l'atleta tocca «Fatto»
-- e il coach vede chi ha risposto. Anche i messaggi ricorrenti possono partire come richiesta.
alter table public.messages add column is_request boolean not null default false;
alter table public.messages add column done_at timestamptz;
alter table public.recurring_messages add column as_request boolean not null default false;
grant update (as_request) on public.recurring_messages to authenticated;
-- La segna chi la riceve (la regola messages_mark_read vale già solo per il destinatario).
grant update (done_at) on public.messages to authenticated;
create index messages_open_requests on public.messages (care_link_id) where is_request and done_at is null;

-- Solo il professionista della conversazione manda richieste; «Fatto» vale solo sulle richieste e porta l'ora vera.
create or replace function public.message_request_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.done_at := null;
    if new.is_request and (new.kind <> 'chat' or not exists (
      select 1 from care_links l where l.id = new.care_link_id and l.professional_id = new.sender_id)) then
      raise exception 'only the professional sends requests';
    end if;
    return new;
  end if;
  if new.done_at is distinct from old.done_at then
    if not old.is_request then raise exception 'not a request'; end if;
    if new.done_at is not null then new.done_at := now(); end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.message_request_check() from public, anon, authenticated;
create trigger messages_request_check before insert or update on public.messages for each row execute function public.message_request_check();

-- Il coach riceve l'avviso quando l'atleta segna «Fatto».
create or replace function public.on_request_done() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.done_at is null and new.done_at is not null then
    insert into notifications (recipient_id, kind, title, body, link)
    values (new.sender_id, 'message', coalesce(call_name((select athlete_id from care_links where id = new.care_link_id)), 'Atleta') || ' · fatto',
      left(new.body, 200), '/messaggi/' || new.care_link_id || '?m=' || new.id);
  end if;
  return new;
end;
$$;
revoke execute on function public.on_request_done() from public, anon, authenticated;
create trigger messages_request_done after update of done_at on public.messages for each row execute function public.on_request_done();

-- I ricorrenti partono come richiesta se il coach l'ha scelto.
create or replace function public.recurring_run(at_time timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  local timestamp := at_time at time zone 'Europe/Rome';
  today date := local::date;
  n int := 0;
  r record;
begin
  for r in
    select m.id, m.care_link_id, m.owner_id, m.body, m.as_request, l.athlete_id
    from recurring_messages m
    join care_links l on l.id = m.care_link_id and l.status = 'active' and l.professional_id = m.owner_id
    where m.active
      and extract(dow from local)::smallint = any (m.weekdays)
      and (m.last_sent_on is null or m.last_sent_on < today)
      and local::time >= m.send_at and local::time < m.send_at + interval '1 hour'
    for update of m skip locked
  loop
    update recurring_messages set last_sent_on = today where id = r.id;
    insert into messages (care_link_id, sender_id, body, created_at, is_request)
      values (r.care_link_id, r.owner_id,
        left(regexp_replace(replace(r.body, '{nome}', coalesce(call_name(r.athlete_id), '')), ' ([,.!?])', '\1', 'g'), 4000), at_time, r.as_request);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.recurring_run(timestamptz) from public, anon, authenticated;
