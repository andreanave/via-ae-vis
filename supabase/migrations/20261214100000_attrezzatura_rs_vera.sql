-- Palestre vere degli atleti di prova di Rugge (Nave 14/12).
-- 1. RS Fitness Club Vercelli: l'attrezzatura diventa l'elenco completo mandato da Nave e sostituisce quello provvisorio
--    del 12/12 (via pectoral, curl/tricipiti a macchina, parallele, elastici, hack squat). Restano manubri e sbarra perché
--    la scheda di Nave Test li usa (spinte con manubri, Scott-curl, trazioni alla sbarra).
-- 2. Ogni atleta nella sua palestra: Nave Test al RS, Toty a Physic All, Pino a Move, Guè allo Studio Vis Æ Vis (tutte a Vercelli).
-- 3. Esercizi segnati «C'è»: per ora SOLO quelli delle schede di questi quattro atleti, ciascuno nella sua palestra.
--    I segni presi da altre parti (hack squat, macchine di marca provate) si tolgono: decide l'attrezzatura.
-- 4. Catalogo di Rugge: via gli esercizi che non vengono da nessuna scheda (Nave 14/12: «gli altri eliminali pure»).
--    Nessuno è usato in una scheda o in una seduta; lo storico delle versioni tiene i nomi, non gli id.
-- Se gli account non esistono (test, altri ambienti) non fa nulla.
do $$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  rs uuid := (select g.id from public.gyms g where g.owner_id = coach and g.name = 'RS Fitness Club' limit 1);
  pair record;
  athlete uuid;
  gym uuid;
begin
  if coach is null then return; end if;

  if rs is not null then
    delete from public.gym_equipment where gym_id = rs;
    insert into public.gym_equipment (gym_id, item)
    select rs, unnest(array[
      'tapis_roulant', 'ellittica', 'cyclette',
      'leg_press', 'calf_machine', 'pressa_orizzontale', 'leg_extension', 'leg_curl', 'adductor', 'abductor',
      'panca_romana', 'seal_row', 'hip_thrust_bench', 'glute_machine', 'multipower',
      'lat_machine', 'cavo_alto', 'pulley', 'cavi',
      'chest_press', 'shoulder_press', 'panca_piana', 'incline_press', 'rack', 'panca', 'bilanciere',
      'row_machine', 'kettlebell', 'high_row', 'sit_up_board', 'crunch_board',
      'manubri', 'sbarra'])
    on conflict do nothing;
  end if;

  -- Si riparte da zero con i segni sugli esercizi delle palestre di Rugge.
  delete from public.gym_exercises where gym_id in (select id from public.gyms where owner_id = coach);

  for pair in select * from (values
    ('nave@test.it', 'RS Fitness Club'),
    ('toty@test.it', 'Physic All'),
    ('pino@test.it', 'Move'),
    ('ruggeatleta@test.it', 'Studio Vis Æ Vis')) as t(email, gym_name)
  loop
    athlete := (select id from auth.users where email = pair.email);
    if athlete is null then continue; end if;
    insert into public.gyms (owner_id, name, city) values (coach, pair.gym_name, 'Vercelli')
      on conflict (owner_id, name) do update set city = excluded.city returning id into gym;
    update public.care_links set gym_id = gym where athlete_id = athlete and professional_id = coach;

    -- Tutti gli esercizi delle sue schede (anche passate) si fanno nella sua palestra.
    insert into public.gym_exercises (gym_id, exercise_id, available)
    select distinct gym, se.exercise_id, true
    from public.programs p
    join public.program_sessions s on s.program_id = p.id
    join public.session_exercises se on se.session_id = s.id
    join public.exercises e on e.id = se.exercise_id and e.owner_id = coach
    where p.athlete_id = athlete
    on conflict (gym_id, exercise_id) do update set available = true;
  end loop;

  if exists (select 1 from auth.users where email = 'nave@test.it') then
    delete from public.exercises e
    where e.owner_id = coach
      and not exists (select 1 from public.session_exercises se where se.exercise_id = e.id);
  end if;
end $$;
