-- Poteri del super amministratore su persone e studi (Nave 23/12: «poteri su utenti e studi nel caso ci fosse
-- anomalie da sistemare o verificare»).
-- 1. Controlli: cerca le incoerenze tra accessi, rapporti e studi, e sistema quelle che hanno una sola soluzione.
-- 2. Verifica di una persona: accesso, sessioni, dispositivi e quante registrazioni ha.
-- 3. Registrazioni: spostare un giorno sbagliato, riaprire un settimanale, chiudere una seduta rimasta aperta.
-- 4. Due account della stessa persona: l'accesso passa a quello con lo storico.
-- 5. Studi: sospendere uno studio, spostare un coach con i suoi atleti, invitare il titolare.
-- Ogni funzione controlla is_master() e lascia una riga nel registro. Niente viene cancellato dallo storico degli atleti.
-- Dei dati degli atleti escono solo giorni, stati e conteggi: mai i valori.

alter table public.studios add column if not exists suspended_at timestamptz;
-- Chi è stato fermato insieme al suo studio: alla riattivazione tornano solo loro, non chi era già sospeso per altro.
alter table public.profiles add column if not exists suspended_studio uuid references public.studios (id) on delete set null;
create index if not exists profiles_suspended_studio_idx on public.profiles (suspended_studio) where suspended_studio is not null;
alter table public.invites add column if not exists studio_role text not null default 'member' check (studio_role in ('owner', 'member'));

-- Il titolare può cambiare il marchio dello studio, non la sospensione.
create or replace function public.studios_suspension_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() and new.suspended_at is distinct from old.suspended_at then
    raise exception 'forbidden';
  end if;
  return new;
end;
$$;
create trigger studios_suspension_guard before update on public.studios
  for each row execute function public.studios_suspension_guard();

-- La sospensione ha la sua riga nel registro: non deve comparire anche come «Studio modificato».
drop trigger if exists master_log_studios on public.studios;
create trigger master_log_studios after insert or delete or
  update of name, brand_name, tagline, accent, logo_light_url, logo_dark_url, icon_url on public.studios
  for each row execute function public.master_log_trigger();

-- ---------------------------------------------------------------- 1. Controlli
create or replace function public.master_checks()
returns table (kind text, person uuid, studio uuid, ref uuid, info jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;

  -- Accesso senza profilo: la persona entra e non trova niente.
  return query select 'no_profile'::text, null::uuid, null::uuid, u.id, jsonb_build_object('email', u.email)
    from auth.users u where not exists (select 1 from profiles p where p.id = u.id);
  -- Registrata ma con l'e-mail mai confermata: non riesce a entrare.
  return query select 'email_unconfirmed'::text, p.id, null::uuid, null::uuid, jsonb_build_object('since', u.created_at)
    from profiles p join auth.users u on u.id = p.id
    where not p.is_demo and u.email_confirmed_at is null and u.created_at < now() - interval '1 day';
  -- Password provvisoria data e mai cambiata.
  return query select 'temp_password'::text, p.id, null::uuid, null::uuid, jsonb_build_object('since', x.at)
    from profiles p join auth.users u on u.id = p.id
    join lateral (select max(m.at) as at from master_log m where m.action = 'temp_password' and m.target_id = p.id) x on true
    where u.raw_user_meta_data ->> 'must_change_password' = 'true' and x.at < now() - interval '3 days';
  -- Il blocco dell'accesso e lo stato scritto nell'app non dicono la stessa cosa.
  return query select 'ban_mismatch'::text, p.id, null::uuid, null::uuid, jsonb_build_object('suspended', p.suspended_at is not null)
    from profiles p join auth.users u on u.id = p.id
    where not p.is_demo and not p.is_master and (p.suspended_at is not null) <> (coalesce(u.banned_until, now()) > now());
  -- Rapporto attivo con una persona che non ha più quel ruolo.
  return query select 'link_role'::text, case when c.role <> 'professional' then c.id else a.id end, null::uuid, l.id,
      jsonb_build_object('coach', c.full_name, 'athlete', a.full_name, 'wrong', case when c.role <> 'professional' then 'coach' else 'athlete' end)
    from care_links l join profiles a on a.id = l.athlete_id join profiles c on c.id = l.professional_id
    where l.status = 'active' and (c.role <> 'professional' or a.role <> 'athlete');
  -- Nel rapporto è scritto uno studio di cui il coach non fa parte: l'atleta vede il marchio sbagliato.
  return query select 'link_studio'::text, l.athlete_id, l.studio_id, l.id, jsonb_build_object(
      'coach', (select c.full_name from profiles c where c.id = l.professional_id),
      'now', (select coalesce(s.brand_name, s.name) from studios s where s.id = l.studio_id),
      'right', (select coalesce(s.brand_name, s.name) from studios s where s.id = studio_of(l.professional_id)))
    from care_links l
    where l.status = 'active' and l.studio_id is not null
      and not exists (select 1 from studio_members m where m.studio_id = l.studio_id and m.profile_id = l.professional_id);
  return query select 'many_studios'::text, m.profile_id, null::uuid, null::uuid,
      jsonb_build_object('studios', jsonb_agg(coalesce(s.brand_name, s.name) order by s.name))
    from studio_members m join studios s on s.id = m.studio_id join profiles p on p.id = m.profile_id
    where p.role = 'professional' and not p.is_master group by m.profile_id having count(*) > 1;
  -- Atleta ancora iscritto a uno studio dove non lo segue più nessuno: vede quel marchio e quella community.
  return query select 'old_studio'::text, m.profile_id, m.studio_id, null::uuid, jsonb_build_object('now', coalesce(s.brand_name, s.name))
    from studio_members m join studios s on s.id = m.studio_id join profiles p on p.id = m.profile_id
    where p.role = 'athlete'
      and exists (select 1 from care_links l where l.athlete_id = p.id and l.status = 'active' and l.studio_id is not null)
      and not exists (select 1 from care_links l where l.athlete_id = p.id and l.status = 'active' and l.studio_id = m.studio_id);
  return query select 'no_owner'::text, null::uuid, s.id, null::uuid,
      jsonb_build_object('members', (select count(*) from studio_members m join profiles p on p.id = m.profile_id where m.studio_id = s.id and p.role = 'professional'))
    from studios s
    where not exists (select 1 from studio_members m where m.studio_id = s.id and m.role = 'owner')
      and not exists (select 1 from invites i where i.studio_id = s.id and i.studio_role = 'owner' and i.accepted_at is null and i.expires_at > now());
  -- Atleti attivi con il coach sospeso: nessuno li segue.
  return query select 'coach_suspended'::text, c.id, null::uuid, null::uuid, jsonb_build_object('athletes', count(*))
    from care_links l join profiles c on c.id = l.professional_id join profiles a on a.id = l.athlete_id
    where l.status = 'active' and c.suspended_at is not null and a.suspended_at is null and not a.is_demo
    group by c.id;
  -- Stesso nome e stesso ruolo due volte: forse la persona si è registrata di nuovo.
  return query select 'duplicate'::text, b.id, null::uuid, a.id, jsonb_build_object('name', b.full_name)
    from profiles a join profiles b on a.role = b.role and a.id <> b.id and (a.created_at, a.id) < (b.created_at, b.id)
      and lower(regexp_replace(trim(a.full_name), '\s+', ' ', 'g')) = lower(regexp_replace(trim(b.full_name), '\s+', ' ', 'g'))
    where trim(a.full_name) <> '' and not a.is_demo and not b.is_demo and not a.is_master and not b.is_master
      and a.suspended_at is null and b.suspended_at is null;
  -- Invito ancora aperto per chi è già dentro.
  return query select 'invite_done'::text, u.id, null::uuid, i.id, jsonb_build_object('email', i.email)
    from invites i join auth.users u on lower(u.email) = lower(i.email) join profiles p on p.id = u.id
    where i.accepted_at is null and case when i.kind = 'professional' then p.role = 'professional'
      else exists (select 1 from care_links l where l.athlete_id = u.id and l.professional_id = i.invited_by and l.status = 'active') end;
  -- Registrazioni nel futuro: di solito il telefono aveva la data sbagliata.
  return query select 'future'::text, x.athlete_id, null::uuid, null::uuid, jsonb_build_object('count', count(*), 'day', min(x.day))
    from (select d.athlete_id, d.day from daily_entries d where d.day > current_date + 1
      union all select w.athlete_id, w.performed_on from workout_logs w where w.performed_on > current_date + 1 and w.status = 'done') x
    group by x.athlete_id;
  return query select 'workout_open'::text, w.athlete_id, null::uuid, null::uuid, jsonb_build_object('count', count(*), 'day', min(w.performed_on))
    from workout_logs w where w.status = 'in_progress' and w.performed_on < current_date - 2 group by w.athlete_id;
  -- Dispositivi iscritti alle notifiche che non rispondono più da un mese.
  return query select 'push_dead'::text, s.user_id, null::uuid, null::uuid, jsonb_build_object('count', count(*))
    from push_subscriptions s where coalesce(s.last_ok_at, s.created_at) < now() - interval '30 days' group by s.user_id;
end;
$$;

-- Anche gli atleti possono essere iscritti a uno studio (marchio e community). Quando cambia studio il rapporto,
-- l'iscrizione lo segue. Se nessuno lo segue più resta com'era. Restituisce quante iscrizioni vecchie ha tolto.
create or replace function public.athlete_studio_sync(target uuid) returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if not exists (select 1 from profiles where id = target and role = 'athlete')
    or not exists (select 1 from care_links where athlete_id = target and status = 'active' and studio_id is not null) then return 0; end if;
  delete from studio_members m where m.profile_id = target
    and not exists (select 1 from care_links l where l.athlete_id = target and l.status = 'active' and l.studio_id = m.studio_id);
  get diagnostics n = row_count;
  if n > 0 then
    insert into studio_members (studio_id, profile_id, role)
      select distinct l.studio_id, target, 'member' from care_links l where l.athlete_id = target and l.status = 'active' and l.studio_id is not null
      on conflict do nothing;
  end if;
  return n;
end;
$$;

-- Sistema un'anomalia che ha una sola soluzione. La condizione si ricontrolla qui: se nel frattempo è già a posto non cambia niente.
create or replace function public.master_fix(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  who uuid := p_id;
  n int;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if p_kind = 'no_profile' then
    insert into profiles (id, full_name) select u.id, coalesce(u.raw_user_meta_data ->> 'full_name', '') from auth.users u where u.id = p_id
      on conflict (id) do nothing;
  elsif p_kind = 'email_unconfirmed' then
    update auth.users set email_confirmed_at = now(), confirmation_token = '', updated_at = now() where id = p_id and email_confirmed_at is null;
  elsif p_kind = 'ban_mismatch' then
    update auth.users u set banned_until = case when p.suspended_at is not null then now() + interval '100 years' end
      from profiles p where u.id = p_id and p.id = u.id and not p.is_demo and not p.is_master;
    if exists (select 1 from profiles where id = p_id and suspended_at is not null) then delete from auth.sessions where user_id = p_id; end if;
  elsif p_kind = 'link_studio' then
    update care_links l set studio_id = studio_of(l.professional_id) where l.id = p_id
      and not exists (select 1 from studio_members m where m.studio_id = l.studio_id and m.profile_id = l.professional_id)
      returning l.athlete_id into who;
    get diagnostics n = row_count;
    if n > 0 then perform athlete_studio_sync(who); end if;
  elsif p_kind = 'old_studio' then
    n := athlete_studio_sync(p_id);
  elsif p_kind = 'invite_done' then
    delete from invites where id = p_id and accepted_at is null;
    return; -- la riga nel registro la scrive già la tabella degli inviti
  elsif p_kind = 'push_dead' then
    delete from push_subscriptions where user_id = p_id and coalesce(last_ok_at, created_at) < now() - interval '30 days';
  else
    raise exception 'invalid_fix';
  end if;
  if n is null then get diagnostics n = row_count; end if;
  if n > 0 or p_kind = 'ban_mismatch' then
    perform master_log_add('fix', who, (select full_name from profiles where id = who), jsonb_build_object('kind', p_kind));
  end if;
end;
$$;

-- ---------------------------------------------------------------- 2. Verifica di una persona
create or replace function public.master_person(target uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare u auth.users%rowtype;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into u from auth.users where id = target;
  if not found then raise exception 'person_not_found'; end if;
  return jsonb_build_object(
    'email', u.email, 'created_at', u.created_at, 'confirmed_at', u.email_confirmed_at, 'last_sign_in_at', u.last_sign_in_at,
    'must_change_password', coalesce(u.raw_user_meta_data ->> 'must_change_password', '') = 'true',
    'banned', coalesce(u.banned_until, now()) > now(),
    'sessions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'created_at', s.created_at, 'last_at', coalesce(s.updated_at, s.created_at),
        'agent', s.user_agent) order by coalesce(s.updated_at, s.created_at) desc), '[]') from auth.sessions s where s.user_id = target),
    'devices', (select coalesce(jsonb_agg(jsonb_build_object('id', d.id, 'created_at', d.created_at, 'last_ok_at', d.last_ok_at,
        'agent', d.user_agent) order by d.created_at desc), '[]') from push_subscriptions d where d.user_id = target),
    'counts', (select jsonb_agg(jsonb_build_object('key', x.k, 'n', x.n, 'first', x.a, 'last', x.b) order by x.o) from (
      select 1 o, 'daily' k, count(*) n, min(day) a, max(day) b from daily_entries where athlete_id = target
      union all select 2, 'weekly', count(*), min(week_end), max(week_end) from weekly_checkins where athlete_id = target
      union all select 3, 'workout', count(*), min(performed_on), max(performed_on) from workout_logs where athlete_id = target
      union all select 4, 'meal', count(*), min(day), max(day) from meal_logs where athlete_id = target
      union all select 5, 'plan', count(*), min(created_at)::date, max(created_at)::date from nutrition_plans where athlete_id = target
      union all select 6, 'program', count(*), min(created_at)::date, max(created_at)::date from programs where athlete_id = target
      union all select 7, 'message', count(*), min(created_at)::date, max(created_at)::date from messages where sender_id = target) x));
end;
$$;

-- Chiude una sola sessione o toglie un solo dispositivo dalle notifiche.
create or replace function public.master_close_access(p_kind text, p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
declare who uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if p_kind = 'session' then
    delete from auth.sessions where id = p_id returning user_id into who;
  elsif p_kind = 'device' then
    delete from push_subscriptions where id = p_id returning user_id into who;
  else
    raise exception 'invalid_kind';
  end if;
  if who is not null then
    perform master_log_add('close_' || p_kind, who, (select full_name from profiles where id = who));
  end if;
end;
$$;

-- ---------------------------------------------------------------- 3. Registrazioni
create or replace function public.master_records(target uuid)
returns table (kind text, id uuid, day date, label text, status text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query select * from (
    (select 'daily'::text, d.id, d.day, d.moment, d.status, d.updated_at from daily_entries d where d.athlete_id = target order by d.day desc limit 40)
    union all
    (select 'weekly'::text, w.id, w.week_end, ''::text, w.status, w.updated_at from weekly_checkins w where w.athlete_id = target order by w.week_end desc limit 12)
    union all
    (select 'workout'::text, l.id, l.performed_on, l.session_name, l.status, l.client_updated_at from workout_logs l where l.athlete_id = target order by l.performed_on desc limit 30)
  ) x(kind, id, day, label, status, updated_at) order by 3 desc, 6 desc;
end;
$$;

-- action: "move" (check-in di un giorno o seduta, verso p_day), "reopen" (settimanale già inviato), "close" (seduta rimasta aperta).
create or replace function public.master_record_fix(p_kind text, p_id uuid, p_action text, p_day date default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  who uuid;
  was date;
  d daily_entries%rowtype;
  w workout_logs%rowtype;
  shift interval;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if p_action = 'move' then
    if p_day is null or p_day > current_date + 1 or p_day < current_date - 366 then raise exception 'invalid_day'; end if;
    if p_kind = 'daily' then
      select * into d from daily_entries where id = p_id for update;
      if not found then raise exception 'record_not_found'; end if;
      -- Mai sopra un'altra compilazione: quella del giorno scelto andrebbe persa.
      if exists (select 1 from daily_entries o where o.athlete_id = d.athlete_id and o.day = p_day and o.moment = d.moment and o.id <> d.id) then
        raise exception 'day_taken';
      end if;
      update daily_entries set day = p_day, updated_at = now() where id = p_id;
      who := d.athlete_id; was := d.day;
    elsif p_kind = 'workout' then
      select * into w from workout_logs where id = p_id for update;
      if not found then raise exception 'record_not_found'; end if;
      shift := make_interval(days => p_day - w.performed_on);
      update set_logs set done_at = done_at + shift, client_updated_at = greatest(now(), client_updated_at) where workout_id = p_id;
      update workout_logs set performed_on = p_day, started_at = started_at + shift, finished_at = finished_at + shift,
        client_updated_at = greatest(now(), client_updated_at), synced_at = now() where id = p_id;
      who := w.athlete_id; was := w.performed_on;
    else
      raise exception 'invalid_kind';
    end if;
  elsif p_action = 'reopen' and p_kind = 'weekly' then
    -- Risposte e note restano: torna una bozza e l'atleta può correggere e inviare di nuovo.
    update weekly_checkins set status = 'draft', confirmed_at = null, updated_at = now() where id = p_id and status = 'confirmed'
      returning athlete_id, week_end into who, was;
    if who is null then raise exception 'record_not_found'; end if;
  elsif p_action = 'close' and p_kind = 'workout' then
    update workout_logs l set status = 'done', client_updated_at = greatest(now(), l.client_updated_at), synced_at = now(),
      finished_at = coalesce(l.finished_at, (select max(s.done_at) from set_logs s where s.workout_id = l.id), l.started_at, l.performed_on + time '12:00')
      where l.id = p_id and l.status = 'in_progress' returning l.athlete_id, l.performed_on into who, was;
    if who is null then raise exception 'record_not_found'; end if;
  else
    raise exception 'invalid_kind';
  end if;
  perform master_log_add('record', who, (select full_name from profiles where id = who),
    jsonb_strip_nulls(jsonb_build_object('kind', p_kind, 'action', p_action, 'day', was, 'to', p_day)));
end;
$$;

-- ---------------------------------------------------------------- 4. Due account della stessa persona
-- keep ha lo storico; dup è quello con cui la persona entra oggi. E-mail e password di dup passano a keep, i coach di dup
-- che keep non ha si aggiungono, e dup resta sospeso con quello che conteneva: non si perde niente.
create or replace function public.master_merge_access(keep uuid, dup uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  k profiles%rowtype;
  d profiles%rowtype;
  ku auth.users%rowtype;
  du auth.users%rowtype;
  l care_links%rowtype;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if keep = dup then raise exception 'same_person'; end if;
  -- Sempre nello stesso ordine, così due unioni insieme non si bloccano a vicenda.
  perform 1 from profiles where id in (keep, dup) order by id for update;
  select * into k from profiles where id = keep;
  if not found then raise exception 'person_not_found'; end if;
  select * into d from profiles where id = dup;
  if not found then raise exception 'person_not_found'; end if;
  if k.is_master or d.is_master then raise exception 'master_locked'; end if;
  if k.is_demo or d.is_demo then raise exception 'demo_no_login'; end if;
  if k.role <> d.role then raise exception 'different_role'; end if;
  if k.suspended_at is not null then raise exception 'person_suspended'; end if;
  select * into ku from auth.users where id = keep;
  select * into du from auth.users where id = dup;
  -- Un accesso con Google o simili non si può spostare così: resterebbe legato all'account chiuso.
  if exists (select 1 from auth.identities where user_id in (keep, dup) and provider <> 'email') then raise exception 'other_login'; end if;

  -- Prima si libera l'indirizzo, che è unico.
  update auth.users set email = 'chiuso-' || dup || '@esempio.invalid', recovery_token = '', email_change = '',
    email_change_token_new = '', email_change_token_current = '', updated_at = now() where id = dup;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', 'chiuso-' || dup || '@esempio.invalid'), updated_at = now()
    where user_id = dup and provider = 'email';
  update auth.users set email = du.email, encrypted_password = du.encrypted_password,
    email_confirmed_at = coalesce(du.email_confirmed_at, ku.email_confirmed_at), recovery_token = '', email_change = '',
    email_change_token_new = '', email_change_token_current = '',
    raw_user_meta_data = (coalesce(ku.raw_user_meta_data, '{}'::jsonb) - 'must_change_password')
      || case when du.raw_user_meta_data ? 'must_change_password' then jsonb_build_object('must_change_password', du.raw_user_meta_data -> 'must_change_password') else '{}'::jsonb end,
    raw_app_meta_data = coalesce(ku.raw_app_meta_data, '{}'::jsonb)
      || case when ku.email like '%@test.it' and not coalesce(ku.raw_app_meta_data, '{}'::jsonb) ? 'seed_email'
           then jsonb_build_object('seed_email', ku.email) else '{}'::jsonb end,
    updated_at = now() where id = keep;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', du.email), updated_at = now()
    where user_id = keep and provider = 'email';
  delete from auth.one_time_tokens where user_id in (keep, dup);
  delete from auth.sessions where user_id in (keep, dup);

  -- Un coach che ha lo studio solo sull'account doppio se lo porta dietro.
  if k.role = 'professional' and studio_of(keep) is null and studio_of(dup) is not null then
    perform master_set_studio(keep, studio_of(dup), exists (select 1 from studio_members where profile_id = dup and studio_id = studio_of(dup) and role = 'owner'));
  end if;
  delete from studio_members where profile_id = dup;
  for l in select * from care_links where status = 'active' and dup in (athlete_id, professional_id) for update loop
    if l.athlete_id = dup and l.professional_id <> keep and not exists (
        select 1 from care_links c where c.athlete_id = keep and c.professional_id = l.professional_id and c.status = 'active') then
      perform master_link(keep, l.professional_id, l.modules, l.studio_id);
    end if;
    -- Gli atleti di un coach doppio passano al suo account giusto, con le quote ancora aperte.
    if l.professional_id = dup and l.athlete_id <> keep then
      perform master_move_link(l.id, keep);
    else
      update care_links set status = 'ended', ended_at = now() where id = l.id;
      update athlete_fees f set care_link_id = c.id from care_links c
        where f.care_link_id = l.id and f.paid_on is null and c.athlete_id = keep and c.professional_id = l.professional_id;
    end if;
  end loop;
  -- Inviti già mandati dal coach doppio: chi li accetta deve trovare l'account giusto.
  update invites set invited_by = keep where invited_by = dup and accepted_at is null;
  delete from push_subscriptions where user_id = dup;
  update profiles set suspended_at = now(), suspended_studio = null where id = dup;
  update auth.users set banned_until = now() + interval '100 years' where id = dup;
  perform master_log_add('merge', keep, k.full_name, jsonb_build_object('closed', dup, 'name', d.full_name));
  return du.email;
end;
$$;

-- ---------------------------------------------------------------- 5. Studi
-- Come prima; in più, chi viene riattivato da solo non dipende più dalla sospensione del suo studio.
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
  update profiles set suspended_at = t, suspended_studio = null where id = target;
  -- Cento anni e non "infinity": il servizio di accesso di Supabase non sa leggere una data infinita.
  -- L'atleta di prova resta sempre senza accesso.
  update auth.users set banned_until = case when suspend or p.is_demo then now() + interval '100 years' end where id = target;
  if suspend then delete from auth.sessions where user_id = target; end if;
  perform master_log_add(case when suspend then 'suspend' else 'unsuspend' end, target, p.full_name,
    case when coalesce(trim(reason), '') = '' then '{}'::jsonb else jsonb_build_object('reason', left(trim(reason), 300)) end);
  return t;
end;
$$;

-- Ferma tutti i coach di uno studio e, se richiesto, gli atleti seguiti solo da loro.
-- Chi lavora anche in un altro studio attivo continua. Restituisce quante persone sono cambiate.
create or replace function public.master_suspend_studio(p_studio uuid, p_suspend boolean, p_athletes boolean default false, p_reason text default '') returns int
language plpgsql security definer set search_path = public as $$
declare
  s studios%rowtype;
  coaches uuid[];
  targets uuid[];
  t uuid;
  n int := 0;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into s from studios where id = p_studio for update;
  if not found then raise exception 'studio_not_found'; end if;
  if (s.suspended_at is not null) = p_suspend then return 0; end if;
  if p_suspend then
    select coalesce(array_agg(m.profile_id), '{}') into coaches from studio_members m join profiles p on p.id = m.profile_id
      where m.studio_id = p_studio and p.role = 'professional' and not p.is_master
        and not exists (select 1 from studio_members o join studios os on os.id = o.studio_id
          where o.profile_id = m.profile_id and o.studio_id <> p_studio and os.suspended_at is null);
    targets := coaches;
    if p_athletes then
      targets := targets || array(select distinct l.athlete_id from care_links l join profiles a on a.id = l.athlete_id
        where l.status = 'active' and l.professional_id = any (coaches) and not a.is_master and not a.is_demo
          and not exists (select 1 from care_links o where o.athlete_id = l.athlete_id and o.status = 'active' and not o.professional_id = any (coaches)));
    end if;
    foreach t in array targets loop
      continue when exists (select 1 from profiles where id = t and suspended_at is not null);
      perform master_suspend(t, true, p_reason);
      update profiles set suspended_studio = p_studio where id = t;
      n := n + 1;
    end loop;
  else
    for t in select id from profiles where suspended_studio = p_studio loop
      perform master_suspend(t, false);
      n := n + 1;
    end loop;
  end if;
  update studios set suspended_at = case when p_suspend then now() end where id = p_studio;
  perform master_log_add(case when p_suspend then 'studio_suspend' else 'studio_unsuspend' end, p_studio, s.name,
    jsonb_strip_nulls(jsonb_build_object('people', n, 'reason', nullif(left(trim(coalesce(p_reason, '')), 300), ''))));
  return n;
end;
$$;

-- Mette un coach in un solo studio (o in nessuno, con null) e porta con sé atleti e inviti aperti, così il marchio torna giusto.
create or replace function public.master_set_studio(p_coach uuid, p_studio uuid, p_owner boolean default false) returns int
language plpgsql security definer set search_path = public as $$
declare
  moved uuid[];
  a uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if not exists (select 1 from profiles where id = p_coach and role = 'professional') then raise exception 'not_professional'; end if;
  if p_studio is not null and not exists (select 1 from studios where id = p_studio) then raise exception 'studio_not_found'; end if;
  delete from studio_members where profile_id = p_coach and studio_id is distinct from p_studio;
  if p_studio is not null then
    if p_owner then update studio_members set role = 'member' where studio_id = p_studio and role = 'owner' and profile_id <> p_coach; end if;
    insert into studio_members (studio_id, profile_id, role) values (p_studio, p_coach, case when p_owner then 'owner' else 'member' end)
      on conflict (studio_id, profile_id) do update set role = case when p_owner then 'owner' else studio_members.role end;
  end if;
  update invites set studio_id = p_studio where invited_by = p_coach and kind = 'athlete' and accepted_at is null and studio_id is distinct from p_studio;
  with u as (update care_links set studio_id = p_studio where professional_id = p_coach and status = 'active' and studio_id is distinct from p_studio
    returning athlete_id) select coalesce(array_agg(athlete_id), '{}') into moved from u;
  foreach a in array moved loop perform athlete_studio_sync(a); end loop;
  return cardinality(moved);
end;
$$;

-- Passando a un coach di un altro studio l'atleta prende il marchio del nuovo (prima restava scritto quello vecchio).
create or replace function public.master_move_link(link uuid, professional uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l care_links%rowtype;
  new_id uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into l from care_links where id = link for update;
  if not found then raise exception 'link_not_found'; end if;
  if l.professional_id = professional then return l.id; end if;
  new_id := public.master_link(l.athlete_id, professional, l.modules, studio_of(professional));
  update care_links set studio_id = studio_of(professional) where id = new_id and studio_id is distinct from studio_of(professional);
  update care_links set status = 'ended', ended_at = now() where id = l.id;
  update athlete_fees set care_link_id = new_id where care_link_id = l.id and paid_on is null;
  perform athlete_studio_sync(l.athlete_id);
  return new_id;
end;
$$;

-- Invito del titolare: p_owner. La versione di prima si toglie, altrimenti la stessa chiamata avrebbe due funzioni possibili.
drop function if exists public.master_invite(text, text, text, uuid, text[], uuid, boolean);
create or replace function public.master_invite(p_kind text, p_email text, p_name text, p_coach uuid default null,
  p_modules text[] default array['training', 'checkin'], p_studio uuid default null, p_demo boolean default false,
  p_owner boolean default false) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  mail text := lower(trim(coalesce(p_email, '')));
  who uuid;
  studio uuid := p_studio;
  s_role text := case when p_owner and p_kind = 'professional' and p_studio is not null then 'owner' else 'member' end;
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
    studio := coalesce(studio, studio_of(p_coach));
  elsif p_kind = 'professional' then
    if exists (select 1 from auth.users u join profiles p on p.id = u.id
               where lower(u.email) = mail and p.role = 'professional') then raise exception 'already_professional'; end if;
    who := auth.uid();
  else
    raise exception 'invalid_kind';
  end if;
  if exists (select 1 from studios where id = studio and suspended_at is not null) then raise exception 'studio_suspended'; end if;
  update invites set expires_at = now() + interval '7 days', full_name = coalesce(nullif(trim(p_name), ''), full_name),
      modules = coalesce(p_modules, modules), studio_id = studio, studio_role = s_role,
      with_demo = p_demo and p_kind = 'professional'
    where id = (select id from invites where lower(email) = mail and kind = p_kind and invited_by = who and accepted_at is null
                order by created_at desc limit 1)
    returning token into tok;
  if tok is null then
    insert into invites (email, full_name, invited_by, kind, modules, studio_id, studio_role, with_demo)
    values (mail, trim(coalesce(p_name, '')), who, p_kind, coalesce(p_modules, array['training', 'checkin']), studio, s_role, p_demo and p_kind = 'professional')
    returning token into tok;
  end if;
  return tok;
end;
$$;

-- studio_role vale solo per gli inviti fatti dal master: un coach non può nominare titolari.
create or replace function public.invites_role_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() then new.studio_role := case when tg_op = 'UPDATE' then old.studio_role else 'member' end; end if;
  return new;
end;
$$;
create trigger invites_role_guard before insert or update on public.invites
  for each row execute function public.invites_role_guard();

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
      -- Titolare solo se lo studio non ne ha già uno: l'invito non toglie il posto a nessuno.
      insert into studio_members (studio_id, profile_id, role) values (inv.studio_id, auth.uid(),
        case when inv.studio_role = 'owner' and not exists (select 1 from studio_members where studio_id = inv.studio_id and role = 'owner')
          then 'owner' else 'member' end) on conflict do nothing;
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

-- ---------------------------------------------------------------- Permessi
do $$
declare f text;
begin
  foreach f in array array['master_checks()', 'master_fix(text, uuid)', 'master_person(uuid)', 'master_close_access(text, uuid)',
    'master_records(uuid)', 'master_record_fix(text, uuid, text, date)', 'master_merge_access(uuid, uuid)', 'master_suspend(uuid, boolean, text)',
    'master_suspend_studio(uuid, boolean, boolean, text)', 'master_set_studio(uuid, uuid, boolean)',
    'master_invite(text, text, text, uuid, text[], uuid, boolean, boolean)', 'accept_invite(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
  foreach f in array array['studios_suspension_guard()', 'invites_role_guard()', 'athlete_studio_sync(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
