-- Catalogo esercizi (Nave 24/12): archiviare invece di eliminare, unire i doppioni senza perdere niente e sapere chi
-- usa ogni esercizio. Nessuna riga viene cancellata.

-- 1. Archiviati: non si propongono più nelle schede, ma restano dove sono già usati.
alter table public.exercises add column if not exists archived_at timestamptz;

-- 2. Chi usa ogni esercizio adesso (schede attive degli atleti seguiti) e in quante schede è comparso.
create or replace function public.exercise_usage(coach uuid)
returns table (exercise_id uuid, athletes jsonb, programs int)
language sql stable security definer set search_path = public as $$
  with used as (
    select se.exercise_id, se.name as shown_name, se.sets, se.reps, s.name as session, s.position, p.id as program_id, p.athlete_id,
      p.status = 'active' and exists (
        select 1 from care_links l where l.professional_id = coach and l.athlete_id = p.athlete_id
          and l.status = 'active' and 'training' = any (l.modules)) as now
    from exercises e
    join session_exercises se on se.exercise_id = e.id
    join program_sessions s on s.id = se.session_id
    join programs p on p.id = s.program_id
    where e.owner_id = coach and (coach = (select auth.uid()) or (select public.is_master()))
  )
  select u.exercise_id,
    coalesce(jsonb_agg(jsonb_build_object('athlete_id', u.athlete_id, 'name', coalesce(nullif(pr.nickname, ''), pr.full_name),
      'session', u.session, 'sets', u.sets, 'reps', u.reps) order by pr.full_name, u.position) filter (where u.now), '[]'::jsonb),
    count(distinct u.program_id)::int
  from used u join profiles pr on pr.id = u.athlete_id
  group by u.exercise_id;
$$;
revoke all on function public.exercise_usage(uuid) from public, anon;
grant execute on function public.exercise_usage(uuid) to authenticated;

-- 3. Unione di due esercizi dello stesso coach. Le schede passano a quello che resta e tengono il nome scritto, che è
-- quello con cui si ritrova lo storico dei carichi. L'altro finisce tra gli archiviati, quindi si può sempre riprendere.
create or replace function public.merge_exercises(keep uuid, gone uuid) returns void
language plpgsql security definer set search_path = public as $$
declare k exercises%rowtype; g exercises%rowtype;
begin
  select * into k from exercises where id = keep and owner_id = auth.uid();
  select * into g from exercises where id = gone and owner_id = auth.uid();
  if k.id is null or g.id is null or keep = gone then raise exception 'forbidden'; end if;

  -- Quello che resta prende solo ciò che gli manca.
  update exercises set
    video_url = coalesce(k.video_url, g.video_url),
    instructions = case when trim(k.instructions) = '' then g.instructions else k.instructions end,
    muscle_group = coalesce(k.muscle_group, g.muscle_group),
    equipment = coalesce(k.equipment, g.equipment),
    needs = coalesce(k.needs, g.needs),
    archived_at = null
  where id = keep;

  -- L'esercizio è lo stesso: non deve risultare un cambio di scheda né arrivare un avviso all'atleta (vedi i trigger sotto).
  perform set_config('app.merge_exercises', '1', true);
  update session_exercises set exercise_id = keep where exercise_id = gone;
  perform set_config('app.merge_exercises', '', true);
  -- Le fotografie dello storico seguono, così il prossimo salvataggio non crea una versione senza differenze.
  update program_versions set snapshot = replace(snapshot::text, gone::text, keep::text)::jsonb
    where snapshot::text like '%' || gone::text || '%';

  -- Regolazioni del macchinario e nota fissa degli atleti: si copiano dove mancano.
  insert into machine_settings (athlete_id, exercise_key, exercise_name, body, pinned_note, weak_side, limb_rest, updated_by, updated_at)
    select athlete_id, keep::text, exercise_name, body, pinned_note, weak_side, limb_rest, updated_by, updated_at
    from machine_settings where exercise_key = gone::text
  on conflict (athlete_id, exercise_key) do update set
    body = case when machine_settings.body = '' then excluded.body else machine_settings.body end,
    pinned_note = case when machine_settings.pinned_note = '' then excluded.pinned_note else machine_settings.pinned_note end,
    weak_side = coalesce(machine_settings.weak_side, excluded.weak_side),
    limb_rest = coalesce(machine_settings.limb_rest, excluded.limb_rest);
  insert into gym_exercises (gym_id, exercise_id, available)
    select gym_id, keep, available from gym_exercises where exercise_id = gone
  on conflict do nothing;

  update exercises set archived_at = now() where id = gone;
end;
$$;
revoke all on function public.merge_exercises(uuid, uuid) from public, anon;
grant execute on function public.merge_exercises(uuid, uuid) to authenticated;

-- Stessi trigger di prima (11/12), fermi solo durante l'unione.
drop trigger if exists session_exercises_changed on public.session_exercises;
create trigger session_exercises_changed after insert or update or delete on public.session_exercises
  for each row when (current_setting('app.merge_exercises', true) is distinct from '1')
  execute function public.on_session_exercise_change();
drop trigger if exists session_exercises_change_log on public.session_exercises;
create trigger session_exercises_change_log after insert or update or delete on public.session_exercises
  for each row when (current_setting('app.merge_exercises', true) is distinct from '1')
  execute function public.on_session_exercise_log();

-- 4. I primi esercizi di prova, mai usati e senza gruppo: Nave li aveva fatti togliere il 14/12, i dati di prova li hanno
-- rimessi il 19/12. Da archiviati il caricamento dei dati di prova li trova già e non li rimette.
update public.exercises e set archived_at = now()
where e.archived_at is null and e.muscle_group is null
  and e.id in (select md5('seed:exercise:' || n)::uuid from unnest(array['Panca piana con bilanciere', 'Squat con bilanciere',
    'Stacco rumeno', 'Trazioni alla sbarra', 'Rematore con bilanciere', 'Military press con manubri', 'Lat machine presa stretta',
    'Affondi camminati', 'Curl con manubri']) n)
  and not exists (select 1 from public.session_exercises se where se.exercise_id = e.id);
