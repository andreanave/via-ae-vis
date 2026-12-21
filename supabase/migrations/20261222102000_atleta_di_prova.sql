-- Atleta di prova (Nave 21/12: «invitare altri coach, eventualmente con la creazione di un atleta fittizio»).
-- Un coach nuovo trova un atleta con tre settimane di check-in e sedute finte su cui provare l'app.
-- È un account senza password e bloccato: nessuno può entrarci. Uno solo per coach, si toglie quando si vuole.
create or replace function public.demo_athlete_build(coach uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  a uuid;
  studio uuid;
  prog uuid;
  s_ids uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  s_names text[] := array['Parte alta', 'Parte bassa'];
  wid uuid;
  d date;
  i int;
  k int;
  n int := 0;
  ex record;
begin
  if not exists (select 1 from profiles where id = coach and role = 'professional') then raise exception 'not_professional'; end if;
  select p.id into a from profiles p join care_links l on l.athlete_id = p.id where p.is_demo and l.professional_id = coach limit 1;
  if a is not null then return a; end if;

  a := gen_random_uuid();
  select studio_id into studio from studio_members where profile_id = coach order by role desc limit 1;
  insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, banned_until,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
  values ('00000000-0000-0000-0000-000000000000', a, 'authenticated', 'authenticated', 'prova-' || a || '@esempio.invalid', '', now(),
    now() + interval '100 years', '{"provider":"email","providers":["email"]}', '{"full_name":"Atleta di prova"}', now(), now(), '', '', '', '', '', '', '', '');
  insert into profiles (id, full_name) values (a, 'Atleta di prova') on conflict (id) do nothing;
  update profiles set full_name = 'Atleta di prova', role = 'athlete', is_demo = true where id = a;
  insert into care_links (athlete_id, professional_id, studio_id, modules, started_at, setup_done_at)
  values (a, coach, studio, array['training', 'nutrition', 'checkin'], now() - interval '21 days', now() - interval '20 days');

  for i in 0..20 loop
    d := current_date - i;
    insert into daily_entries (athlete_id, day, moment, "values", status, updated_at) values (a, d, 'morning', jsonb_build_object(
      'weight', jsonb_build_object('v', round((74.0 + i * 0.05 + (i % 3) * 0.2)::numeric, 1)),
      'sleep_hours', jsonb_build_object('v', 6.5 + (i % 4) * 0.5),
      'sleep_quality', jsonb_build_object('v', 6 + i % 4)), 'done', d + time '07:40');
    continue when i = 0;
    insert into daily_entries (athlete_id, day, moment, "values", status, updated_at) values (a, d, 'evening', jsonb_build_object(
      'steps', jsonb_build_object('v', 7000 + (i * 731) % 4500),
      'stress', jsonb_build_object('v', 3 + i % 4),
      'fatigue', jsonb_build_object('v', 3 + i % 5),
      'hunger', jsonb_build_object('v', 4 + i % 3)), 'done', d + time '22:15');
  end loop;

  prog := gen_random_uuid();
  insert into programs (id, athlete_id, professional_id, name, notes, training_weekdays, status, starts_on, created_at)
  values (prog, a, coach, 'Scheda di prova', '', array[1, 3, 5], 'active', current_date - 20, now() - interval '20 days');
  for k in 1..2 loop
    insert into program_sessions (id, program_id, position, name) values (s_ids[k], prog, k, s_names[k]);
  end loop;
  insert into session_exercises (id, session_id, position, name, sets, reps, load, rest_seconds)
  select gen_random_uuid(), s_ids[v.s], v.pos, v.name, 3, v.reps, v.kg || ' kg', 120
  from (values (1, 1, 'Panca piana con bilanciere', '8-10', 50), (1, 2, 'Lat machine presa stretta', '10-12', 45), (1, 3, 'Curl con manubri', '12', 10),
    (2, 1, 'Squat con bilanciere', '6-8', 70), (2, 2, 'Stacco rumeno', '8-10', 60), (2, 3, 'Affondi camminati', '12', 14)) v(s, pos, name, reps, kg);

  for i in reverse 20..1 loop
    d := current_date - i;
    continue when extract(dow from d)::int not in (1, 3, 5);
    k := 1 + n % 2;
    n := n + 1;
    wid := gen_random_uuid();
    insert into workout_logs (id, athlete_id, program_id, session_id, session_name, performed_on, status, started_at, finished_at)
    values (wid, a, prog, s_ids[k], s_names[k], d, 'done', d + time '18:30', d + time '19:30');
    for ex in select * from session_exercises where session_id = s_ids[k] loop
      insert into set_logs (id, workout_id, session_exercise_id, exercise_name, set_index, load, reps, done_at)
      select gen_random_uuid(), wid, ex.id, ex.name, x - 1, split_part(ex.load, ' ', 1)::numeric + (n / 3) * 2.5, 10 - x + 1, d + time '18:30' + (ex.position * 12 + x * 3) * interval '1 minute'
      from generate_series(1, 3) x;
    end loop;
  end loop;
  return a;
end;
$$;

-- Il coach se lo crea da solo; il master lo crea per un coach.
create or replace function public.demo_athlete_create(coach uuid default auth.uid()) returns uuid
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or (coach is distinct from auth.uid() and not public.is_master()) then raise exception 'forbidden'; end if;
  return demo_athlete_build(coach);
end;
$$;

-- Elimina solo atleti di prova, mai persone vere: con l'account spariscono tutti i suoi dati finti.
create or replace function public.demo_athlete_remove(athlete uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not (public.is_master() or public.is_professional_of(athlete)) then raise exception 'forbidden'; end if;
  if not exists (select 1 from profiles where id = athlete and is_demo) then raise exception 'not_demo'; end if;
  delete from auth.users where id = athlete;
end;
$$;

revoke all on function public.demo_athlete_build(uuid) from public, anon, authenticated;
revoke all on function public.demo_athlete_create(uuid), public.demo_athlete_remove(uuid) from public, anon;
grant execute on function public.demo_athlete_create(uuid), public.demo_athlete_remove(uuid) to authenticated;
