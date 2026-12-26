-- Privacy e inviti per atleti veri (Nave 26/12): dai 16 anni con uno studio e dai 18 da soli, solo su invito (con l'e-mail o con un link aperto), titolare dei dati
-- lo studio, NaveLab per chi usa l'app senza coach. Gli inviti li gestiscono il master, il titolare per tutto lo studio e ogni coach.

-- ---------------------------------------------------------------- 1. Titolare dei dati
-- Una riga per studio; quella senza studio è NaveLab: titolare per gli autonomi, responsabile per conto degli studi.
create table public.privacy_controllers (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid unique references public.studios (id) on delete cascade,
  name text not null default '' check (length(name) <= 120),
  address text not null default '' check (length(address) <= 200),
  tax_id text not null default '' check (length(tax_id) <= 40),
  email text not null default '' check (length(email) <= 120),
  updated_at timestamptz not null default now()
);
create unique index privacy_controllers_platform on public.privacy_controllers ((studio_id is null)) where studio_id is null;
insert into public.privacy_controllers (studio_id, name, email) values (null, 'Andrea Navetta (NaveLab)', 'info@navelab.it');
alter table public.privacy_controllers enable row level security;
revoke all on public.privacy_controllers from public, anon, authenticated;
grant select, insert, update on public.privacy_controllers to authenticated;

-- Studi di cui sono titolare.
create or replace function public.my_owned_studios() returns setof uuid
language sql stable security definer rows 5 set search_path = public as $$
  select studio_id from studio_members where profile_id = auth.uid() and role = 'owner' and (select public.aal_ok());
$$;
revoke all on function public.my_owned_studios() from public, anon;
grant execute on function public.my_owned_studios() to authenticated;

create policy privacy_controllers_read on public.privacy_controllers for select to authenticated
  using ((select public.is_master()) or studio_id in (select public.my_owned_studios()));
create policy privacy_controllers_insert on public.privacy_controllers for insert to authenticated
  with check (studio_id is not null and ((select public.is_master()) or studio_id in (select public.my_owned_studios())));
create policy privacy_controllers_update on public.privacy_controllers for update to authenticated
  using ((select public.is_master()) or studio_id in (select public.my_owned_studios()))
  with check ((select public.is_master()) or studio_id in (select public.my_owned_studios()));

-- Cosa si legge nell'informativa. Se lo studio non ha ancora scritto i suoi dati si vede almeno il suo nome;
-- un coach senza studio risponde in prima persona.
create or replace function public.privacy_controller(studio uuid, professional uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', coalesce(nullif(trim(c.name), ''), nullif(trim(s.brand_name), ''), nullif(trim(s.name), ''), nullif(trim(p.full_name), ''), 'NaveLab'),
    'address', coalesce(c.address, ''), 'tax_id', coalesce(c.tax_id, ''), 'email', coalesce(c.email, ''))
  from (select 1) one
  left join studios s on s.id = studio
  left join profiles p on studio is null and p.id = professional
  left join privacy_controllers c on (studio is not null and c.studio_id = studio) or (studio is null and professional is null and c.studio_id is null);
$$;
revoke all on function public.privacy_controller(uuid, uuid) from public, anon, authenticated;

-- Per chi apre un invito, prima ancora di registrarsi.
create or replace function public.invite_privacy(invite_token uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select case when i.kind = 'solo' then privacy_controller(null)
    else privacy_controller(coalesce(i.studio_id, studio_of(i.invited_by)), i.invited_by) end
  from invites i where i.token = invite_token and i.accepted_at is null and i.expires_at > now();
$$;
revoke all on function public.invite_privacy(uuid) from public;
grant execute on function public.invite_privacy(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 2. Consensi
-- Chi ha accettato cosa, verso quale titolare e quando. Non si modifica: chi ripensa chiude la riga, chi riaccetta ne apre una nuova.
create table public.privacy_consents (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  studio_id uuid references public.studios (id) on delete set null,
  professional_id uuid references public.profiles (id) on delete set null, -- solo se il coach non ha uno studio
  controller jsonb not null default '{}',
  version text not null check (length(version) between 1 and 40),
  age_ok_at timestamptz not null default now(),
  health_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index privacy_consents_athlete on public.privacy_consents (athlete_id) where revoked_at is null;
create index privacy_consents_studio on public.privacy_consents (studio_id);
create index privacy_consents_professional on public.privacy_consents (professional_id);
alter table public.privacy_consents enable row level security;
revoke all on public.privacy_consents from public, anon, authenticated;
grant select on public.privacy_consents to authenticated;
create policy privacy_consents_read on public.privacy_consents for select to authenticated
  using (athlete_id = (select auth.uid()) or (select public.is_master()));

-- Titolari per i quali l'atleta ha un coach attivo, e se il consenso c'è già. Uso interno.
create or replace function public.privacy_links(who uuid)
returns table (studio_id uuid, professional_id uuid, consent_at timestamptz)
language sql stable security definer set search_path = public as $$
  select t.studio_id, t.professional_id, (select max(c.health_at) from privacy_consents c where c.athlete_id = who and c.revoked_at is null
      and c.studio_id is not distinct from t.studio_id and c.professional_id is not distinct from t.professional_id)
  from (select distinct x.studio, case when x.studio is null then x.pro end from (
      select coalesce(l.studio_id, studio_of(l.professional_id)) as studio, l.professional_id as pro
      from care_links l where l.athlete_id = who and l.status = 'active') x) t (studio_id, professional_id);
$$;
revoke all on function public.privacy_links(uuid) from public, anon, authenticated;

create or replace function public.privacy_consent_add(who uuid, studio uuid, professional uuid, version text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from privacy_consents c where c.athlete_id = who and c.revoked_at is null
    and c.studio_id is not distinct from studio and c.professional_id is not distinct from professional) then return; end if;
  insert into privacy_consents (athlete_id, studio_id, professional_id, controller, version)
  values (who, studio, professional, privacy_controller(studio, professional), coalesce(nullif(trim(version), ''), 'senza versione'));
end;
$$;
revoke all on function public.privacy_consent_add(uuid, uuid, uuid, text) from public, anon, authenticated;

-- Situazione di chi chiede: titolari, consensi che mancano, richiesta di cancellazione in corso.
create or replace function public.privacy_state() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null or (select role from profiles where id = me) is distinct from 'athlete' then return '{}'::jsonb; end if;
  return jsonb_build_object(
    'controllers', coalesce((select jsonb_agg(privacy_controller(l.studio_id, l.professional_id) || jsonb_build_object('consent_at', l.consent_at)
      order by l.studio_id, l.professional_id) from privacy_links(me) l), '[]'::jsonb),
    'platform', privacy_controller(null),
    'deletion_at', (select r.created_at from deletion_requests r where r.athlete_id = me and r.closed_at is null));
end;
$$;

-- Per chi usava già l'app: conferma una volta sola, per tutti i titolari che lo seguono adesso.
create or replace function public.privacy_consent_give(age_ok boolean, health boolean, version text) returns void
language plpgsql security definer set search_path = public as $$
declare l record;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not coalesce(age_ok, false) then raise exception 'adult_required'; end if;
  if not coalesce(health, false) then raise exception 'solo_consent_required'; end if;
  for l in select * from privacy_links(auth.uid()) loop
    perform privacy_consent_add(auth.uid(), l.studio_id, l.professional_id, version);
  end loop;
end;
$$;

-- Ritirare il consenso: nessun coach vede più niente da subito. Lo storico resta finché la persona non chiede di cancellarlo.
create or replace function public.privacy_consent_withdraw() returns void
language plpgsql security definer set search_path = public as $$
declare l record; who text;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if (select role from profiles where id = auth.uid()) is distinct from 'athlete' then raise exception 'forbidden'; end if;
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = auth.uid();
  update privacy_consents set revoked_at = now() where athlete_id = auth.uid() and revoked_at is null;
  for l in update care_links set status = 'ended', ended_at = now() where athlete_id = auth.uid() and status = 'active' returning professional_id loop
    perform notify(l.professional_id, 'notice', who || ' ha ritirato il consenso ai dati sulla salute',
      'Da ora non vedi più i suoi dati. Se cambia idea, può accettare un nuovo invito.', '/atleti');
  end loop;
end;
$$;

-- ---------------------------------------------------------------- 3. Richiesta di cancellazione
-- Chi ha un coach la chiede; la esegue il master, dopo aver sentito lo studio. Chi è da solo elimina l'account da sé (delete_my_account).
create table public.deletion_requests (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  closed_at timestamptz -- ritirata dalla persona; se eseguita, la riga sparisce con l'account e resta il registro
);
create unique index deletion_requests_open on public.deletion_requests (athlete_id) where closed_at is null;
create index deletion_requests_athlete on public.deletion_requests (athlete_id);
alter table public.deletion_requests enable row level security;
revoke all on public.deletion_requests from public, anon, authenticated;
grant select on public.deletion_requests to authenticated;
create policy deletion_requests_read on public.deletion_requests for select to authenticated
  using (athlete_id = (select auth.uid()) or (select public.is_master()));

create or replace function public.account_deletion_request(cancel boolean default false) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid(); who text; r record; at_ timestamptz;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if (select role from profiles where id = me) is distinct from 'athlete' then raise exception 'forbidden'; end if;
  select created_at into at_ from deletion_requests where athlete_id = me and closed_at is null;
  if cancel = (at_ is null) then return at_; end if; -- niente da ritirare, o richiesta già aperta
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = me;
  if cancel then update deletion_requests set closed_at = now() where athlete_id = me and closed_at is null; at_ := null;
  else insert into deletion_requests (athlete_id) values (me) returning created_at into at_; end if;
  for r in select professional_id as id, '/atleti' as link from care_links where athlete_id = me and status = 'active'
    union select p.id, '/gestione/persone/' || me from profiles p where p.is_master loop
    perform notify(r.id, 'notice', who || case when cancel then ' non vuole più cancellare l''account' else ' chiede di cancellare l''account' end,
      case when cancel then 'La richiesta è stata ritirata.' else 'La legge chiede una risposta entro un mese. Prima di procedere sentitevi.' end, r.link);
  end loop;
  return at_;
end;
$$;

-- I file di una persona, come my_files() ma per il master e solo se la cancellazione è stata chiesta.
create or replace function public.master_deletion_files(target uuid) returns table (bucket text, name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if not exists (select 1 from deletion_requests r where r.athlete_id = target and r.closed_at is null) then raise exception 'deletion_not_requested'; end if;
  return query select o.bucket_id::text, o.name::text from storage.objects o
    where (o.bucket_id in ('nutrition-pdfs', 'avatars') and split_part(o.name, '/', 1) = target::text)
      or (o.bucket_id in ('chat-audio', 'chat-photos') and o.owner = target)
      or (o.bucket_id = 'community' and split_part(o.name, '/', 2) = target::text);
end;
$$;
create or replace function public.file_to_delete(bucket text, path text, file_owner uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from deletion_requests r where r.closed_at is null and case
    when bucket in ('nutrition-pdfs', 'avatars') then split_part(path, '/', 1) = r.athlete_id::text
    when bucket in ('chat-audio', 'chat-photos') then file_owner = r.athlete_id
    when bucket = 'community' then split_part(path, '/', 2) = r.athlete_id::text
    else false end);
$$;
create policy person_files_master_delete on storage.objects for delete to authenticated
  using ((select public.is_master()) and public.file_to_delete(bucket_id, name, owner));

create or replace function public.master_delete_account(target uuid, confirmation text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from master_deletion_files(target)) then raise exception 'files_left'; end if; -- controlla anche master e richiesta
  if (select role from profiles where id = target) is distinct from 'athlete' then raise exception 'not_athlete'; end if;
  if upper(trim(coalesce(confirmation, ''))) <> 'ELIMINA' then raise exception 'confirmation_required'; end if;
  perform set_config('app.delete_person', target::text, true);
  delete from invites where accepted_by = target or lower(email) = (select lower(u.email) from auth.users u where u.id = target);
  -- Nel registro resta che la richiesta è stata eseguita, senza il nome.
  perform master_log_add('deletion_done', null, 'Atleta che l''ha chiesto');
  delete from auth.users where id = target;
end;
$$;

-- ---------------------------------------------------------------- 4. Inviti con un link aperto
-- Senza e-mail: chi apre il link scrive la sua. Vale per una persona sola, 7 giorni. Mai per i coach: chi riceve il link inoltrato entrerebbe
-- come professionista.
alter table public.invites add column open boolean not null default false;
alter table public.invites add column email_tries int not null default 0;
alter table public.invites add constraint invites_open_check check ((open and kind in ('athlete', 'solo')) or trim(email) <> '');

drop function public.invite_preview(uuid);
create function public.invite_preview(invite_token uuid)
returns table (email text, full_name text, kind text, inviter_name text, status text, open boolean)
language sql stable security definer set search_path = public as $$
  -- L'e-mail scritta da chi ha aperto un link aperto non si mostra a chi lo riapre.
  select case when i.open then '' else i.email end, i.full_name, i.kind, p.full_name,
    case when i.accepted_at is not null then 'used' when i.expires_at < now() then 'expired' else 'valid' end, i.open
  from invites i join profiles p on p.id = i.invited_by
  where i.token = invite_token;
$$;
revoke all on function public.invite_preview(uuid) from public;
grant execute on function public.invite_preview(uuid) to anon, authenticated;

-- La registrazione è ammessa solo per le e-mail con un invito: con il link aperto l'indirizzo si scrive qui, subito prima.
-- Si può correggere finché l'invito non è accettato, ma poche volte: un link non deve servire a creare account a ripetizione.
create or replace function public.invite_use_email(invite_token uuid, new_email text) returns void
language plpgsql security definer set search_path = public as $$
declare inv invites%rowtype; mail text := lower(trim(coalesce(new_email, '')));
begin
  select * into inv from invites where token = invite_token for update;
  if not found or not inv.open then raise exception 'invite_not_found'; end if;
  if inv.accepted_at is not null then raise exception 'invite_already_used'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(mail) > 200 then raise exception 'invalid_email'; end if;
  if lower(inv.email) = mail then return; end if;
  if inv.email_tries >= 5 then raise exception 'invite_too_many'; end if;
  update invites set email = mail, email_tries = email_tries + 1 where id = inv.id;
end;
$$;
revoke all on function public.invite_use_email(uuid, text) from public;
grant execute on function public.invite_use_email(uuid, text) to anon, authenticated;

-- ---------------------------------------------------------------- 5. Accettare
drop function public.accept_invite(uuid);
create function public.accept_invite(invite_token uuid, age_ok boolean default false, health boolean default false, version text default null) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  inv invites%rowtype;
  mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
  link_id uuid;
  studio uuid;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into inv from invites where token = invite_token for update;
  if not found then raise exception 'invite_not_found'; end if;
  if inv.accepted_at is not null then raise exception 'invite_already_used'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired'; end if;
  -- Con un link aperto vale l'account con cui si è entrati.
  if not inv.open and lower(inv.email) <> mail then raise exception 'invite_email_mismatch'; end if;
  if inv.kind = 'solo' then raise exception 'solo_consent_required'; end if;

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
    if not coalesce(age_ok, false) then raise exception 'adult_required'; end if;
    if not coalesce(health, false) then raise exception 'solo_consent_required'; end if;
    if inv.invited_by = auth.uid() then raise exception 'invite_own'; end if;
    insert into care_links (athlete_id, professional_id, studio_id, modules)
    values (auth.uid(), inv.invited_by, inv.studio_id, inv.modules)
    on conflict (athlete_id, professional_id)
      do update set status = 'active', ended_at = null, modules = excluded.modules
    returning id, coalesce(studio_id, studio_of(professional_id)) into link_id, studio;
    perform privacy_consent_add(auth.uid(), studio, case when studio is null then inv.invited_by end, version);
  end if;

  update invites set accepted_at = now(), accepted_by = auth.uid(), email = case when open then mail else email end where id = inv.id;
  update profiles set full_name = inv.full_name where id = auth.uid() and full_name = '' and inv.full_name <> '';
  return link_id;
end;
$$;

-- Identica a 20261225160000, più il link aperto e la riga nei consensi. «adult» vuol dire almeno 18 anni.
create or replace function public.accept_solo_invite(invite_token uuid, adult boolean, health boolean, version text) returns void
language plpgsql security definer set search_path = public as $$
declare inv invites%rowtype; mail text := lower(coalesce(auth.jwt() ->> 'email', ''));
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into inv from invites where token = invite_token for update;
  if not found or inv.kind <> 'solo' then raise exception 'invite_not_found'; end if;
  if inv.accepted_at is not null then raise exception 'invite_already_used'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired'; end if;
  if not inv.open and lower(inv.email) <> mail then raise exception 'invite_email_mismatch'; end if;
  if not coalesce(adult, false) then raise exception 'adult_required'; end if;
  if not coalesce(health, false) then raise exception 'solo_consent_required'; end if;
  if (select role from profiles where id = auth.uid()) <> 'athlete' then raise exception 'solo_not_athlete'; end if;
  perform solo_start(version);
  -- Finché l'accordo sui dati con il fornitore dell'IA non c'è, un autonomo parte senza IA: la accende il master, persona per persona.
  update ai_access set meal_text = false, meal_photo = false, label = false, recipe = false, program = false, ask = false, voice = false, summary = false, diet = false,
    updated_at = now() where athlete_id = auth.uid();
  perform set_config('app.solo_invite', inv.token::text, true);
  update invites set accepted_at = now(), accepted_by = auth.uid(), email = case when open then mail else email end where id = inv.id;
  update profiles set full_name = inv.full_name where id = auth.uid() and full_name = '' and inv.full_name <> '';
end;
$$;

-- ---------------------------------------------------------------- 6. Chi invita
-- Un atleta: per sé (coach), per un collega del proprio studio (titolare) o per qualunque coach (master).
-- Senza e-mail nasce un link aperto. Con la stessa e-mail, l'invito in attesa si rinnova invece di raddoppiare.
create or replace function public.invite_athlete(p_coach uuid, p_email text, p_name text, p_modules text[]) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  mail text := lower(trim(coalesce(p_email, '')));
  studio uuid := studio_of(p_coach);
  tok uuid;
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public.aal_ok() or not (public.is_master() or (p_coach = me and (select role from profiles where id = me) = 'professional')
    or (studio is not null and studio in (select my_owned_studios()))) then raise exception 'forbidden'; end if;
  if not exists (select 1 from profiles where id = p_coach and role = 'professional' and suspended_at is null) then raise exception 'not_professional'; end if;
  if coalesce(array_length(p_modules, 1), 0) = 0 then raise exception 'no_modules'; end if;
  if exists (select 1 from studios where id = studio and suspended_at is not null) then raise exception 'studio_suspended'; end if;
  if mail <> '' then
    if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email'; end if;
    if exists (select 1 from auth.users u join care_links l on l.athlete_id = u.id
      where lower(u.email) = mail and l.professional_id = p_coach and l.status = 'active') then raise exception 'already_linked'; end if;
    update invites set expires_at = now() + interval '7 days', full_name = coalesce(nullif(trim(p_name), ''), full_name), modules = p_modules, studio_id = studio
      where id = (select id from invites where lower(email) = mail and not open and kind = 'athlete' and invited_by = p_coach and accepted_at is null
        order by created_at desc limit 1)
      returning token into tok;
    if tok is not null then return tok; end if;
  end if;
  -- invites_guard cambia il codice: si legge quello scritto davvero.
  insert into invites (email, full_name, invited_by, kind, modules, studio_id, open)
  values (mail, trim(coalesce(p_name, '')), p_coach, 'athlete', p_modules, studio, mail = '') returning token into tok;
  return tok;
end;
$$;

create or replace function public.master_solo_link(p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare tok uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  insert into invites (email, full_name, invited_by, kind, modules, open)
  values ('', trim(coalesce(p_name, '')), auth.uid(), 'solo', array['training', 'nutrition', 'checkin'], true) returning token into tok;
  return tok;
end;
$$;

-- Il titolare vede e toglie gli inviti ad atleti in attesa di tutto il suo studio.
create policy invites_owner_read on public.invites for select to authenticated
  using (kind = 'athlete' and studio_id in (select public.my_owned_studios()));
create policy invites_owner_delete on public.invites for delete to authenticated
  using (kind = 'athlete' and accepted_at is null and studio_id in (select public.my_owned_studios()));

create or replace function public.invite_renew(invite uuid) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare until timestamptz;
begin
  if auth.uid() is null or not public.aal_ok() then raise exception 'forbidden'; end if;
  update invites set expires_at = now() + interval '7 days', email_tries = 0
    where id = invite and accepted_at is null and kind = 'athlete' and (invited_by = auth.uid() or studio_id in (select my_owned_studios()))
    returning expires_at into until;
  if until is null then raise exception 'invite_not_found'; end if;
  return until;
end;
$$;

-- I coach dello studio di cui sono titolare, per scegliere a chi affidare l'atleta.
create or replace function public.my_studio_coaches() returns table (id uuid, full_name text)
language sql stable security definer set search_path = public as $$
  select p.id, p.full_name from studio_members m join profiles p on p.id = m.profile_id
  where m.studio_id in (select my_owned_studios()) and p.role = 'professional' and p.suspended_at is null
  order by (p.id = auth.uid()) desc, p.full_name;
$$;

-- ---------------------------------------------------------------- Permessi
do $$
declare f text;
begin
  foreach f in array array['privacy_state()', 'privacy_consent_give(boolean, boolean, text)', 'privacy_consent_withdraw()', 'account_deletion_request(boolean)',
    'master_deletion_files(uuid)', 'file_to_delete(text, text, uuid)', 'master_delete_account(uuid, text)', 'accept_invite(uuid, boolean, boolean, text)',
    'invite_athlete(uuid, text, text, text[])', 'master_solo_link(text)', 'invite_renew(uuid)', 'my_studio_coaches()'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
