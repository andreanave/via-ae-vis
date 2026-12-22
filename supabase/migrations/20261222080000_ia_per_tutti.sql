-- IA anche per le ricette dai video e per le schede di allenamento (Nave 21/12: "portare avanti anche dove può servire
-- l'integrazione con l'IA, sempre attraverso un'IA attualmente gratuita").
--   video   = ricetta dall'audio di un video (stesso permesso delle ricette: ai_access.recipe)
--   program = scheda di allenamento da foto, PDF o testo, per il coach che la porta nell'app
-- Stesse quote di etichette e ricette (tools_daily). Nessun testo, foto o audio viene salvato: solo conteggi e secondi.

-- Nave 21/12 sera: l'IA si apre a tutti, non solo agli account di prova, con limiti più alti. In più:
--   query   = «Chiedi ai dati» del coach: l'IA traduce la domanda, i dati li cerca l'app (nessun dato esce)
--   voice   = trascrizione dei vocali in chat
--   summary = riassunto della settimana per il coach
-- Vocali e riassunto leggono dati di salute: servono il consenso dell'atleta (ai_consents) e il legame con lui.

alter table public.ai_access
  add column program boolean not null default false,
  add column ask boolean not null default false,
  add column voice boolean not null default false,
  add column summary boolean not null default false;
alter table public.ai_usage add column audio_s int check (audio_s >= 0);
alter table public.ai_usage drop constraint ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('text', 'photo', 'label', 'recipe', 'video', 'program', 'query', 'voice', 'summary'));

-- ---------------------------------------------------------------- Consenso dell'atleta
create table public.ai_consents (
  athlete_id uuid primary key references public.profiles (id) on delete cascade,
  granted boolean not null,
  updated_at timestamptz not null default now()
);
alter table public.ai_consents enable row level security;
-- Lo dà e lo toglie solo l'atleta. Chi lo segue vede se c'è, il master pure.
create policy ai_consents_read on public.ai_consents for select to authenticated
  using (athlete_id = (select auth.uid()) or (select public.is_master())
    or exists (select 1 from care_links l where l.athlete_id = ai_consents.athlete_id and l.professional_id = (select auth.uid()) and l.status = 'active'));
create policy ai_consents_insert on public.ai_consents for insert to authenticated with check (athlete_id = (select auth.uid()));
create policy ai_consents_update on public.ai_consents for update to authenticated
  using (athlete_id = (select auth.uid())) with check (athlete_id = (select auth.uid()));
grant select, insert, update on public.ai_consents to authenticated;

-- ---------------------------------------------------------------- Accesa per tutti
-- Una riga per ogni persona, anche per chi arriva dopo: il master può comunque spegnere una voce o una persona.
create or replace function public.ai_access_default() returns trigger
language plpgsql security definer set search_path = public as $$
declare pro boolean := new.role = 'professional';
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then return new; end if;
  insert into ai_access (athlete_id, meal_text, meal_photo, label, recipe, voice, program, ask, summary, enabled_by)
  values (new.id, not pro, not pro, true, true, true, pro, pro, pro, null)
  on conflict (athlete_id) do update set program = pro, ask = pro, summary = pro, updated_at = now();
  return new;
end;
$$;
revoke execute on function public.ai_access_default() from public, anon, authenticated;
create trigger profiles_ai_access after insert or update of role on public.profiles
  for each row execute function public.ai_access_default();

insert into public.ai_access (athlete_id, meal_text, meal_photo, label, recipe, voice, program, ask, summary, enabled_by)
select p.id, p.role <> 'professional', p.role <> 'professional', true, true, true,
  p.role = 'professional', p.role = 'professional', p.role = 'professional', null
from public.profiles p
on conflict (athlete_id) do update set voice = true, program = excluded.program, ask = excluded.ask, summary = excluded.summary,
  meal_text = ai_access.meal_text or excluded.meal_text, meal_photo = ai_access.meal_photo or excluded.meal_photo,
  label = true, recipe = true, updated_at = now();

-- Limiti più alti (Nave 21/12). Il tetto vero resta la quota gratuita del fornitore: 10.000 neuroni, circa 700 letture brevi al giorno.
alter table public.ai_config alter column per_athlete_daily set default 15;
alter table public.ai_config alter column tools_daily set default 60;
alter table public.ai_config alter column global_daily set default 700;
update public.ai_config set per_athlete_daily = greatest(per_athlete_daily, 15), tools_daily = greatest(tools_daily, 60),
  global_daily = greatest(global_daily, 700), updated_at = now() where id;

-- ---------------------------------------------------------------- Inizio lettura
-- Tre quote separate per persona: pasti (per_athlete_daily), domande ai dati e tutto il resto (tools_daily ciascuna).
create or replace function public.ai_bucket(p_kind text) returns text language sql immutable set search_path = public as $$
  select case when p_kind in ('text', 'photo') then 'meal' when p_kind = 'query' then 'query' else 'tool' end $$;

-- p_subject: l'atleta di cui si leggono i dati, obbligatorio per vocali e riassunto.
drop function public.ai_meal_begin(uuid, text, text);
create function public.ai_meal_begin(p_athlete uuid, p_kind text, p_request text, p_subject uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c ai_config; a ai_access; mine int; everyone int; lim int; today date := (now() at time zone 'Europe/Rome')::date; new_id uuid;
begin
  if p_kind is null or p_kind not in ('text', 'photo', 'label', 'recipe', 'video', 'program', 'query', 'voice', 'summary') then
    return jsonb_build_object('ok', false, 'reason', 'bad_kind');
  end if;
  select * into c from ai_config where id;
  select * into a from ai_access where athlete_id = p_athlete;
  if not c.enabled or a.athlete_id is null then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'photo' and not (a.meal_photo and c.photo_enabled) then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
  if not (case p_kind when 'text' then a.meal_text when 'photo' then a.meal_photo when 'label' then a.label when 'program' then a.program
    when 'query' then a.ask when 'voice' then a.voice when 'summary' then a.summary else a.recipe end) then
    return jsonb_build_object('ok', false, 'reason', 'disabled');
  end if;
  if p_kind in ('label', 'recipe', 'video', 'program') and not c.photo_enabled then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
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
    and created_at > now() - case when kind in ('video', 'program') then interval '150 seconds' else interval '60 seconds' end) then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  lim := case when public.ai_bucket(p_kind) = 'meal' then c.per_athlete_daily else c.tools_daily end;
  select count(*) into mine from ai_usage where athlete_id = p_athlete and day = today and status <> 'error'
    and public.ai_bucket(kind) = public.ai_bucket(p_kind);
  if mine >= lim then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', mine, 'limit', lim); end if;
  perform pg_advisory_xact_lock(hashtext('ai_meal_global'));
  select count(*) into everyone from ai_usage where day = today and status <> 'error';
  if everyone >= c.global_daily then return jsonb_build_object('ok', false, 'reason', 'global_quota'); end if;
  insert into ai_usage (athlete_id, day, kind, request_id) values (p_athlete, today, p_kind, p_request) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'used', mine + 1, 'limit', lim);
end;
$$;
revoke execute on function public.ai_meal_begin(uuid, text, text, uuid) from public, anon, authenticated;

-- Fine lettura: in più i secondi di audio trascritti. Il parametro nuovo è facoltativo, così la funzione estimate-meal non cambia.
drop function public.ai_meal_finish(uuid, text, text, int, int, int);
create function public.ai_meal_finish(p_id uuid, p_status text, p_provider text, p_tokens_in int, p_tokens_out int, p_ms int, p_audio_s int default null)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('ok', 'invalid', 'error', 'unreadable') then raise exception 'bad_status'; end if;
  update ai_usage set status = p_status, provider = left(coalesce(p_provider, ''), 40),
    tokens_in = greatest(p_tokens_in, 0), tokens_out = greatest(p_tokens_out, 0), ms = greatest(p_ms, 0),
    audio_s = nullif(greatest(p_audio_s, 0), 0)
  where id = p_id and status = 'pending';
end;
$$;
revoke execute on function public.ai_meal_finish(uuid, text, text, int, int, int, int) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ai_meal_begin(uuid, text, text, uuid) to service_role;
    grant execute on function public.ai_meal_finish(uuid, text, text, int, int, int, int) to service_role;
  end if;
end $$;

drop function public.ai_tools_status();
create function public.ai_tools_status()
returns table (label_ok boolean, recipe_ok boolean, program_ok boolean, ask_ok boolean, voice_ok boolean, summary_ok boolean, used int, daily_limit int)
language sql stable security definer set search_path = public as $$
  select coalesce(c.enabled and c.photo_enabled and a.label, false),
    coalesce(c.enabled and c.photo_enabled and a.recipe, false),
    coalesce(c.enabled and c.photo_enabled and a.program, false),
    coalesce(c.enabled and a.ask, false), coalesce(c.enabled and a.voice, false), coalesce(c.enabled and a.summary, false),
    (select count(*)::int from ai_usage u where u.athlete_id = auth.uid()
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error' and public.ai_bucket(u.kind) = 'tool'),
    c.tools_daily
  from ai_config c left join ai_access a on a.athlete_id = auth.uid()
$$;
revoke execute on function public.ai_tools_status() from public, anon;
grant execute on function public.ai_tools_status() to authenticated;

drop function public.ai_access_list();
create function public.ai_access_list()
returns table (user_id uuid, name text, meal_text boolean, meal_photo boolean, label boolean, recipe boolean, program boolean, ask boolean, voice boolean, summary boolean, used_today int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query select a.athlete_id, coalesce(nullif(p.full_name, ''), 'Senza nome'), a.meal_text, a.meal_photo, a.label, a.recipe, a.program, a.ask, a.voice, a.summary,
    (select count(*)::int from ai_usage u where u.athlete_id = a.athlete_id
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error')
  from ai_access a join profiles p on p.id = a.athlete_id order by 2;
end;
$$;
revoke execute on function public.ai_access_list() from public, anon;
grant execute on function public.ai_access_list() to authenticated;

drop function public.ai_usage_summary(int);
create function public.ai_usage_summary(p_days int default 30)
returns table (day date, kind text, status text, provider text, analyses int, athletes int, tokens_in bigint, tokens_out bigint, audio_s bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query select u.day, u.kind, u.status, u.provider, count(*)::int, count(distinct u.athlete_id)::int,
    coalesce(sum(u.tokens_in), 0)::bigint, coalesce(sum(u.tokens_out), 0)::bigint, coalesce(sum(u.audio_s), 0)::bigint
  from ai_usage u where u.day > (now() at time zone 'Europe/Rome')::date - greatest(least(p_days, 365), 1)
  group by u.day, u.kind, u.status, u.provider order by u.day desc, u.kind, u.status, max(u.created_at) desc;
end;
$$;
revoke execute on function public.ai_usage_summary(int) from public, anon;
grant execute on function public.ai_usage_summary(int) to authenticated;
