-- Diete da foto, scansioni e file disordinati (Nave 24/12: «deve capire tutto in generale»). Nuovo tipo di lettura: diet.
-- Resta SPENTA per tutti finché Nave non dà l'ok a mandare le diete al fornitore IA (regola 5 di CLAUDE.md). Si accende
-- dalla Gestione › IA, persona per persona, oppure per tutti con una migrazione. Excel, Word, PDF con testo e appunti si
-- leggono comunque sul dispositivo, senza questa voce. Il permesso è della persona, non del ruolo: vale anche per un atleta.
alter table public.ai_access add column diet boolean not null default false;
alter table public.ai_usage drop constraint ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check
  check (kind in ('text', 'photo', 'label', 'recipe', 'video', 'program', 'query', 'voice', 'summary', 'diet'));

-- Uguale a prima, con in più il tipo diet.
create or replace function public.ai_meal_begin(p_athlete uuid, p_kind text, p_request text, p_subject uuid default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c ai_config; a ai_access; mine int; everyone int; lim int; today date := (now() at time zone 'Europe/Rome')::date; new_id uuid;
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

drop function public.ai_tools_status();
create function public.ai_tools_status()
returns table (label_ok boolean, recipe_ok boolean, program_ok boolean, ask_ok boolean, voice_ok boolean, summary_ok boolean, diet_ok boolean, used int, daily_limit int)
language sql stable security definer set search_path = public as $$
  select coalesce(c.enabled and c.photo_enabled and a.label, false),
    coalesce(c.enabled and c.photo_enabled and a.recipe, false),
    coalesce(c.enabled and c.photo_enabled and a.program, false),
    coalesce(c.enabled and a.ask, false), coalesce(c.enabled and a.voice, false), coalesce(c.enabled and a.summary, false),
    coalesce(c.enabled and c.photo_enabled and a.diet, false),
    (select count(*)::int from ai_usage u where u.athlete_id = auth.uid()
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error' and public.ai_bucket(u.kind) = 'tool'),
    c.tools_daily
  from ai_config c left join ai_access a on a.athlete_id = auth.uid()
$$;
revoke execute on function public.ai_tools_status() from public, anon;
grant execute on function public.ai_tools_status() to authenticated;

drop function public.ai_access_list();
create function public.ai_access_list()
returns table (user_id uuid, name text, meal_text boolean, meal_photo boolean, label boolean, recipe boolean, program boolean, ask boolean, voice boolean, summary boolean, diet boolean, used_today int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query select a.athlete_id, coalesce(nullif(p.full_name, ''), 'Senza nome'), a.meal_text, a.meal_photo, a.label, a.recipe, a.program, a.ask, a.voice, a.summary, a.diet,
    (select count(*)::int from ai_usage u where u.athlete_id = a.athlete_id
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error')
  from ai_access a join profiles p on p.id = a.athlete_id order by 2;
end;
$$;
revoke execute on function public.ai_access_list() from public, anon;
grant execute on function public.ai_access_list() to authenticated;
