-- Strumenti del coach (Nave 11/12).
-- 1. Comunicato: un messaggio del coach a tutti i suoi atleti (o a quelli che sceglie), che arriva nella chat
--    privata di ognuno segnato come «Comunicato» e, se il coach vuole, fissato in alto. Pensato per diventare
--    poi una notifica prioritaria: per questo il comunicato ha una riga sua (announcements).
-- 2. Cambi di scheda e alimentazione: un registro di quando è partita una dieta nuova, una scheda nuova o la
--    scheda attiva ha cambiato esercizi, per i segni sui grafici del coach. Lo scrivono solo i trigger.

-- ---------------------------------------------------------------- 1. Comunicati
create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (length(trim(body)) > 0 and length(body) <= 4000),
  pinned boolean not null default true,
  created_at timestamptz not null default now()
);
create index announcements_by_coach on public.announcements (professional_id, created_at desc);
alter table public.announcements enable row level security;
-- Li legge chi li ha scritti (e il master in sola lettura); si creano solo con send_announcement.
create policy announcements_read on public.announcements for select to authenticated
  using (professional_id = auth.uid() or public.is_master());
grant select on public.announcements to authenticated;

alter table public.messages add column if not exists announcement_id uuid references public.announcements (id) on delete set null;
create index if not exists messages_announcement on public.messages (announcement_id) where announcement_id is not null;

do $$
declare c text;
begin
  for c in select conname from pg_constraint
    where conrelid = 'public.messages'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%''post''%'
  loop
    execute format('alter table public.messages drop constraint %I', c);
  end loop;
end;
$$;
alter table public.messages add constraint messages_kind_check check (kind in ('chat', 'post', 'announcement'));

-- Un messaggio «Comunicato» lo manda solo il coach di quel percorso, legato a un suo comunicato.
create or replace function public.message_announcement_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'announcement' or new.announcement_id is not null then
    if new.kind <> 'announcement' or new.announcement_id is null or new.reply_to is not null or not exists (
      select 1 from announcements a join care_links l on l.professional_id = a.professional_id
      where a.id = new.announcement_id and a.professional_id = new.sender_id and l.id = new.care_link_id
    ) then
      raise exception 'Comunicato non valido.';
    end if;
  end if;
  return new;
end;
$$;
create trigger messages_announcement_check before insert on public.messages
  for each row execute function public.message_announcement_check();

-- Manda il comunicato: a tutti gli atleti attivi del coach, oppure solo ai percorsi scelti (links).
-- Restituisce quanti atleti lo ricevono.
create or replace function public.send_announcement(body text, links uuid[] default null, pin boolean default true)
returns int
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); a uuid; n int := 0; l record; clean text := trim(coalesce(body, ''));
begin
  if me is null or not exists (select 1 from profiles where id = me and role = 'professional') then
    raise exception 'Solo un coach può mandare un comunicato.';
  end if;
  if clean = '' then raise exception 'Il comunicato è vuoto.'; end if;
  if links is not null and exists (
    select 1 from unnest(links) x(id)
    where not exists (select 1 from care_links c where c.id = x.id and c.professional_id = me and c.status = 'active')
  ) then
    raise exception 'Uno degli atleti scelti non è tra quelli che segui.';
  end if;
  insert into announcements (professional_id, body, pinned) values (me, clean, coalesce(pin, true)) returning id into a;
  for l in select id from care_links
    where professional_id = me and status = 'active' and (links is null or id = any (links))
  loop
    insert into messages (care_link_id, sender_id, body, kind, announcement_id, pinned_at, pinned_by)
      values (l.id, me, clean, 'announcement', a, case when pin then now() end, case when pin then me end);
    n := n + 1;
  end loop;
  if n = 0 then raise exception 'Nessun atleta a cui mandarlo.'; end if;
  return n;
end;
$$;
revoke all on function public.send_announcement(text, uuid[], boolean) from public, anon;
grant execute on function public.send_announcement(text, uuid[], boolean) to authenticated;

-- Come la versione dei post (20261204000200): il comunicato ha il suo titolo nella notifica.
create or replace function public.on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare l care_links%rowtype; sender_name text; recipient uuid; title text;
begin
  select * into l from care_links where id = new.care_link_id;
  recipient := case when new.sender_id = l.athlete_id then l.professional_id else l.athlete_id end;
  select coalesce(nullif(full_name, ''), 'Nuovo messaggio') into sender_name from profiles where id = new.sender_id;
  title := case new.kind when 'post' then sender_name || ' · nuovo post'
    when 'announcement' then 'Comunicato di ' || sender_name else sender_name end;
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
revoke execute on function public.on_message(), public.message_announcement_check() from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. Cambi di scheda e alimentazione
create table public.plan_changes (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  area text not null check (area in ('training', 'nutrition')),
  -- new = scheda o dieta nuova; exercises = la scheda attiva ha cambiato esercizi.
  kind text not null check (kind in ('new', 'exercises')),
  ref_id uuid not null,
  title text not null default '',
  changed_on date not null,
  created_at timestamptz not null default now(),
  unique (ref_id, kind, changed_on)
);
create index plan_changes_athlete on public.plan_changes (athlete_id, changed_on);
alter table public.plan_changes enable row level security;
-- L'atleta vede i propri; il coach solo l'area che segue (scheda o alimentazione); il master tutto.
create policy plan_changes_read on public.plan_changes for select to authenticated
  using (athlete_id = auth.uid() or public.is_master() or public.is_professional_of(athlete_id, area));
grant select on public.plan_changes to authenticated;

create or replace function public.rome_today() returns date
language sql stable set search_path = public as $$ select (now() at time zone 'Europe/Rome')::date; $$;

-- Una scheda diventa attiva: segno «Scheda nuova».
create or replace function public.on_program_change_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    insert into plan_changes (athlete_id, area, kind, ref_id, title, changed_on)
      values (new.athlete_id, 'training', 'new', new.id, new.name, public.rome_today())
      on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger programs_change_log after insert or update on public.programs
  for each row execute function public.on_program_change_log();

-- La scheda attiva cambia esercizi: uno solo al giorno. Contano esercizi aggiunti, tolti, sostituiti o spostati
-- in un'altra seduta, e sedute tolte; serie, ripetizioni, carichi, note e ordine no (stessa regola della PR #181).
create or replace function public.log_program_exercises(program uuid) returns void
language sql security definer set search_path = public as $$
  insert into plan_changes (athlete_id, area, kind, ref_id, title, changed_on)
    select p.athlete_id, 'training', 'exercises', p.id, p.name, public.rome_today()
    from programs p where p.id = program and p.status = 'active'
      -- Il giorno in cui è partita la scheda nuova basta il segno della scheda.
      and not exists (select 1 from plan_changes c where c.ref_id = p.id and c.kind = 'new' and c.changed_on = public.rome_today())
  on conflict do nothing;
$$;
revoke all on function public.log_program_exercises(uuid) from public, anon, authenticated;

create or replace function public.on_session_exercise_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid;
begin
  if tg_op = 'UPDATE' then
    if new.session_id is not distinct from old.session_id
       and coalesce(new.exercise_id::text, lower(trim(new.name))) is not distinct from coalesce(old.exercise_id::text, lower(trim(old.name))) then
      return null;
    end if;
  end if;
  for pid in select distinct program_id from program_sessions
    where id in (case when tg_op = 'DELETE' then old.session_id else new.session_id end, case when tg_op = 'UPDATE' then old.session_id end)
  loop
    perform public.log_program_exercises(pid);
  end loop;
  return null;
end;
$$;
create trigger session_exercises_change_log after insert or update or delete on public.session_exercises
  for each row execute function public.on_session_exercise_log();

create or replace function public.on_program_session_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform public.log_program_exercises(old.program_id);
  return null;
end;
$$;
create trigger program_sessions_change_log after delete on public.program_sessions
  for each row execute function public.on_program_session_log();

-- Un piano alimentare diventa attivo: segno «Dieta nuova» dal giorno in cui vale.
create or replace function public.on_nutrition_change_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    insert into plan_changes (athlete_id, area, kind, ref_id, title, changed_on)
      values (new.athlete_id, 'nutrition', 'new', new.id, new.title || ' v' || new.version, coalesce(new.valid_from, public.rome_today()))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
create trigger nutrition_plans_change_log after insert or update on public.nutrition_plans
  for each row execute function public.on_nutrition_change_log();

revoke execute on function public.on_program_change_log(), public.on_session_exercise_log(), public.on_program_session_log(),
  public.on_nutrition_change_log() from public, anon, authenticated;

-- Storico già presente: schede e diete partite finora (gli esercizi cambiati prima di oggi non si possono ricostruire).
insert into public.plan_changes (athlete_id, area, kind, ref_id, title, changed_on)
  select athlete_id, 'training', 'new', id, name, starts_on from public.programs where status <> 'draft'
  on conflict do nothing;
insert into public.plan_changes (athlete_id, area, kind, ref_id, title, changed_on)
  select athlete_id, 'nutrition', 'new', id, title || ' v' || version, coalesce(valid_from, activated_at::date, created_at::date)
  from public.nutrition_plans where status <> 'draft'
  on conflict do nothing;

-- ---------------------------------------------------------------- 3. Gruppi di atleti (Nave 11/12)
-- Gruppi del coach (es. «Gara di marzo», «Solo dieta») per filtrare l'elenco e mandare un comunicato solo a loro.
-- Sono del coach: l'atleta non li vede e non sa in quali gruppi è.
create table public.athlete_groups (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  created_at timestamptz not null default now()
);
create unique index athlete_groups_name on public.athlete_groups (professional_id, lower(trim(name)));
create table public.athlete_group_members (
  group_id uuid not null references public.athlete_groups (id) on delete cascade,
  care_link_id uuid not null references public.care_links (id) on delete cascade,
  primary key (group_id, care_link_id)
);
create index athlete_group_members_link on public.athlete_group_members (care_link_id);
alter table public.athlete_groups enable row level security;
alter table public.athlete_group_members enable row level security;

create policy athlete_groups_own on public.athlete_groups for all to authenticated
  using (professional_id = auth.uid()) with check (professional_id = auth.uid());
create policy athlete_groups_master on public.athlete_groups for select to authenticated using (public.is_master());
-- Nel gruppo entrano solo atleti seguiti da chi possiede il gruppo.
create policy athlete_group_members_own on public.athlete_group_members for all to authenticated
  using (exists (select 1 from athlete_groups g where g.id = group_id and g.professional_id = auth.uid()))
  with check (
    exists (select 1 from athlete_groups g where g.id = group_id and g.professional_id = auth.uid())
    and exists (select 1 from care_links l where l.id = care_link_id and l.professional_id = auth.uid())
  );
create policy athlete_group_members_master on public.athlete_group_members for select to authenticated using (public.is_master());
grant select, insert, update, delete on public.athlete_groups, public.athlete_group_members to authenticated;
