-- Atleti autonomi (Nave 24/12: «Sì, anche la dieta da subito»): persone non seguite da nessun coach che usano l'app da
-- sole. Caricano la propria scheda e la propria dieta e regolano il proprio check-in, solo per sé.
-- Non c'è un collegamento con sé stessi in care_links: chat, avvisi ed elenchi dei coach restano come sono.
-- Quando un coach segue un modulo, quel modulo passa a lui; quando smette, torna da solo all'atleta.

-- ---------------------------------------------------------------- 1. Chi è autonomo
create table public.solo_athletes (
  athlete_id uuid primary key references public.profiles (id) on delete cascade,
  active boolean not null default true,
  modules text[] not null default array['training', 'nutrition', 'checkin'] check (modules <@ array['training', 'nutrition', 'checkin']),
  -- Cosa ha accettato e quando: maggiore età e consenso esplicito sui dati relativi alla salute, separati.
  consent_version text not null check (length(consent_version) between 1 and 40),
  adult_at timestamptz not null default now(),
  health_consent_at timestamptz not null default now(),
  -- Fino a quando la Gestione può aprire i suoi dati per aiutarlo: decide l'atleta, vuoto = mai.
  support_until timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.solo_athletes enable row level security;
revoke all on public.solo_athletes from public, anon, authenticated;
grant select on public.solo_athletes to authenticated;
-- Si scrive solo dalle funzioni qui sotto.
create policy solo_athletes_read on public.solo_athletes for select to authenticated
  using (athlete_id = (select auth.uid()) or (select public.is_master()));

-- Interruttore generale: finché è spento, autonomo diventa solo chi invita il master. Acceso, può continuare da solo anche
-- chi non è più seguito. Resta spento finché l'informativa non è stata approvata da un consulente.
create table public.solo_config (
  id boolean primary key default true check (id),
  open boolean not null default false,
  ai_meals_daily int not null default 5 check (ai_meals_daily between 0 and 50),
  ai_questions_daily int not null default 10 check (ai_questions_daily between 0 and 200),
  ai_programs_daily int not null default 3 check (ai_programs_daily between 0 and 50),
  ai_tools_daily int not null default 10 check (ai_tools_daily between 0 and 200),
  ai_global_daily int not null default 100 check (ai_global_daily between 0 and 5000)
);
insert into public.solo_config default values;
alter table public.solo_config enable row level security;
revoke all on public.solo_config from public, anon, authenticated;
grant select, update on public.solo_config to authenticated;
create policy solo_config_read on public.solo_config for select to authenticated using ((select public.is_master()));
create policy solo_config_update on public.solo_config for update to authenticated
  using ((select public.is_master())) with check ((select public.is_master()));

-- Moduli che un autonomo gestisce adesso: i suoi meno quelli seguiti da un coach.
create or replace function public.solo_modules(athlete uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce((select array(select m from unnest(s.modules) m
      where not exists (select 1 from care_links l where l.athlete_id = athlete and l.status = 'active' and m = any (l.modules)))
    from solo_athletes s where s.athlete_id = athlete and s.active), array[]::text[]);
$$;
revoke all on function public.solo_modules(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------- 2. Permessi: come un coach, ma solo per sé
-- Senza modulo la risposta resta quella dei soli coach: appunti, agenda e visite non riguardano chi è da solo.
create or replace function public.my_athletes(module text default null)
returns setof uuid
language sql stable security definer rows 50 set search_path = public as $$
  select athlete_id from care_links
  where professional_id = auth.uid() and status = 'active'
    and (module is null or module = any (modules)) and (select public.aal_ok())
  union
  select auth.uid() where module is not null and module = any (public.solo_modules(auth.uid())) and (select public.aal_ok());
$$;
create or replace function public.is_professional_of(athlete uuid, module text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select (exists (
    select 1 from care_links
    where athlete_id = athlete and professional_id = auth.uid() and status = 'active'
      and (module is null or module = any (modules))
  ) or (athlete = auth.uid() and module is not null and module = any (public.solo_modules(athlete)))) and public.aal_ok();
$$;
-- Le ricette proprie: il ricettario di un autonomo è il suo.
create or replace function public.follows_nutrition_of(professional uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from care_links l where l.athlete_id = auth.uid() and l.professional_id = professional
      and l.status = 'active' and 'nutrition' = any (l.modules))
    or (professional = auth.uid() and 'nutrition' = any (public.solo_modules(professional)));
$$;
create or replace function public.is_app_member() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_master()
    or exists (select 1 from profiles where id = auth.uid() and role = 'professional')
    or exists (select 1 from care_links where athlete_id = auth.uid() and status = 'active')
    or exists (select 1 from solo_athletes where athlete_id = auth.uid() and active));
$$;

-- La scheda e la dieta scritte da un coach restano come le ha lasciate: l'atleta le usa, e per cambiarle ne fa una copia.
create or replace function public.not_my_coachs_program(program uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select not exists (select 1 from programs where id = program and athlete_id = auth.uid() and professional_id <> auth.uid());
$$;
revoke all on function public.not_my_coachs_program(uuid) from public, anon;
grant execute on function public.not_my_coachs_program(uuid) to authenticated;
create policy programs_solo_update on public.programs as restrictive for update to authenticated
  using (athlete_id <> (select auth.uid()) or professional_id = (select auth.uid()));
create policy programs_solo_delete on public.programs as restrictive for delete to authenticated
  using (athlete_id <> (select auth.uid()) or professional_id = (select auth.uid()));
-- Le bozze che il coach non ha mai consegnato non si vedono nemmeno dopo.
create policy programs_solo_drafts on public.programs as restrictive for select to authenticated
  using (athlete_id <> (select auth.uid()) or status <> 'draft' or professional_id = (select auth.uid()));
create policy sessions_solo_insert on public.program_sessions as restrictive for insert to authenticated with check (public.not_my_coachs_program(program_id));
create policy sessions_solo_update on public.program_sessions as restrictive for update to authenticated using (public.not_my_coachs_program(program_id));
create policy sessions_solo_delete on public.program_sessions as restrictive for delete to authenticated using (public.not_my_coachs_program(program_id));
create policy session_exercises_solo_insert on public.session_exercises as restrictive for insert to authenticated
  with check (public.not_my_coachs_program((select s.program_id from public.program_sessions s where s.id = session_id)));
create policy session_exercises_solo_update on public.session_exercises as restrictive for update to authenticated
  using (public.not_my_coachs_program((select s.program_id from public.program_sessions s where s.id = session_id)));
create policy session_exercises_solo_delete on public.session_exercises as restrictive for delete to authenticated
  using (public.not_my_coachs_program((select s.program_id from public.program_sessions s where s.id = session_id)));
create policy nutrition_plans_solo_drafts on public.nutrition_plans as restrictive for select to authenticated
  using (athlete_id <> (select auth.uid()) or status <> 'draft' or created_by = (select auth.uid()));
create policy nutrition_plans_solo_delete on public.nutrition_plans as restrictive for delete to authenticated
  using (athlete_id <> (select auth.uid()) or created_by = (select auth.uid()));

-- Chi attiva la propria scheda lo sa già: niente avviso «Nuova scheda».
create or replace function public.on_program_active() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and old.status is distinct from 'active' and new.athlete_id is distinct from auth.uid() then
    perform public.notify(new.athlete_id, 'program_active', 'Nuova scheda di allenamento', new.name, '/allenamento');
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------- 3. Check-in
-- Chi si allena da solo e ha un coach solo per l'alimentazione tiene il check-in completo.
create or replace function public.is_nutrition_only(athlete uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(bool_or('nutrition' = any(modules)) and not bool_or('training' = any(modules)), false)
    and not 'training' = any (public.solo_modules(athlete))
  from care_links where athlete_id = athlete and status = 'active';
$$;
revoke all on function public.is_nutrition_only(uuid) from public, anon, authenticated;

-- Poche domande per cominciare: peso, sonno, energia e note. Le altre le aggiunge da «Il mio check-in».
create or replace function public.solo_checkin_default() returns jsonb
language sql immutable set search_path = public as $$
  select '{"morning":["weight","sleep_hours","sleep_quality","energy"],"evening":["day_notes"],
    "weekly":[{"key":"weight","required":true,"locked":false},{"key":"sleep_hours","required":true,"locked":false},
      {"key":"workouts_done","required":true,"locked":false}],"weekday":0,"chosen":true}'::jsonb;
$$;
revoke all on function public.solo_checkin_default() from public, anon, authenticated;

-- A chi arrivano i promemoria del check-in: chi è seguito e non è in pausa, e chi se lo gestisce da solo.
create or replace function public.checkin_people() returns setof uuid
language sql stable security definer set search_path = public as $$
  select l.athlete_id from care_links l where l.status = 'active' and l.pause_state is null and 'checkin' = any (l.modules)
  union
  select s.athlete_id from solo_athletes s where s.active and 'checkin' = any (public.solo_modules(s.athlete_id));
$$;
revoke all on function public.checkin_people() from public, anon, authenticated;

-- Identica a 20261211016000, tranne l'elenco delle persone dei primi due giri.
create or replace function public.promemoria_run(at_time timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  local timestamp := at_time at time zone 'Europe/Rome';
  today date := local::date;
  n int := 0;
  r record;
  missing int;
  yest int;
  who int;
  tt jsonb;
  at_ev time;
  at_mo time;
begin
  -- Sera: check-out prima di dormire.
  for r in
    select p.uid, s.bed_at as bed
    from checkin_people() p(uid)
    join checkin_settings c on c.athlete_id = p.uid
    left join reminder_settings s on s.user_id = p.uid
    where coalesce(s.checkin_on, true)
      and (s.checkin_sent_on is null or s.checkin_sent_on < today)
  loop
    tt := times_for_day(r.uid, today);
    -- Il check-out della sera dagli orari della giornata; se manca, mezz'ora prima di dormire.
    at_ev := coalesce(hm_of(tt, 'checkin:evening'), evening_reminder_at(coalesce(hm_of(tt, 'pref:dormire'), r.bed, '23:00'::time)));
    continue when local::time - at_ev < interval '0' or local::time - at_ev >= interval '1 hour';
    missing := report_missing(r.uid, today, null);
    insert into reminder_settings (user_id, checkin_sent_on) values (r.uid, today)
      on conflict (user_id) do update set checkin_sent_on = today;
    if missing > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'reminder', 'Check-out di oggi',
        case when missing = 1 then 'Prima di dormire manca ancora una voce. Bastano pochi secondi.'
             else 'Prima di dormire mancano ancora ' || missing || ' voci. Bastano un paio di minuti.' end,
        '/report?flusso=sera', at_time);
      n := n + 1;
    end if;
  end loop;

  -- Mattina, appena sveglio: check-in nuovo e, se manca, il check-out di ieri.
  for r in
    select p.uid, s.wake_at as wake
    from checkin_people() p(uid)
    join checkin_settings c on c.athlete_id = p.uid
    left join reminder_settings s on s.user_id = p.uid
    where coalesce(s.checkin_on, true)
      and (s.morning_sent_on is null or s.morning_sent_on < today)
  loop
    at_mo := coalesce(hm_of(times_for_day(r.uid, today), 'checkin:morning'), r.wake, '07:00'::time);
    continue when local::time - at_mo < interval '0' or local::time - at_mo >= interval '2 hours';
    missing := report_missing(r.uid, today, 'morning');
    yest := report_missing(r.uid, today - 1, null);
    insert into reminder_settings (user_id, morning_sent_on) values (r.uid, today)
      on conflict (user_id) do update set morning_sent_on = today;
    if missing > 0 or yest > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'reminder',
        case when yest > 0 then 'Buongiorno: il report di ieri' else 'Buongiorno: check-in' end,
        case when yest > 0 and missing > 0 then 'Completa il check-out di ieri e poi il check-in di stamattina.'
             when yest > 0 then 'Manca ancora qualcosa del check-out di ieri. Lo chiudi in un minuto.'
             else 'Appena sveglio: il check-in di stamattina ti aspetta.' end,
        case when yest > 0 then '/report?giorno=' || to_char(today - 1, 'YYYY-MM-DD') || '&flusso=sera' else '/report?flusso=mattina' end,
        at_time);
      n := n + 1;
    end if;
  end loop;

  -- Riepilogo del coach: nel giorno scelto, dall'ora scelta, una volta.
  for r in
    select s.user_id as uid, s.digest_sent_on as last
    from reminder_settings s
    join profiles p on p.id = s.user_id and p.role = 'professional'
    where s.digest_weekday = extract(dow from local)::int
      and (s.digest_sent_on is null or s.digest_sent_on < today)
      and local::time >= s.digest_at
  loop
    update reminder_settings set digest_sent_on = today where user_id = r.uid;
    who := digest_athletes(r.uid, greatest(coalesce(r.last, today - 7), today - 7));
    if who > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'digest', 'Riepilogo della settimana',
        case when who = 1 then 'Un atleta ha delle variazioni da guardare.' else who || ' atleti hanno delle variazioni da guardare.' end,
        '/riepilogo', at_time);
      n := n + 1;
    end if;
  end loop;
  return n;
end;
$$;
revoke all on function public.promemoria_run(timestamptz) from public, anon, authenticated;

-- ---------------------------------------------------------------- 4. Entrare, continuare da soli, lasciare il coach
-- Uso interno: accende l'autonomia dopo le due conferme e prepara il check-in se manca.
create or replace function public.solo_start(p_version text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  insert into solo_athletes (athlete_id, consent_version) values (me, p_version)
    on conflict (athlete_id) do update set active = true, consent_version = excluded.consent_version,
      adult_at = now(), health_consent_at = now(), updated_at = now();
  insert into checkin_settings (athlete_id, config, updated_by) values (me, solo_checkin_default(), me) on conflict (athlete_id) do nothing;
end;
$$;
revoke all on function public.solo_start(text) from public, anon, authenticated;

alter table public.invites drop constraint invites_kind_check;
alter table public.invites add constraint invites_kind_check check (kind in ('athlete', 'professional', 'solo'));

-- Invito di un autonomo: lo crea solo il master (la policy di inserimento già lo garantisce), senza coach e senza studio.
create or replace function public.master_invite_solo(p_email text, p_name text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  mail text := lower(trim(coalesce(p_email, '')));
  tok uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email'; end if;
  if exists (select 1 from auth.users u join profiles p on p.id = u.id where lower(u.email) = mail and p.role = 'professional') then
    raise exception 'already_professional';
  end if;
  if exists (select 1 from auth.users u join care_links l on l.athlete_id = u.id where lower(u.email) = mail and l.status = 'active')
    or exists (select 1 from auth.users u join solo_athletes s on s.athlete_id = u.id where lower(u.email) = mail and s.active) then
    raise exception 'already_linked';
  end if;
  update invites set expires_at = now() + interval '7 days', full_name = coalesce(nullif(trim(p_name), ''), full_name)
    where id = (select id from invites where lower(email) = mail and kind = 'solo' and accepted_at is null order by created_at desc limit 1)
    returning token into tok;
  if tok is null then
    insert into invites (email, full_name, invited_by, kind, modules)
    values (mail, trim(coalesce(p_name, '')), auth.uid(), 'solo', array['training', 'nutrition', 'checkin']) returning token into tok;
  end if;
  return tok;
end;
$$;
revoke all on function public.master_invite_solo(text, text) from public, anon;
grant execute on function public.master_invite_solo(text, text) to authenticated;

-- L'invito di un autonomo si accetta solo da accept_solo_invite, con le due conferme: accept_invite creerebbe un coach che non c'è.
create or replace function public.invites_solo_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'solo' and old.accepted_at is null and new.accepted_at is not null
    and coalesce(current_setting('app.solo_invite', true), '') <> new.token::text then
    raise exception 'solo_consent_required';
  end if;
  return new;
end;
$$;
revoke all on function public.invites_solo_guard() from public, anon, authenticated;
create trigger invites_solo_guard before update on public.invites for each row execute function public.invites_solo_guard();
create or replace function public.accept_solo_invite(invite_token uuid, adult boolean, health boolean, version text) returns void
language plpgsql security definer set search_path = public as $$
declare inv invites%rowtype;
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  select * into inv from invites where token = invite_token for update;
  if not found or inv.kind <> 'solo' then raise exception 'invite_not_found'; end if;
  if inv.accepted_at is not null then raise exception 'invite_already_used'; end if;
  if inv.expires_at < now() then raise exception 'invite_expired'; end if;
  if lower(inv.email) <> lower(coalesce(auth.jwt() ->> 'email', '')) then raise exception 'invite_email_mismatch'; end if;
  if not coalesce(adult, false) then raise exception 'adult_required'; end if;
  if not coalesce(health, false) then raise exception 'solo_consent_required'; end if;
  if (select role from profiles where id = auth.uid()) <> 'athlete' then raise exception 'solo_not_athlete'; end if;
  perform solo_start(version);
  -- Finché l'accordo sui dati con il fornitore dell'IA non c'è, un autonomo parte senza IA: la accende il master, persona per persona.
  update ai_access set meal_text = false, meal_photo = false, label = false, recipe = false, program = false, ask = false, voice = false, summary = false, diet = false,
    updated_at = now() where athlete_id = auth.uid();
  perform set_config('app.solo_invite', inv.token::text, true);
  update invites set accepted_at = now(), accepted_by = auth.uid() where id = inv.id;
  update profiles set full_name = inv.full_name where id = auth.uid() and full_name = '' and inv.full_name <> '';
end;
$$;
revoke all on function public.accept_solo_invite(uuid, boolean, boolean, text) from public, anon;
grant execute on function public.accept_solo_invite(uuid, boolean, boolean, text) to authenticated;

-- Chi era seguito e non lo è più continua da solo, con tutto il suo storico.
create or replace function public.go_solo(adult boolean, health boolean, version text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not_authenticated'; end if;
  if not (select open from solo_config) then raise exception 'solo_closed'; end if;
  if (select role from profiles where id = auth.uid()) is distinct from 'athlete'
    or not exists (select 1 from care_links where athlete_id = auth.uid() and status = 'ended') then raise exception 'forbidden'; end if;
  if not coalesce(adult, false) then raise exception 'adult_required'; end if;
  if not coalesce(health, false) then raise exception 'solo_consent_required'; end if;
  perform solo_start(version);
end;
$$;
revoke all on function public.go_solo(boolean, boolean, text) from public, anon;
grant execute on function public.go_solo(boolean, boolean, text) to authenticated;

-- «Interrompi»: da quel momento il coach non vede più niente; lo storico dell'atleta resta dov'è.
-- Solo per chi può poi continuare da solo: chi non può, resterebbe con un'app che non sa più usare.
create or replace function public.leave_coach(link uuid) returns void
language plpgsql security definer set search_path = public as $$
declare l care_links%rowtype; who text;
begin
  select * into l from care_links where id = link and athlete_id = auth.uid() and status = 'active' for update;
  if not found then raise exception 'link_not_found'; end if;
  if not exists (select 1 from solo_athletes where athlete_id = auth.uid() and active) and not (select open from solo_config) then
    raise exception 'solo_closed';
  end if;
  update care_links set status = 'ended', ended_at = now() where id = l.id;
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = auth.uid();
  perform notify(l.professional_id, 'notice', who || ' ha interrotto il percorso con te',
    'Da ora non vedi più i suoi dati. Se cambia idea, può accettare un nuovo invito.', '/atleti');
end;
$$;
revoke all on function public.leave_coach(uuid) from public, anon;
grant execute on function public.leave_coach(uuid) to authenticated;

-- Cosa deve sapere l'app di una persona: la sua situazione, o quella di chi il master sta assistendo.
create or replace function public.solo_for(target uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare who uuid := coalesce(target, auth.uid()); s solo_athletes%rowtype;
begin
  if who is null or (who is distinct from auth.uid() and not public.is_master()) then return '{}'::jsonb; end if;
  select * into s from solo_athletes where athlete_id = who and active;
  return jsonb_build_object('solo', s.athlete_id is not null, 'modules', to_jsonb(solo_modules(who)), 'support_until', s.support_until,
    'followed', exists (select 1 from care_links where athlete_id = who and status = 'active'),
    'can_leave', s.athlete_id is not null or (select open from solo_config),
    'can_start', s.athlete_id is null and (select open from solo_config)
      and exists (select 1 from care_links where athlete_id = who and status = 'ended')
      and exists (select 1 from profiles where id = who and role = 'athlete'));
end;
$$;
revoke all on function public.solo_for(uuid) from public, anon;
grant execute on function public.solo_for(uuid) to authenticated;

-- Prima di accettare un coach si legge cosa vedrà: servono i moduli dell'invito.
create or replace function public.invite_modules(invite_token uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select modules from invites where token = invite_token and accepted_at is null and expires_at > now();
$$;
revoke all on function public.invite_modules(uuid) from public;
grant execute on function public.invite_modules(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 5. Marchio
-- Chi non è seguito da nessuno non porta più il marchio dello studio di prima.
create or replace function public.brand_for(target uuid default null)
returns table (studio_id uuid, brand_name text, tagline text, accent text, logo_light_url text, logo_dark_url text, icon_url text)
language plpgsql stable security definer set search_path = public as $$
declare
  who uuid := coalesce(target, auth.uid());
  s uuid;
begin
  if who is null or (who <> auth.uid() and not public.is_master()) then return; end if;
  if exists (select 1 from solo_athletes a where a.athlete_id = who and a.active)
    and not exists (select 1 from care_links l where l.athlete_id = who and l.status = 'active') then return; end if;
  s := public.studio_of(who);
  if s is null then
    select coalesce(l.studio_id, public.studio_of(l.professional_id)) into s
    from care_links l where l.athlete_id = who and l.status = 'active'
      and coalesce(l.studio_id, public.studio_of(l.professional_id)) is not null
    order by ('training' = any (l.modules)) desc, l.started_at limit 1;
  end if;
  if s is null then return; end if;
  return query select * from public.studio_brand(s);
end;
$$;

-- ---------------------------------------------------------------- 6. La Gestione vede i dati solo se l'atleta lo permette
create or replace function public.solo_support(days int) returns timestamptz
language plpgsql security definer set search_path = public as $$
declare t timestamptz := case when coalesce(days, 0) > 0 then now() + make_interval(days => least(days, 30)) end;
begin
  update solo_athletes set support_until = t, updated_at = now() where athlete_id = auth.uid() and active;
  if not found then raise exception 'forbidden'; end if;
  return t;
end;
$$;
revoke all on function public.solo_support(int) from public, anon;
grant execute on function public.solo_support(int) to authenticated;

-- Autonomi, non seguiti da un coach, che in questo momento non hanno dato il permesso.
create or replace function public.solo_private() returns setof uuid
language sql stable security definer rows 20 set search_path = public as $$
  select s.athlete_id from solo_athletes s
  where s.active and coalesce(s.support_until, '-infinity') < now()
    and not exists (select 1 from care_links l where l.athlete_id = s.athlete_id and l.status = 'active');
$$;
revoke all on function public.solo_private() from public, anon;
grant execute on function public.solo_private() to authenticated;

-- Vale per ogni tabella con i dati di un atleta. Restano leggibili solo l'uso dell'IA, i consensi e i collegamenti: niente di personale sulla salute.
do $$
declare t text;
begin
  for t in select c.relname from pg_class c join pg_attribute a on a.attrelid = c.oid and a.attname = 'athlete_id' and not a.attisdropped
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
      and c.relname not in ('solo_athletes', 'ai_access', 'ai_usage', 'ai_consents', 'care_links')
  loop
    execute format('create policy %I on public.%I as restrictive for select to authenticated using (not (select public.is_master()) or athlete_id not in (select public.solo_private()))',
      t || '_solo_private', t);
  end loop;
end;
$$;
create policy nutrition_pdfs_solo_private on storage.objects as restrictive for select to authenticated
  using (bucket_id <> 'nutrition-pdfs' or not public.is_master() or public.nutrition_pdf_athlete(name) not in (select public.solo_private()));

-- Le funzioni del master saltano le regole qui sopra: quelle che mostrano o cambiano giornate e sedute si fermano da sole.
create or replace function public.solo_private_check(target uuid) returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if target in (select solo_private()) then raise exception 'solo_private'; end if;
end;
$$;
revoke all on function public.solo_private_check(uuid) from public, anon, authenticated;
-- Identiche a 20261224100500, con il controllo in più.
create or replace function public.master_records(target uuid)
returns table (kind text, id uuid, day date, label text, status text, updated_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  perform solo_private_check(target);
  return query select * from (
    (select 'daily'::text, d.id, d.day, d.moment, d.status, d.updated_at from daily_entries d where d.athlete_id = target order by d.day desc limit 40)
    union all
    (select 'weekly'::text, w.id, w.week_end, ''::text, w.status, w.updated_at from weekly_checkins w where w.athlete_id = target order by w.week_end desc limit 12)
    union all
    (select 'workout'::text, l.id, l.performed_on, l.session_name, l.status, l.client_updated_at from workout_logs l where l.athlete_id = target order by l.performed_on desc limit 30)
  ) x(kind, id, day, label, status, updated_at) order by 3 desc, 6 desc;
end;
$$;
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
  perform solo_private_check(coalesce((select athlete_id from daily_entries where id = p_id), (select athlete_id from workout_logs where id = p_id),
    (select athlete_id from weekly_checkins where id = p_id)));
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

create or replace function public.master_view_as(target uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  perform solo_private_check(target);
  perform master_log_add('view_as', p.id, p.full_name, jsonb_build_object('role', p.role)) from profiles p where p.id = target;
end;
$$;

-- ---------------------------------------------------------------- 7. IA: limiti propri per chi è da solo
create or replace function public.is_alone(who uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from solo_athletes where athlete_id = who and active)
    and not exists (select 1 from care_links where athlete_id = who and status = 'active');
$$;
revoke all on function public.is_alone(uuid) from public, anon, authenticated;
-- Come in 20261225110000, con i limiti di solo_config per chi non ha un coach e un tetto comune a tutti loro.
create or replace function public.ai_meal_begin(p_athlete uuid, p_kind text, p_request text, p_subject uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c ai_config; own solo_config; alone boolean; a ai_access; mine int; everyone int; lim int; today date := (now() at time zone 'Europe/Rome')::date; new_id uuid;
begin
  if p_kind is null or p_kind not in ('text', 'photo', 'label', 'recipe', 'video', 'program', 'query', 'voice', 'summary', 'diet') then
    return jsonb_build_object('ok', false, 'reason', 'bad_kind');
  end if;
  select * into c from ai_config where id;
  select * into a from ai_access where athlete_id = p_athlete;
  if not c.enabled or a.athlete_id is null then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'photo' and not (a.meal_photo and c.photo_enabled) then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
  if not (case p_kind when 'text' then a.meal_text when 'photo' then a.meal_photo when 'label' then a.label when 'program' then a.program when 'diet' then a.diet
    when 'query' then a.ask when 'voice' then a.voice when 'summary' then a.summary else a.recipe end) then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  if p_kind in ('label', 'recipe', 'video', 'program', 'diet') and not c.photo_enabled then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
  if p_kind in ('voice', 'summary') then
    if p_subject is null or not (p_subject = p_athlete or exists (select 1 from care_links l
      where l.athlete_id = p_subject and l.professional_id = p_athlete and l.status = 'active'
        and (p_kind = 'voice' or 'checkin' = any (l.modules)))) then
      return jsonb_build_object('ok', false, 'reason', 'disabled');
    end if;
    if not exists (select 1 from ai_consents k where k.athlete_id = p_subject and k.granted) then
      return jsonb_build_object('ok', false, 'reason', 'no_consent');
    end if;
  end if;
  perform pg_advisory_xact_lock(hashtext('ai_meal'), hashtext(p_athlete::text));
  if exists (select 1 from ai_usage where athlete_id = p_athlete and request_id = p_request) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;
  if exists (select 1 from ai_usage where athlete_id = p_athlete and status = 'pending'
    and created_at > now() - case when kind in ('video', 'program', 'diet') then interval '150 seconds' else interval '60 seconds' end) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  lim := case when public.ai_bucket(p_kind) = 'meal' then c.per_athlete_daily else c.tools_daily end;
  alone := public.is_alone(p_athlete);
  if alone then
    select * into own from solo_config;
    lim := least(lim, case public.ai_bucket(p_kind) when 'meal' then own.ai_meals_daily when 'query' then own.ai_questions_daily else own.ai_tools_daily end);
    if p_kind in ('program', 'diet') then
      select count(*) into mine from ai_usage where athlete_id = p_athlete and day = today and status <> 'error' and kind in ('program', 'diet');
      if mine >= own.ai_programs_daily then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', mine, 'limit', own.ai_programs_daily); end if;
    end if;
  end if;
  select count(*) into mine from ai_usage where athlete_id = p_athlete and day = today and status <> 'error'
    and public.ai_bucket(kind) = public.ai_bucket(p_kind);
  if mine >= lim then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', mine, 'limit', lim); end if;
  perform pg_advisory_xact_lock(hashtext('ai_meal_global'));
  select count(*) into everyone from ai_usage where day = today and status <> 'error';
  if everyone >= c.global_daily then return jsonb_build_object('ok', false, 'reason', 'global_quota'); end if;
  if alone then
    select count(*) into everyone from ai_usage u where u.day = today and u.status <> 'error' and public.is_alone(u.athlete_id);
    if everyone >= own.ai_global_daily then return jsonb_build_object('ok', false, 'reason', 'global_quota'); end if;
  end if;
  insert into ai_usage (athlete_id, day, kind, request_id) values (p_athlete, today, p_kind, p_request) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'used', mine + 1, 'limit', lim);
end;
$$;
create or replace function public.ai_tools_status()
returns table (label_ok boolean, recipe_ok boolean, program_ok boolean, ask_ok boolean, voice_ok boolean, summary_ok boolean, diet_ok boolean, used int, daily_limit int)
language sql stable security definer set search_path = public as $$
  select coalesce(c.enabled and c.photo_enabled and a.label, false),
    coalesce(c.enabled and c.photo_enabled and a.recipe, false),
    coalesce(c.enabled and c.photo_enabled and a.program, false),
    coalesce(c.enabled and a.ask, false), coalesce(c.enabled and a.voice, false), coalesce(c.enabled and a.summary, false),
    coalesce(c.enabled and c.photo_enabled and a.diet, false),
    (select count(*)::int from ai_usage u where u.athlete_id = auth.uid()
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error' and public.ai_bucket(u.kind) = 'tool'),
    case when public.is_alone(auth.uid()) then least(c.tools_daily, (select ai_tools_daily from solo_config)) else c.tools_daily end
  from ai_config c left join ai_access a on a.athlete_id = auth.uid()
$$;

-- ---------------------------------------------------------------- 8. Elimina il mio account
-- Solo per chi è autonomo e non seguito: chi ha un coach interrompe prima il percorso. I file si tolgono prima dall'app,
-- perché lo spazio dei file non si svuota dal database: se ne resta uno, l'eliminazione si ferma e non perde niente.
create or replace function public.my_files() returns table (bucket text, name text)
language sql stable security definer set search_path = public as $$
  select o.bucket_id, o.name from storage.objects o
  where auth.uid() is not null and ((o.bucket_id = 'nutrition-pdfs' and split_part(o.name, '/', 1) = auth.uid()::text)
    or (o.bucket_id = 'avatars' and split_part(o.name, '/', 1) = auth.uid()::text)
    or (o.bucket_id in ('chat-audio', 'chat-photos') and o.owner = auth.uid())
    or (o.bucket_id = 'community' and split_part(o.name, '/', 2) = auth.uid()::text));
$$;
revoke all on function public.my_files() from public, anon;
grant execute on function public.my_files() to authenticated;

create or replace function public.delete_my_account(confirmation text) returns void
language plpgsql security definer set search_path = public as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'not_authenticated'; end if;
  if not public.aal_ok() then raise exception 'forbidden'; end if;
  if not public.is_alone(me) then raise exception 'solo_only'; end if;
  if upper(trim(coalesce(confirmation, ''))) <> 'ELIMINA' then raise exception 'confirmation_required'; end if;
  if exists (select 1 from my_files()) then raise exception 'files_left'; end if;
  perform set_config('app.delete_person', me::text, true);
  delete from invites where accepted_by = me or lower(email) = (select lower(u.email) from auth.users u where u.id = me);
  perform master_log_add('self_delete', null, 'Atleta autonomo');
  delete from auth.users where id = me;
end;
$$;
revoke all on function public.delete_my_account(text) from public, anon;
grant execute on function public.delete_my_account(text) to authenticated;
