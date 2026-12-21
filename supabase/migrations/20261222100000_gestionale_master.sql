-- Gestionale del super amministratore (Nave 21/12), prima dei circa 20 atleti veri di gennaio.
-- 1. Attività vera delle persone (non l'ultimo accesso con password, che resta fermo per settimane).
-- 2. Inviti per conto di un coach e inviti dei coach già dentro uno studio.
-- 3. Sospendere e riattivare un account.
-- 4. Registro delle operazioni del master, compreso «Vedi come».
-- 5. Avvisi della piattaforma a tutti (manutenzioni, novità).
-- 6. Spazio usato e lavori programmati.
-- Ogni funzione controlla is_master(): per chiunque altro risponde "forbidden".

-- ---------------------------------------------------------------- 1. Attività
-- Solo date e conteggi: nessun valore dei check-in, dei pasti o delle sedute.
create or replace function public.master_activity()
returns table (user_id uuid, last_seen timestamptz, last_checkin date, last_workout date, last_meal date,
  last_message timestamptz, active_days_14 int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query
    select p.id,
      greatest(u.last_sign_in_at, (select max(s.updated_at) from auth.sessions s where s.user_id = p.id)),
      (select max(d.day) from daily_entries d where d.athlete_id = p.id and d.day <= current_date + 1),
      (select max(w.performed_on) from workout_logs w where w.athlete_id = p.id and w.status = 'done'),
      (select max(m.day) from meal_logs m where m.athlete_id = p.id and m.day <= current_date + 1),
      (select max(g.created_at) from messages g where g.sender_id = p.id and g.created_at <= now()),
      (select count(distinct x.day)::int from (
        select d.day from daily_entries d where d.athlete_id = p.id
        union all select m.day from meal_logs m where m.athlete_id = p.id
        union all select w.performed_on from workout_logs w where w.athlete_id = p.id and w.status = 'done'
      ) x where x.day > current_date - 14 and x.day <= current_date)
    from profiles p left join auth.users u on u.id = p.id;
end;
$$;

-- ---------------------------------------------------------------- 4. Registro
create table public.master_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  action text not null check (length(action) between 1 and 40),
  -- Senza chiave esterna: la riga resta anche se la persona viene eliminata, con il nome di allora.
  target_id uuid,
  target_name text not null default '',
  detail jsonb not null default '{}'
);
create index master_log_at on public.master_log (at desc);
alter table public.master_log enable row level security;
revoke all on public.master_log from public, anon, authenticated;
grant select on public.master_log to authenticated;
create policy master_log_read on public.master_log for select to authenticated using ((select public.is_master()));

create or replace function public.master_log_add(act text, target uuid, name text, info jsonb default '{}') returns void
language sql security definer set search_path = public as $$
  insert into master_log (action, target_id, target_name, detail) values (act, target, coalesce(name, ''), coalesce(info, '{}'));
$$;

-- Le modifiche si registrano nel database, così vale per qualunque schermata le faccia. Solo quando agisce il master.
create or replace function public.master_log_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  who text;
  coach text;
begin
  if auth.uid() is null or not public.is_master() then return null; end if;
  if tg_table_name = 'profiles' then
    if new.id = auth.uid() then return null; end if;
    if new.role is distinct from old.role then perform master_log_add('role', new.id, new.full_name, jsonb_build_object('to', new.role)); end if;
    if new.full_name is distinct from old.full_name then perform master_log_add('rename', new.id, new.full_name, jsonb_build_object('from', old.full_name)); end if;
  elsif tg_table_name = 'care_links' then
    select full_name into who from profiles where id = new.athlete_id;
    select full_name into coach from profiles where id = new.professional_id;
    if tg_op = 'INSERT' or (old.status <> 'active' and new.status = 'active') then
      perform master_log_add('link', new.athlete_id, who, jsonb_build_object('coach', coach, 'modules', new.modules));
    elsif old.status = 'active' and new.status <> 'active' then
      perform master_log_add('unlink', new.athlete_id, who, jsonb_build_object('coach', coach));
    elsif new.modules is distinct from old.modules then
      perform master_log_add('modules', new.athlete_id, who, jsonb_build_object('coach', coach, 'modules', new.modules));
    end if;
  elsif tg_table_name = 'invites' then
    if tg_op = 'INSERT' then
      perform master_log_add('invite', null, coalesce(nullif(new.full_name, ''), new.email), jsonb_build_object('kind', new.kind));
    elsif tg_op = 'DELETE' then
      perform master_log_add('invite_remove', null, coalesce(nullif(old.full_name, ''), old.email), jsonb_build_object('kind', old.kind));
    elsif new.expires_at > old.expires_at and new.accepted_at is null then
      perform master_log_add('invite_renew', null, coalesce(nullif(new.full_name, ''), new.email), jsonb_build_object('kind', new.kind));
    end if;
  elsif tg_table_name = 'studios' then
    if tg_op = 'INSERT' then perform master_log_add('studio_new', new.id, new.name);
    elsif tg_op = 'DELETE' then perform master_log_add('studio_remove', old.id, old.name);
    else perform master_log_add('studio_edit', new.id, new.name); end if;
  elsif tg_table_name = 'studio_members' then
    -- Eliminando uno studio i membri spariscono da soli: basta la riga dello studio.
    if tg_op = 'DELETE' then
      if exists (select 1 from studios where id = old.studio_id) then
        perform master_log_add('member_remove', old.profile_id, (select full_name from profiles where id = old.profile_id),
          jsonb_build_object('studio', (select name from studios where id = old.studio_id)));
      end if;
    else
      perform master_log_add('member_add', new.profile_id, (select full_name from profiles where id = new.profile_id),
        jsonb_build_object('studio', (select name from studios where id = new.studio_id), 'role', new.role));
    end if;
  end if;
  return null;
end;
$$;
create trigger master_log_profiles after update of role, full_name on public.profiles for each row execute function public.master_log_trigger();
create trigger master_log_links after insert or update on public.care_links for each row execute function public.master_log_trigger();
create trigger master_log_invites after insert or update or delete on public.invites for each row execute function public.master_log_trigger();
create trigger master_log_studios after insert or update or delete on public.studios for each row execute function public.master_log_trigger();
create trigger master_log_members after insert or update or delete on public.studio_members for each row execute function public.master_log_trigger();

-- «Vedi come» apre i dati di una persona: resta scritto quando e di chi.
create or replace function public.master_view_as(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  perform master_log_add('view_as', p.id, p.full_name, jsonb_build_object('role', p.role)) from profiles p where p.id = target;
end;
$$;

-- ---------------------------------------------------------------- 2. Inviti
-- Il master invita un atleta per conto di un coach (il rapporto nasce con quel coach) o un coach dentro uno studio.
-- Se c'è già un invito aperto uguale lo rinnova e restituisce lo stesso link, senza doppioni.
-- with_demo: al coach nuovo si crea anche un atleta di prova quando accetta (vedi la migrazione dell'atleta di prova).
alter table public.invites add column if not exists with_demo boolean not null default false;

create or replace function public.master_invite(p_kind text, p_email text, p_name text, p_coach uuid default null,
  p_modules text[] default array['training', 'checkin'], p_studio uuid default null, p_demo boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  mail text := lower(trim(coalesce(p_email, '')));
  who uuid;
  studio uuid := p_studio;
  tok uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email'; end if;
  if p_kind = 'athlete' then
    if not exists (select 1 from profiles where id = p_coach and role = 'professional') then raise exception 'not_professional'; end if;
    if coalesce(array_length(p_modules, 1), 0) = 0 then raise exception 'no_modules'; end if;
    if exists (select 1 from auth.users u join care_links l on l.athlete_id = u.id
               where lower(u.email) = mail and l.professional_id = p_coach and l.status = 'active') then raise exception 'already_linked'; end if;
    who := p_coach;
    studio := coalesce(studio, (select studio_id from studio_members where profile_id = p_coach order by role desc limit 1));
  elsif p_kind = 'professional' then
    if exists (select 1 from auth.users u join profiles p on p.id = u.id
               where lower(u.email) = mail and p.role = 'professional') then raise exception 'already_professional'; end if;
    who := auth.uid();
  else
    raise exception 'invalid_kind';
  end if;
  update invites set expires_at = now() + interval '7 days', full_name = coalesce(nullif(trim(p_name), ''), full_name),
      modules = coalesce(p_modules, modules), studio_id = studio,
      with_demo = p_demo and p_kind = 'professional'
    where id = (select id from invites where lower(email) = mail and kind = p_kind and invited_by = who and accepted_at is null
                order by created_at desc limit 1)
    returning token into tok;
  if tok is null then
    insert into invites (email, full_name, invited_by, kind, modules, studio_id, with_demo)
    values (mail, trim(coalesce(p_name, '')), who, p_kind, coalesce(p_modules, array['training', 'checkin']), studio, p_demo and p_kind = 'professional')
    returning token into tok;
  end if;
  return tok;
end;
$$;

-- Accettazione: come prima, più l'ingresso nello studio per i coach invitati dentro uno studio.
create or replace function public.accept_invite(invite_token uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv invites%rowtype;
  link_id uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into inv from invites where token = invite_token for update;
  if not found then raise exception 'invite_not_found'; end if;
  if inv.accepted_at is not null then raise exception 'invite_already_used'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired'; end if;
  if lower(inv.email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'invite_email_mismatch'; end if;

  if inv.kind = 'professional' then
    update profiles set role = 'professional' where id = auth.uid();
    if inv.studio_id is not null then
      insert into studio_members (studio_id, profile_id, role) values (inv.studio_id, auth.uid(), 'member') on conflict do nothing;
    end if;
    if inv.with_demo then perform demo_athlete_build(auth.uid()); end if;
  else
    insert into care_links (athlete_id, professional_id, studio_id, modules)
    values (auth.uid(), inv.invited_by, inv.studio_id, inv.modules)
    on conflict (athlete_id, professional_id)
      do update set status = 'active', ended_at = null, modules = excluded.modules
    returning id into link_id;
  end if;

  update invites set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  update profiles set full_name = inv.full_name where id = auth.uid() and full_name = '' and inv.full_name <> '';
  return link_id;
end;
$$;

-- ---------------------------------------------------------------- 3. Sospensione
-- Non cancella niente: la persona non entra più, le sessioni aperte si chiudono (al massimo entro un'ora,
-- la durata del permesso già rilasciato; l'app la ferma subito alla prima apertura) e non riceve avvisi.
alter table public.profiles add column if not exists suspended_at timestamptz;
-- Atleta di prova di un coach nuovo: dati finti, non riceve avvisi e non può entrare.
alter table public.profiles add column if not exists is_demo boolean not null default false;

create or replace function public.master_suspend(target uuid, suspend boolean, reason text default '') returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  p profiles%rowtype;
  t timestamptz := case when suspend then now() end;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into p from profiles where id = target for update;
  if not found then raise exception 'person_not_found'; end if;
  if p.is_master then raise exception 'master_locked'; end if;
  if (p.suspended_at is not null) = suspend then return p.suspended_at; end if;
  update profiles set suspended_at = t where id = target;
  -- Cento anni e non "infinity": il servizio di accesso di Supabase non sa leggere una data infinita.
  update auth.users set banned_until = case when suspend then now() + interval '100 years' end where id = target;
  if suspend then delete from auth.sessions where user_id = target; end if;
  perform master_log_add(case when suspend then 'suspend' else 'unsuspend' end, target, p.full_name,
    case when coalesce(trim(reason), '') = '' then '{}'::jsonb else jsonb_build_object('reason', left(trim(reason), 300)) end);
  return t;
end;
$$;

-- Chiude tutte le sessioni di una persona (telefono perso, password condivisa): deve rientrare con la password.
create or replace function public.master_sign_out(target uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if target = auth.uid() then raise exception 'master_locked'; end if;
  delete from auth.sessions where user_id = target;
  get diagnostics n = row_count;
  perform master_log_add('sign_out', target, (select full_name from profiles where id = target), jsonb_build_object('sessions', n));
  return n;
end;
$$;

-- Le notifiche di chi è sospeso restano nell'app ma non partono verso push e Telegram.
create or replace function public.notifications_suspended() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from profiles where id = new.recipient_id and suspended_at is not null) then new.pushed_at := now(); end if;
  return new;
end;
$$;
create trigger notifications_suspended before insert on public.notifications
  for each row execute function public.notifications_suspended();

-- ---------------------------------------------------------------- 5. Avvisi della piattaforma
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'weekly_confirmed', 'checkin_comment', 'program_active', 'meal_note', 'appointment',
    'community', 'reminder', 'digest', 'notice'));

create table public.platform_notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) between 1 and 80),
  body text not null check (length(trim(body)) between 1 and 1000),
  audience text not null check (audience in ('all', 'athlete', 'professional')),
  recipients int not null default 0,
  created_at timestamptz not null default now()
);
alter table public.platform_notices enable row level security;
revoke all on public.platform_notices from public, anon, authenticated;
grant select on public.platform_notices to authenticated;
create policy platform_notices_read on public.platform_notices for select to authenticated using ((select public.is_master()));

create or replace function public.master_notice(p_title text, p_body text, p_audience text) returns int
language plpgsql security definer set search_path = public as $$
declare
  nid uuid;
  n int;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  insert into platform_notices (title, body, audience) values (trim(p_title), trim(p_body), p_audience) returning id into nid;
  insert into notifications (recipient_id, kind, title, body, link)
    select id, 'notice', trim(p_title), trim(p_body), '/notifiche?avviso=' || nid
    from profiles where not is_master and not is_demo and suspended_at is null and (p_audience = 'all' or role = p_audience);
  get diagnostics n = row_count;
  update platform_notices set recipients = n where id = nid;
  perform master_log_add('notice', null, trim(p_title), jsonb_build_object('audience', p_audience, 'recipients', n));
  return n;
end;
$$;

create or replace function public.master_notices()
returns table (id uuid, title text, body text, audience text, recipients int, reads int, created_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query
    select p.id, p.title, p.body, p.audience, p.recipients,
      (select count(*)::int from notifications n where n.kind = 'notice' and n.link = '/notifiche?avviso=' || p.id and n.read_at is not null),
      p.created_at
    from platform_notices p order by p.created_at desc limit 50;
end;
$$;

-- ---------------------------------------------------------------- 6. Spazio e lavori programmati
create or replace function public.master_usage() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  files jsonb := '[]';
  jobs jsonb := '[]';
  logs bigint := 0;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  begin
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('bucket', bucket_id, 'files', n, 'bytes', b) order by b desc), '[]')
      from (select bucket_id, count(*) n, coalesce(sum((metadata ->> 'size')::bigint), 0) b from storage.objects group by 1) x $q$ into files;
  exception when others then files := '[]';
  end;
  begin
    execute $q$ select coalesce(jsonb_agg(jsonb_build_object('name', j.jobname, 'schedule', j.schedule, 'active', j.active,
        'last_status', r.status, 'last_end', r.end_time) order by j.jobname), '[]')
      from cron.job j left join lateral (select d.status, d.end_time from cron.job_run_details d
        where d.jobid = j.jobid order by d.runid desc limit 1) r on true $q$ into jobs;
    execute $q$ select pg_total_relation_size('cron.job_run_details') $q$ into logs;
  exception when others then null;
  end;
  return jsonb_build_object('db_bytes', pg_database_size(current_database()), 'log_bytes', logs, 'files', files, 'jobs', jobs);
end;
$$;

-- ---------------------------------------------------------------- Permessi
do $$
declare f text;
begin
  foreach f in array array['master_activity()', 'master_view_as(uuid)', 'master_invite(text, text, text, uuid, text[], uuid, boolean)',
    'master_suspend(uuid, boolean, text)', 'master_sign_out(uuid)', 'master_notice(text, text, text)', 'master_notices()', 'master_usage()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['master_log_add(text, uuid, text, jsonb)', 'master_log_trigger()', 'notifications_suspended()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
