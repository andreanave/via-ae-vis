-- Attrezzatura vera del RS Fitness Club Vercelli (Nave 14/12): è l'elenco completo, quindi sostituisce quello provvisorio
-- del 12/12 (via pectoral, curl/tricipiti a macchina, parallele, elastici, hack squat). Restano manubri e sbarra perché
-- la scheda di Nave Test li usa (spinte con manubri, Scott-curl, trazioni alla sbarra) e Nave fa lì tutti i suoi esercizi.
-- Gli esercizi delle schede di Nave Test sono tutti segnati «C'è». Se gli account non esistono non fa nulla.
do $$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  athlete uuid := (select id from auth.users where email = 'nave@test.it');
  gym uuid := (select g.id from public.gyms g where g.owner_id = coach and g.name = 'RS Fitness Club' limit 1);
begin
  if coach is null or athlete is null or gym is null then return; end if;

  delete from public.gym_equipment where gym_id = gym;
  insert into public.gym_equipment (gym_id, item)
  select gym, unnest(array[
    'tapis_roulant', 'ellittica', 'cyclette',
    'leg_press', 'calf_machine', 'pressa_orizzontale', 'leg_extension', 'leg_curl', 'adductor', 'abductor',
    'panca_romana', 'seal_row', 'hip_thrust_bench', 'glute_machine', 'multipower',
    'lat_machine', 'cavo_alto', 'pulley', 'cavi',
    'chest_press', 'shoulder_press', 'panca_piana', 'incline_press', 'rack', 'panca', 'bilanciere',
    'row_machine', 'kettlebell', 'high_row', 'sit_up_board', 'crunch_board',
    'manubri', 'sbarra'])
  on conflict do nothing;

  -- Tutti gli esercizi delle schede di Nave Test (anche quelle passate) si fanno al RS.
  insert into public.gym_exercises (gym_id, exercise_id, available)
  select distinct gym, se.exercise_id, true
  from public.programs p
  join public.program_sessions s on s.program_id = p.id
  join public.session_exercises se on se.session_id = s.id
  join public.exercises e on e.id = se.exercise_id and e.owner_id = coach
  where p.athlete_id = athlete
  on conflict (gym_id, exercise_id) do update set available = true;

  -- Macchine segnate «C'è» a mano prima dell'elenco vero ma che al RS non ci sono:
  -- niente hack squat, e il rematore è Panatta, non Prime Strength.
  update public.gym_exercises ge set available = false
  from public.exercises e
  where ge.gym_id = gym and e.id = ge.exercise_id
    and (e.name ~* '^hack' or e.name ~* 'prime strength')
    and not exists (
      select 1 from public.programs p
      join public.program_sessions s on s.program_id = p.id
      join public.session_exercises se on se.session_id = s.id
      where p.athlete_id = athlete and se.exercise_id = e.id);
end $$;
