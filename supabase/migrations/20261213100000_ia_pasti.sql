-- Pasto fuori piano stimato con l'IA (Nave 13/12). Il database decide chi può usare l'analisi e quante ne restano:
-- l'IA non scrive nulla qui, la edge function estimate-meal chiama solo ai_meal_begin / ai_meal_finish
-- con la chiave di servizio. Nessun testo, foto o risposta del modello viene salvato: solo conteggi ed esiti.

-- ---------------------------------------------------------------- Impostazioni generali (una riga)
create table public.ai_config (
  id boolean primary key default true check (id),
  enabled boolean not null default false,          -- interruttore generale nel database (oltre al segreto AI_MEAL_ENABLED)
  photo_enabled boolean not null default true,      -- analisi da foto accese o spente per tutti
  per_athlete_daily int not null default 5 check (per_athlete_daily between 0 and 50),
  global_daily int not null default 150 check (global_daily between 0 and 5000),
  updated_at timestamptz not null default now()
);
insert into public.ai_config (id) values (true);
alter table public.ai_config enable row level security;
-- Solo il master la legge e la cambia. Gli atleti sanno se possono usarla da ai_meal_status().
create policy ai_config_master on public.ai_config for all to authenticated
  using (public.is_master()) with check (public.is_master());
grant select, update on public.ai_config to authenticated;

-- ---------------------------------------------------------------- Chi può usarla (spenta per tutti all'inizio)
create table public.ai_access (
  athlete_id uuid primary key references public.profiles (id) on delete cascade,
  meal_text boolean not null default true,
  meal_photo boolean not null default false,
  enabled_by uuid references public.profiles (id) on delete set null default auth.uid(),
  updated_at timestamptz not null default now()
);
create index ai_access_enabled_by on public.ai_access (enabled_by);
alter table public.ai_access enable row level security;
create policy ai_access_read on public.ai_access for select to authenticated
  using (athlete_id = auth.uid() or public.is_master());
create policy ai_access_master_insert on public.ai_access for insert to authenticated with check (public.is_master());
create policy ai_access_master_update on public.ai_access for update to authenticated using (public.is_master()) with check (public.is_master());
create policy ai_access_master_delete on public.ai_access for delete to authenticated using (public.is_master());
grant select, insert, update, delete on public.ai_access to authenticated;

-- ---------------------------------------------------------------- Consumi (solo numeri, niente contenuti)
create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default (now() at time zone 'Europe/Rome')::date,
  kind text not null check (kind in ('text', 'photo')),
  status text not null default 'pending' check (status in ('pending', 'ok', 'invalid', 'error', 'unreadable')),
  request_id text not null check (length(request_id) between 8 and 80),
  provider text not null default '' check (length(provider) <= 40),
  tokens_in int check (tokens_in >= 0),
  tokens_out int check (tokens_out >= 0),
  ms int check (ms >= 0),
  created_at timestamptz not null default now(),
  unique (athlete_id, request_id)
);
create index ai_usage_day on public.ai_usage (day, athlete_id);
alter table public.ai_usage enable row level security;
-- L'atleta vede i propri conteggi, il master tutti. Nessuno scrive dal browser.
create policy ai_usage_read on public.ai_usage for select to authenticated
  using (athlete_id = auth.uid() or public.is_master());
grant select on public.ai_usage to authenticated;

-- ---------------------------------------------------------------- Stato per l'app dell'atleta
create or replace function public.ai_meal_status()
returns table (enabled boolean, text_ok boolean, photo_ok boolean, used int, daily_limit int)
language sql stable security definer set search_path = public as $$
  select coalesce(c.enabled and a.athlete_id is not null, false),
    coalesce(c.enabled and a.meal_text, false),
    coalesce(c.enabled and c.photo_enabled and a.meal_photo, false),
    (select count(*)::int from ai_usage u where u.athlete_id = auth.uid()
      and u.day = (now() at time zone 'Europe/Rome')::date and u.status <> 'error'),
    c.per_athlete_daily
  from ai_config c left join ai_access a on a.athlete_id = auth.uid()
$$;
revoke execute on function public.ai_meal_status() from public, anon;
grant execute on function public.ai_meal_status() to authenticated;

-- ---------------------------------------------------------------- Inizio analisi (solo servizio)
-- Controlla permessi e limiti e prenota l'analisi in un colpo solo. Lo stesso request_id ripetuto
-- (doppio tocco, nuovo tentativo) non consuma un'altra analisi: risponde "duplicate".
create or replace function public.ai_meal_begin(p_athlete uuid, p_kind text, p_request text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare c ai_config; a ai_access; mine int; everyone int; today date := (now() at time zone 'Europe/Rome')::date; new_id uuid;
begin
  if p_kind not in ('text', 'photo') then return jsonb_build_object('ok', false, 'reason', 'bad_kind'); end if;
  select * into c from ai_config where id;
  select * into a from ai_access where athlete_id = p_athlete;
  if not c.enabled or a.athlete_id is null then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'text' and not a.meal_text then return jsonb_build_object('ok', false, 'reason', 'disabled'); end if;
  if p_kind = 'photo' and not (a.meal_photo and c.photo_enabled) then return jsonb_build_object('ok', false, 'reason', 'photo_disabled'); end if;
  -- Un'analisi alla volta per atleta e conteggi coerenti anche con richieste simultanee.
  perform pg_advisory_xact_lock(hashtext('ai_meal'), hashtext(p_athlete::text));
  if exists (select 1 from ai_usage where athlete_id = p_athlete and request_id = p_request) then
    return jsonb_build_object('ok', false, 'reason', 'duplicate');
  end if;
  if exists (select 1 from ai_usage where athlete_id = p_athlete and status = 'pending' and created_at > now() - interval '60 seconds') then
    return jsonb_build_object('ok', false, 'reason', 'busy');
  end if;
  select count(*) into mine from ai_usage where athlete_id = p_athlete and day = today and status <> 'error';
  if mine >= c.per_athlete_daily then return jsonb_build_object('ok', false, 'reason', 'quota', 'used', mine, 'limit', c.per_athlete_daily); end if;
  perform pg_advisory_xact_lock(hashtext('ai_meal_global'));
  select count(*) into everyone from ai_usage where day = today and status <> 'error';
  if everyone >= c.global_daily then return jsonb_build_object('ok', false, 'reason', 'global_quota'); end if;
  insert into ai_usage (athlete_id, day, kind, request_id) values (p_athlete, today, p_kind, p_request) returning id into new_id;
  return jsonb_build_object('ok', true, 'id', new_id, 'used', mine + 1, 'limit', c.per_athlete_daily);
end;
$$;

-- Fine analisi: esito e conteggi. Un errore del fornitore non consuma la quota dell'atleta.
create or replace function public.ai_meal_finish(p_id uuid, p_status text, p_provider text, p_tokens_in int, p_tokens_out int, p_ms int)
returns void language plpgsql security definer set search_path = public as $$
begin
  if p_status not in ('ok', 'invalid', 'error', 'unreadable') then raise exception 'bad_status'; end if;
  update ai_usage set status = p_status, provider = left(coalesce(p_provider, ''), 40),
    tokens_in = greatest(p_tokens_in, 0), tokens_out = greatest(p_tokens_out, 0), ms = greatest(p_ms, 0)
  where id = p_id and status = 'pending';
end;
$$;

revoke execute on function public.ai_meal_begin(uuid, text, text) from public, anon, authenticated;
revoke execute on function public.ai_meal_finish(uuid, text, text, int, int, int) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.ai_meal_begin(uuid, text, text) to service_role;
    grant execute on function public.ai_meal_finish(uuid, text, text, int, int, int) to service_role;
    grant select on public.ai_usage, public.ai_config, public.ai_access to service_role;
  end if;
end $$;

-- ---------------------------------------------------------------- Consumi aggregati per il master
create or replace function public.ai_usage_summary(p_days int default 30)
returns table (day date, kind text, status text, analyses int, athletes int, tokens_in bigint, tokens_out bigint)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query select u.day, u.kind, u.status, count(*)::int, count(distinct u.athlete_id)::int,
    coalesce(sum(u.tokens_in), 0)::bigint, coalesce(sum(u.tokens_out), 0)::bigint
  from ai_usage u where u.day > (now() at time zone 'Europe/Rome')::date - greatest(least(p_days, 365), 1)
  group by u.day, u.kind, u.status order by u.day desc, u.kind, u.status;
end;
$$;
revoke execute on function public.ai_usage_summary(int) from public, anon;
grant execute on function public.ai_usage_summary(int) to authenticated;

-- ---------------------------------------------------------------- Avviso al coach
-- Un pasto fuori piano o extra registrato (o corretto) avvisa chi segue l'alimentazione, una volta per registrazione.
-- choices["@composto"].offPlan.at cambia solo quando l'atleta conferma di nuovo.
create or replace function public.on_meal_off_plan() returns trigger
language plpgsql security definer set search_path = public as $$
declare p record; who text; names text; extra boolean;
begin
  if new.kind <> 'meal' or new.status <> 'done' or new.choices->'@composto'->'offPlan' is null then return new; end if;
  if tg_op = 'UPDATE' and (old.choices->'@composto'->'offPlan'->>'at') is not distinct from (new.choices->'@composto'->'offPlan'->>'at') then return new; end if;
  extra := new.item_key like 'extra:%';
  select string_agg(i->>'name', ', ') into names
  from jsonb_array_elements(case when jsonb_typeof(new.choices->'@composto'->'items') = 'array' then new.choices->'@composto'->'items' else '[]'::jsonb end) as i;
  select coalesce(nullif(full_name, ''), 'Un atleta') into who from profiles where id = new.athlete_id;
  for p in select professional_id from care_links
    where athlete_id = new.athlete_id and status = 'active' and 'nutrition' = any (modules) loop
    perform public.notify(p.professional_id, 'meal_note',
      who || case when extra then ' ha registrato un pasto extra' else ' ha registrato ' || lower(coalesce(nullif(new.item_name, ''), 'un pasto')) || ' fuori piano' end,
      left(coalesce(names, ''), 300), '/atleti/' || new.athlete_id);
  end loop;
  return new;
end;
$$;
create trigger meal_off_plan_notify after insert or update of choices on public.meal_logs
  for each row execute function public.on_meal_off_plan();
revoke execute on function public.on_meal_off_plan() from public, anon, authenticated;
