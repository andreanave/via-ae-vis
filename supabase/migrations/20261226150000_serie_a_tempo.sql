-- Serie a tempo (Nave 26/12): il plank «30-60 s» si registrava come ripetizioni, quindi «50 kg × 30» e i secondi
-- entravano nel volume in kg. set_logs.timed dice che il numero in reps sono secondi.
-- Lo decide il server quando la serie nasce, dalle ripetizioni scritte nella scheda: vale anche per i telefoni con una
-- versione vecchia dell'app. Se poi il coach cambia l'esercizio, le serie già fatte restano com'erano.
-- Nessun numero registrato viene modificato: alle serie già fatte si aggiunge solo l'indicazione.

alter table public.set_logs add column timed boolean not null default false;

-- «30 s», «30-60 s», «30"», «45 sec per lato». Stessa regola di isTimedReps in src/lib/timedSets.js.
create or replace function public.is_timed_reps(txt text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(trim(txt) ~* '^\d+(\s*(s|sec|secondi|"|''''|″)?\s*[-–—/]\s*\d+)?\s*(s|sec|secondi|"|''''|″)\.?(\s+per\s.*)?$', false);
$$;

-- Le ripetizioni della serie numero idx: quelle della riga, se ci sono, altrimenti quelle dell'esercizio.
create or replace function public.set_reps_target(details jsonb, reps text, idx int) returns text
language sql immutable set search_path = '' as $$
  select coalesce(nullif(case when jsonb_typeof(details) = 'array' then details -> idx ->> 'reps' end, ''), reps);
$$;

create or replace function public.mark_timed_set() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.session_exercise_id is not null then
    select public.is_timed_reps(public.set_reps_target(e.set_details, e.reps, new.set_index)) into new.timed
    from session_exercises e where e.id = new.session_exercise_id;
  else
    -- Allenamento bonus: l'esercizio si riconosce dal nome, nella scheda attiva dell'atleta.
    select public.is_timed_reps(e.reps) into new.timed
    from workout_logs w
      join programs p on p.athlete_id = w.athlete_id and p.status = 'active'
      join program_sessions s on s.program_id = p.id
      join session_exercises e on e.session_id = s.id
    where w.id = new.workout_id and lower(trim(e.name)) = lower(trim(new.exercise_name))
    order by s.position, e.position limit 1;
  end if;
  new.timed := coalesce(new.timed, false);
  return new;
end;
$$;
create trigger set_logs_timed before insert on public.set_logs
  for each row execute function public.mark_timed_set();
revoke execute on function public.mark_timed_set() from public, anon, authenticated;

update public.set_logs l set timed = true
from public.session_exercises e
where e.id = l.session_exercise_id and public.is_timed_reps(public.set_reps_target(e.set_details, e.reps, l.set_index));

-- Bot Telegram: anche nel testo delle serie i secondi si leggono come secondi.
create or replace function public.telegram_sets_text(workout uuid, ex uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(left(string_agg(coalesce(replace(trim_scale(s.load)::text, '.', ','), '0') || '×' || s.reps || case when s.timed then ' s' else '' end, ' · ' order by s.set_index), 300), '')
  from set_logs s where s.workout_id = workout and s.session_exercise_id = ex
    and s.done_at is not null and s.reps is not null and coalesce(s.kind, 'work') <> 'warmup';
$$;
