-- Promemoria e riepilogo (Nave 10/12).
-- 1) Promemoria gentile all'atleta quando a fine giornata mancano voci del report (check-in) di oggi.
--    Acceso di base alle 21:30; l'atleta lo spegne o cambia l'ora.
-- 2) Riepilogo delle variazioni per il coach, nel giorno della settimana che sceglie lui (spento finché non lo sceglie):
--    pasti fuori piano o saltati, sedute saltate, giorni spostati, peso cambiato, report mancanti.
-- Le notifiche passano dalla tabella notifications: le invia "avvisi" come tutte le altre (push e Telegram).
-- Nel testo della notifica niente dati sulla salute: solo quante voci o quanti atleti, il dettaglio è nell'app.

create table public.reminder_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  checkin_on boolean not null default true,
  checkin_at time not null default '21:30',
  digest_weekday smallint check (digest_weekday between 0 and 6), -- 0 = domenica; null = riepilogo spento
  digest_at time not null default '08:00',
  checkin_sent_on date,
  digest_sent_on date,
  updated_at timestamptz not null default now()
);
alter table public.reminder_settings enable row level security;
create policy reminder_settings_read on public.reminder_settings for select to authenticated using (user_id = auth.uid());
create policy reminder_settings_insert on public.reminder_settings for insert to authenticated with check (user_id = auth.uid());
create policy reminder_settings_update on public.reminder_settings for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.reminder_settings to authenticated;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'weekly_confirmed', 'checkin_comment', 'program_active', 'meal_note', 'appointment', 'community', 'reminder', 'digest'));

-- Voci a parole del report: facoltative, non contano come mancanti (come in src/lib/dayReport.js, lo controlla un test).
create or replace function public.report_optional_keys() returns text[]
language sql immutable as $$
  select array['sleep_notes', 'gi_issues', 'gut_notes', 'neat', 'cycle_notes', 'workouts_comment', 'nutrition_notes'];
$$;

-- Quante voci obbligatorie del report mancano a un atleta in un giorno (0 se il report è completo o non c'è).
create or replace function public.report_missing(athlete uuid, d date) returns int
language sql stable security definer set search_path = public as $$
  with cfg as (select config from checkin_settings where athlete_id = athlete),
  keys as (
    select distinct k from cfg, lateral (
      select jsonb_array_elements_text(coalesce(cfg.config->'morning', '[]')) union all
      select jsonb_array_elements_text(coalesce(cfg.config->'evening', '[]'))) x(k)
    where k <> all (report_optional_keys())
  ),
  needed as (
    select k from keys
    where not (k = 'bowel_frequency' and exists (select 1 from keys where k = 'bristol'))
  )
  select count(*)::int from needed n
  where not exists (
    select 1 from daily_entries e
    where e.athlete_id = athlete and e.day = d
      and e."values" ? n.k
      and coalesce(e."values"->n.k->'v', 'null'::jsonb) not in ('null'::jsonb, '""'::jsonb, '[]'::jsonb)
  );
$$;
revoke all on function public.report_missing(uuid, date) from public, anon, authenticated;

-- Peso di una riga del report, solo se è un numero (un testo strano non deve fermare il giro dei promemoria).
create or replace function public.weight_of(v jsonb) returns numeric
language sql immutable as $$
  select case when (v->'weight'->>'v') ~ '^[0-9]+([.][0-9]+)?$' then (v->'weight'->>'v')::numeric end;
$$;

-- Atleti seguiti dal coach con almeno una variazione dal giorno "dal" a ieri (per il riepilogo).
create or replace function public.digest_athletes(coach uuid, dal date) returns int
language sql stable security definer set search_path = public as $$
  select count(distinct l.athlete_id)::int
  from care_links l
  where l.professional_id = coach and l.status = 'active' and (
    exists (select 1 from meal_logs m where m.athlete_id = l.athlete_id and m.day >= dal and m.kind = 'meal'
      and (m.status = 'skipped' or exists (select 1 from jsonb_each(m.choices) c
        where c.key like '@%' or (jsonb_typeof(c.value) = 'object' and c.value ? 'custom'))))
    or exists (select 1 from workout_logs w where w.athlete_id = l.athlete_id and w.performed_on >= dal and w.status = 'skipped')
    or exists (select 1 from schedule_overrides o where o.athlete_id = l.athlete_id and o.day >= dal)
    or exists (select 1 from daily_entries e where e.athlete_id = l.athlete_id and e.day >= dal and weight_of(e."values") is not null
      and abs(weight_of(e."values") - coalesce((select weight_of(p."values") from daily_entries p
        where p.athlete_id = l.athlete_id and p.day < dal and weight_of(p."values") is not null order by p.day desc limit 1),
        weight_of(e."values"))) >= 1)
  );
$$;
revoke all on function public.digest_athletes(uuid, date) from public, anon, authenticated;

-- Ogni 5 minuti (pg_cron): crea le notifiche arrivate all'ora, una volta al giorno per persona. Ora di Roma.
create or replace function public.promemoria_run(at_time timestamptz default now()) returns int
language plpgsql volatile security definer set search_path = public as $$
declare
  local timestamp := at_time at time zone 'Europe/Rome';
  today date := local::date;
  n int := 0;
  r record;
  missing int;
  who int;
begin
  -- Promemoria del report: atleti con il modulo check-in attivo, ora passata da meno di un'ora, non ancora mandato oggi.
  for r in
    select distinct l.athlete_id as uid, coalesce(s.checkin_at, '21:30'::time) as at
    from care_links l
    join checkin_settings c on c.athlete_id = l.athlete_id
    left join reminder_settings s on s.user_id = l.athlete_id
    where l.status = 'active' and 'checkin' = any (l.modules)
      and coalesce(s.checkin_on, true)
      and (s.checkin_sent_on is null or s.checkin_sent_on < today)
      and local::time >= coalesce(s.checkin_at, '21:30'::time)
      and local::time < coalesce(s.checkin_at, '21:30'::time) + interval '1 hour'
  loop
    missing := report_missing(r.uid, today);
    insert into reminder_settings (user_id, checkin_sent_on) values (r.uid, today)
      on conflict (user_id) do update set checkin_sent_on = today;
    if missing > 0 then
      insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (r.uid, 'reminder', 'Il report di oggi',
        case when missing = 1 then 'Manca ancora una voce. Bastano pochi secondi, quando vuoi.'
             else 'Mancano ancora ' || missing || ' voci. Bastano un paio di minuti, quando vuoi.' end,
        '/report', at_time);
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

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    begin perform cron.unschedule('promemoria'); exception when others then null; end;
    perform cron.schedule('promemoria', '*/5 * * * *', 'select public.promemoria_run()');
  end if;
exception when others then
  raise notice 'Promemoria programmati non attivati: %', sqlerrm;
end $$;
