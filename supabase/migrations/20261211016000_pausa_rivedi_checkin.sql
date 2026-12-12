-- Settimo giro di Nave (11/12).
-- 1. Atleta in pausa o archiviato: niente promemoria né solleciti finché il coach non lo riattiva con un tocco.
--    È per collegamento (coach–atleta): l'atleta continua a usare l'app, il coach continua a vedere i suoi dati.
-- 2. «Rivedi i check-in» uno dopo l'altro: il coach segna ogni settimana come rivista, per ripartire dal punto giusto.

-- ---------------------------------------------------------------- 1. Pausa e archivio
alter table public.care_links add column if not exists pause_state text
  check (pause_state is null or pause_state in ('paused', 'archived'));
alter table public.care_links add column if not exists paused_at timestamptz;

-- Promemoria della sera e del mattino: saltano chi è in pausa o archiviato (stessa funzione del 10/12, cambia solo
-- il filtro sui collegamenti).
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
    select distinct l.athlete_id as uid, s.bed_at as bed
    from care_links l
    join checkin_settings c on c.athlete_id = l.athlete_id
    left join reminder_settings s on s.user_id = l.athlete_id
    where l.status = 'active' and l.pause_state is null and 'checkin' = any (l.modules)
      and coalesce(s.checkin_on, true)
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
    select distinct l.athlete_id as uid, s.wake_at as wake
    from care_links l
    join checkin_settings c on c.athlete_id = l.athlete_id
    left join reminder_settings s on s.user_id = l.athlete_id
    where l.status = 'active' and l.pause_state is null and 'checkin' = any (l.modules)
      and coalesce(s.checkin_on, true)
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

-- ---------------------------------------------------------------- 2. Check-in rivisti dal coach
create table public.checkin_reviews (
  weekly_checkin_id uuid not null references public.weekly_checkins (id) on delete cascade,
  professional_id uuid not null references public.profiles (id) on delete cascade,
  reviewed_at timestamptz not null default now(),
  primary key (weekly_checkin_id, professional_id)
);
create index checkin_reviews_professional on public.checkin_reviews (professional_id);
alter table public.checkin_reviews enable row level security;
-- Solo il professionista che segue il check-in di quell'atleta, per sé; il master legge. L'atleta non li vede.
create policy checkin_reviews_own on public.checkin_reviews for all to authenticated
  using (professional_id = auth.uid() and exists (select 1 from weekly_checkins w
    where w.id = weekly_checkin_id and public.is_professional_of(w.athlete_id, 'checkin')))
  with check (professional_id = auth.uid() and exists (select 1 from weekly_checkins w
    where w.id = weekly_checkin_id and w.status = 'confirmed' and public.is_professional_of(w.athlete_id, 'checkin')));
create policy checkin_reviews_master on public.checkin_reviews for select to authenticated using (public.is_master());
grant select, insert, delete on public.checkin_reviews to authenticated;
