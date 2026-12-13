-- IA anche per etichette e ricette (Nave 13/12, dopo il collaudo dei pasti: "possiamo provare ad usare questa AI
-- anche per le altre funzioni, teniamo sotto controllo i consumi").
--   label  = valori per 100 g dalla foto della tabella nutrizionale (prodotto, nessun dato della persona)
--   recipe = ricetta dagli screenshot di un post (ingredienti, dosi, passaggi)
-- Stessa edge function di base, stessi conteggi in ai_usage, quota del giorno separata da quella dei pasti.
-- Chi la usa lo decide sempre il master in ai_access (anche coach e master stessi hanno bisogno di una riga).

alter table public.ai_access
  add column label boolean not null default false,
  add column recipe boolean not null default false;

alter table public.ai_config
  add column tools_daily int not null default 20 check (tools_daily between 0 and 200);

alter table public.ai_usage drop constraint ai_usage_kind_check;
alter table public.ai_usage add constraint ai_usage_kind_check check (kind in ('text', 'photo', 'label', 'recipe'));

-- Stessa firma: i pasti (text/photo) contano su per_athlete_daily, etichette e ricette su tools_daily.
create or replace function public.ai_meal_begin(p_athlete uuid, p_kind text, p_request text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c ai_config; a ai_access; mine int; everyone int; lim int; today date := (now() at time zone 'Europe/Rome')::date; new_id uuid;
  tool boolean := p_kind in ('label', 'recipe');
begin
  if p_kind not in ('text', 'photo', 'label', 'recipe') then return jsonb_build_object('ok', false, 'reason', 'bad_kind'); end if;
  select * into c from ai_config where id;
  select * into a from ai_access where athlete_id = p_athlete;
  if not c.enabled or a.athlete_id is null then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'text' and not a.meal_text then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'photo' and not (a.meal_photo and c.photo_enabled) then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
  if p_kind = 'label' and not a.label then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'recipe' and not a.recipe then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if tool and not c.photo_enabled then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
  perform pg_advisory_xact_lock(hashtext('ai_meal'), hashtext(p_athlete::text));
  if exists (select 1 from ai_usage where athlete_id = p_athlete and request_id = p_request) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;
  if exists (select 1 from ai_usage where athlete_id = p_athlete and status = 'pending' and created_at > now() - interval '60 seconds') then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  lim := case when tool then c.tools_daily else c.per_athlete_daily end;
  select count(*) into mine from ai_usage where athlete_id = p_athlete and day = today and status <> 'error'
    and (kind in ('label', 'recipe')) = tool;
  if mine >= lim then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', mine, 'limit', lim); end if;
  perform pg_advisory_xact_lock(hashtext('ai_meal_global'));
  select count(*) into everyone from ai_usage where day = today and status <> 'error';
  if everyone >= c.global_daily then return jsonb_build_object('ok', false, 'reason', 'global_quota'); end if;
  insert into ai_usage (athlete_id, day, kind, request_id) values (p_athlete, today, p_kind, p_request) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'used', mine + 1, 'limit', lim);
end;
$$;
revoke execute on function public.ai_meal_begin(uuid, text, text) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ai_meal_begin(uuid, text, text) to service_role;
  end if;
end $$;

-- Stato per l'app: quali strumenti può usare chi è collegato e quante letture restano oggi.
create or replace function public.ai_tools_status()
returns table (label_ok boolean, recipe_ok boolean, used int, daily_limit int)
language sql stable security definer set search_path = public as $$
  select coalesce(c.enabled and c.photo_enabled and a.label, false),
    coalesce(c.enabled and c.photo_enabled and a.recipe, false),
    (select count(*)::int from ai_usage u where u.athlete_id = auth.uid()
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error' and u.kind in ('label', 'recipe')),
    c.tools_daily
  from ai_config c left join ai_access a on a.athlete_id = auth.uid()
$$;
revoke execute on function public.ai_tools_status() from public, anon;
grant execute on function public.ai_tools_status() to authenticated;

-- Elenco per la console del master: chi ha l'IA e cosa può usare (nome visibile solo al master).
create or replace function public.ai_access_list()
returns table (user_id uuid, name text, meal_text boolean, meal_photo boolean, label boolean, recipe boolean, used_today int)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query select a.athlete_id, coalesce(nullif(p.full_name, ''), 'Senza nome'), a.meal_text, a.meal_photo, a.label, a.recipe,
    (select count(*)::int from ai_usage u where u.athlete_id = a.athlete_id
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error')
  from ai_access a join profiles p on p.id = a.athlete_id order by 2;
end;
$$;
revoke execute on function public.ai_access_list() from public, anon;
grant execute on function public.ai_access_list() to authenticated;

-- Collaudo: etichette e ricette per gli account di prova di Nave, il coach di prova e il master.
insert into public.ai_access (athlete_id, meal_text, meal_photo, label, recipe, enabled_by)
select p.id, false, false, true, true, null from public.profiles p
left join auth.users u on u.id = p.id
where u.email in ('nave@test.it', 'vals@test.it', 'pino@test.it', 'rugge@test.it') or p.is_master
on conflict (athlete_id) do update set label = true, recipe = true, updated_at = now();
