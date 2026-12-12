-- Sesto giro di Nave (11/12).
-- «Novità dal coach»: all'apertura l'atleta vede una finestra con i cambi fatti dal coach (scheda nuova,
-- esercizi cambiati, dieta nuova, con la nota se c'è). Compare solo quando c'è davvero qualcosa di nuovo,
-- poi non torna più finché il coach non cambia altro o non scrive una nota nuova.

alter table public.plan_changes add column if not exists athlete_seen_at timestamptz;
-- Esercizi aggiunti e tolti nel giorno del cambio (solo kind = exercises), per dire all'atleta cosa è cambiato.
alter table public.plan_changes add column if not exists added text[] not null default '{}';
alter table public.plan_changes add column if not exists removed text[] not null default '{}';

-- Lo storico già presente non deve comparire come novità al primo accesso.
update public.plan_changes set athlete_seen_at = now() where athlete_seen_at is null;

-- L'atleta chiude la finestra: i cambi mostrati diventano visti, e con loro le note che c'erano.
create or replace function public.seen_plan_changes(changes uuid[]) returns void
language sql security definer set search_path = public as $$
  update plan_changes set athlete_seen_at = now(),
    note_seen_at = case when note <> '' then coalesce(note_seen_at, now()) else note_seen_at end
  where id = any(changes) and athlete_id = auth.uid();
$$;
revoke all on function public.seen_plan_changes(uuid[]) from public, anon;
grant execute on function public.seen_plan_changes(uuid[]) to authenticated;

-- Annota il nome dell'esercizio aggiunto o tolto sul cambio di oggi. Un nome tolto e poi rimesso (l'editor
-- che risalva la seduta) si annulla da solo.
create or replace function public.note_program_exercise(program uuid, ex_name text, is_added boolean) returns void
language plpgsql security definer set search_path = public as $$
declare c plan_changes%rowtype; n text := trim(coalesce(ex_name, ''));
begin
  if n = '' then return; end if;
  select * into c from plan_changes where ref_id = program and kind = 'exercises' and changed_on = public.rome_today();
  if c.id is null then return; end if;
  if is_added then
    if n = any(c.removed) then
      update plan_changes set removed = array_remove(removed, n) where id = c.id;
    elsif not n = any(c.added) then
      update plan_changes set added = array_append(added, n) where id = c.id;
    end if;
  else
    if n = any(c.added) then
      update plan_changes set added = array_remove(added, n) where id = c.id;
    elsif not n = any(c.removed) then
      update plan_changes set removed = array_append(removed, n) where id = c.id;
    end if;
  end if;
end;
$$;
revoke all on function public.note_program_exercise(uuid, text, boolean) from public, anon, authenticated;

create or replace function public.on_session_exercise_log() returns trigger
language plpgsql security definer set search_path = public as $$
declare pid uuid; old_pid uuid; new_pid uuid;
begin
  if tg_op = 'UPDATE' then
    if new.session_id is not distinct from old.session_id
       and coalesce(new.exercise_id::text, lower(trim(new.name))) is not distinct from coalesce(old.exercise_id::text, lower(trim(old.name))) then
      return null;
    end if;
  end if;
  for pid in select distinct program_id from program_sessions
    where id in (case when tg_op = 'DELETE' then old.session_id else new.session_id end, case when tg_op = 'UPDATE' then old.session_id end)
  loop
    perform public.log_program_exercises(pid);
  end loop;
  if tg_op in ('UPDATE', 'DELETE') then
    select program_id into old_pid from program_sessions where id = old.session_id;
  end if;
  if tg_op in ('UPDATE', 'INSERT') then
    select program_id into new_pid from program_sessions where id = new.session_id;
  end if;
  -- Spostato in un'altra seduta della stessa scheda: stesso esercizio, niente da annotare.
  if tg_op = 'UPDATE' and old_pid is not distinct from new_pid and lower(trim(old.name)) = lower(trim(new.name)) then
    return null;
  end if;
  if old_pid is not null then perform public.note_program_exercise(old_pid, old.name, false); end if;
  if new_pid is not null then perform public.note_program_exercise(new_pid, new.name, true); end if;
  return null;
end;
$$;
revoke execute on function public.on_session_exercise_log() from public, anon, authenticated;
