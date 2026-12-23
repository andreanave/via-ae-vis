-- Dati di prova per l'app (solo account finti @test.it, nessun dato reale).
-- Li applica .github/workflows/seed.yml quando questo file cambia su main.
-- Si può rieseguire: gli identificativi sono fissi e ogni inserimento salta le righe già presenti.
-- Le date sono relative al giorno in cui gira lo script.

-- Account di prova spostati su altri indirizzi dalla Gestione («Cambia e-mail», 22/12). I blocchi sotto li cercano con
-- l'indirizzo di partenza: qui lo riprendono per la durata dello script e in fondo ($indirizzi$) torna quello vero.
-- L'API esegue il file in un'unica transazione: nessuno vede il passaggio e, se qualcosa fallisce, non cambia nulla.
create temp table seed_moved as
  select id, email::text as email from auth.users where raw_app_meta_data ? 'seed_email';
update auth.users u set email = u.raw_app_meta_data->>'seed_email' from seed_moved m where m.id = u.id;

-- Account rinominati il 7/12 (richiesta di Nave): atleta@test.it diventa nave@test.it, comune@test.it diventa
-- vals@test.it. Gira prima di tutto il resto, così i blocchi sotto trovano gli account con l'indirizzo nuovo
-- invece di crearne dei doppioni. Stesso id: dieta, scheda, Report e chat restano dove sono.
do $rinomina$
declare
  r record;
begin
  for r in select * from (values ('atleta@test.it', 'nave@test.it'), ('comune@test.it', 'vals@test.it')) v(old_email, new_email) loop
    if exists (select 1 from auth.users where email = r.new_email) then continue; end if;
    update auth.identities set identity_data = identity_data || jsonb_build_object('email', r.new_email)
    where provider = 'email' and user_id = (select id from auth.users where email = r.old_email);
    update auth.users set email = r.new_email, updated_at = now() where email = r.old_email;
  end loop;
end;
$rinomina$;

do $seed$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  studio uuid;
  own uuid; -- il coach di quell'atleta
  src_program uuid;
  ath record;
  a uuid;
  link uuid;
  prog uuid;
  d date;
  i int;
  k int;
  n int;
  sess record;
  ex record;
  wid uuid;
  base numeric;
  w_end date;
  cur_end date := current_date + ((7 - extract(dow from current_date)::int) % 7);
  snap jsonb;
  cnt int;
  wdays int[];
begin
  if coach is null then raise notice 'rugge@test.it non esiste: niente da fare'; return; end if;
  select studio_id into studio from studio_members where profile_id = coach and role = 'owner' limit 1;

  -- Le notifiche le scrive lo script, una per evento importante, invece di una per riga inserita.
  alter table public.weekly_checkins disable trigger weekly_notify;
  alter table public.checkin_comments disable trigger checkin_comment_notify;
  alter table public.messages disable trigger messages_notify;

  -- ------------------------------------------------------------ Atleti finti
  -- weight/trend: peso iniziale e variazione al giorno; skip: quota di giorni senza check-in;
  -- factor: carichi rispetto alla scheda; last_weeks: settimane confermate (le più recenti possono mancare).
  for ath in select * from (values
    ('nave@test.it',        'Andrea Navetta',  array['training','nutrition','checkin'], 82.8, -0.04, 0.10, 1.00, 5, 'Lavora in ufficio, si allena la sera. Gomito destro da monitorare sui curl. Preferisce pranzi veloci.'),
    ('giulia.bassi@test.it',  'Giulia Bassi', array['training','checkin'],             61.6, -0.02, 0.08, 0.55, 5, 'Ex pallavolista. Obiettivo: forza sui fondamentali, mantenere il peso. Ginocchio sinistro operato nel 2022.'),
    ('marco.riva@test.it',    'Marco Riva',   array['training','nutrition','checkin'], 87.5,  0.03, 0.05, 1.15, 5, 'Fase di massa pulita fino a febbraio. Turni in ospedale: allenamenti spesso al mattino.'),
    ('sara.lodi@test.it',     'Sara Lodi',    array['training','checkin'],             58.2, -0.01, 0.15, 0.60, 4, 'Corre 2 volte a settimana oltre ai pesi. Allergia alla frutta a guscio.'),
    ('luca.ferri@test.it',    'Luca Ferri',   array['nutrition','checkin'],            96.4, -0.08, 0.40, 1.00, 2, 'Solo alimentazione. Intollerante al lattosio. Fa fatica con i check-in: sollecitare con gentilezza.')
  ) v(email, full_name, modules, weight, trend, skip, factor, last_weeks, note) loop
    select id into a from auth.users where email = ath.email;
    if a is null then
      a := md5('seed:user:' || ath.email)::uuid;
      -- Password casuale: questi account servono a popolare la console del coach, non per entrare.
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
        email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', a, 'authenticated', 'authenticated', ath.email,
        crypt(gen_random_uuid()::text, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', ath.full_name), now() - interval '60 days', now(), '', '', '', '', '', '', '', '');
      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (a::text, a, jsonb_build_object('sub', a::text, 'email', ath.email, 'email_verified', true), 'email', now(), now(), now());
      insert into public.profiles (id, full_name) values (a, ath.full_name) on conflict (id) do nothing;
      update public.profiles set full_name = ath.full_name, role = 'athlete' where id = a;
    end if;

    -- Chi ha già un coach resta con lui: dal 23/12 gli atleti inventati stanno nello Studio Nova (blocco $nova$) e
    -- dalla Gestione si possono spostare. Il collegamento con Ruggero si crea solo la prima volta.
    if not exists (select 1 from public.care_links where athlete_id = a) then
      if studio is not null then
        insert into public.studio_members (studio_id, profile_id, role) values (studio, a, 'member') on conflict do nothing;
      end if;
      insert into public.care_links (athlete_id, professional_id, studio_id, modules, started_at)
      values (a, coach, studio, ath.modules, now() - interval '60 days');
    end if;
    select id, professional_id into link, own from public.care_links where athlete_id = a
      order by status = 'active' desc, started_at limit 1;

    insert into public.coach_notes (athlete_id, professional_id, body, updated_at)
    values (a, own, ath.note, now() - interval '3 days') on conflict do nothing;

    -- Check-in: configurazione di partenza (come il modulo Google del coach), consegna la domenica.
    insert into public.checkin_settings (athlete_id, config, updated_by) values (a,
      '{"morning":["weight","sleep_hours","sleep_quality"],"evening":["steps","stress","fatigue","hunger"],"weekday":0,
        "weekly":[{"key":"weight","required":true,"locked":false},{"key":"sleep_hours","required":true,"locked":false},
        {"key":"sleep_quality","required":true,"locked":false},{"key":"steps","required":true,"locked":false},
        {"key":"workouts_done","required":true,"locked":false},{"key":"workouts_comment","required":false,"locked":false},
        {"key":"diet_adherence","required":true,"locked":false},{"key":"nutrition_notes","required":false,"locked":false},
        {"key":"stress","required":true,"locked":false},{"key":"fatigue","required":true,"locked":false},
        {"key":"hunger","required":true,"locked":false}]}'::jsonb, own)
    on conflict (athlete_id) do nothing;
    -- Report del 4/12 (vocali): mattino sonno → energia → peso → Bristol; sera con food focus e piacere di allenarsi.
    -- Solo se la configurazione è ancora quella vecchia di partenza: le scelte del coach restano.
    update public.checkin_settings set config = config
      || '{"morning":["sleep_hours","sleep_quality","sleep_notes","energy","weight","bristol"],"evening":["steps","stress","fatigue","hunger","food_focus","training_enjoyment"]}'::jsonb
    where athlete_id = a and config->'morning' = '["weight","sleep_hours","sleep_quality"]'::jsonb;
    -- Report a raccolta (5/12): note su intestino e nutrizione, aggiungibili più volte al giorno.
    update public.checkin_settings set config = jsonb_set(config, '{evening}', coalesce(config->'evening', '[]'::jsonb) || '["gut_notes","nutrition_notes"]'::jsonb)
    where athlete_id = a and not coalesce(config->'evening', '[]'::jsonb) ? 'nutrition_notes';

    -- Nave Test dal 7/12 si allena e compila il Report davvero: niente storico finto (vedi il blocco $navetest$ in fondo).
    continue when ath.email = 'nave@test.it';

    -- Check-in giornalieri delle ultime 6 settimane (oggi solo il mattino).
    for i in 0..41 loop
      d := current_date - i;
      continue when i > 0 and random() < ath.skip;
      insert into public.daily_entries (athlete_id, day, moment, "values", status, updated_at) values (a, d, 'morning',
        jsonb_build_object(
          'weight', jsonb_build_object('v', round((ath.weight + ath.trend * (41 - i) + (random() - 0.5) * 0.8)::numeric, 1)),
          'sleep_hours', jsonb_build_object('v', round((6 + random() * 2.2) * 4) / 4),
          'sleep_quality', jsonb_build_object('v', 5 + floor(random() * 5)::int)),
        'done', d + time '07:40')
      on conflict (athlete_id, day, moment) do nothing;
      continue when i = 0;
      insert into public.daily_entries (athlete_id, day, moment, "values", status, updated_at) values (a, d, 'evening',
        jsonb_build_object(
          'steps', jsonb_build_object('v', (5500 + floor(random() * 6500))::int),
          'stress', jsonb_build_object('v', 2 + floor(random() * 6)::int),
          'fatigue', jsonb_build_object('v', 3 + floor(random() * 5)::int),
          'hunger', jsonb_build_object('v', 3 + floor(random() * 5)::int)),
        'done', d + time '22:15')
      on conflict (athlete_id, day, moment) do nothing;
    end loop;

    -- Nuovi campi del Report sui giorni già caricati (una volta sola: solo dove mancano).
    update public.daily_entries set "values" = "values" || jsonb_build_object(
        'energy', jsonb_build_object('v', 5 + floor(random() * 5)::int),
        'bristol', jsonb_build_object('v', case when random() < 0.12 then to_jsonb('none'::text)
          when random() < 0.3 then to_jsonb(array[3 + floor(random() * 2)::int, 4 + floor(random() * 3)::int])
          else to_jsonb(array[3 + floor(random() * 3)::int]) end))
    where athlete_id = a and moment = 'morning' and not ("values" ? 'energy');
    update public.daily_entries set "values" = "values" || jsonb_build_object(
        'food_focus', jsonb_build_object('v', 2 + floor(random() * 6)::int),
        'training_enjoyment', jsonb_build_object('v', 5 + floor(random() * 5)::int))
    where athlete_id = a and moment = 'evening' and not ("values" ? 'food_focus');

    -- Scheda: copia di quella attiva di Nave Test, per gli altri atleti che si allenano.
    if 'training' = any (ath.modules) then
      select id into prog from public.programs where athlete_id = a and status = 'active' limit 1;
      if prog is null then
        select p.id into src_program from public.programs p join auth.users u on u.id = p.athlete_id
          where u.email = 'nave@test.it' and p.status = 'active' limit 1;
        if src_program is not null then
          prog := md5('seed:program:' || a)::uuid;
          insert into public.programs (id, athlete_id, professional_id, name, notes, training_weekdays, status, starts_on, created_at)
          select prog, a, own, 'Forza base · blocco 1', notes, training_weekdays, 'active', current_date - 35, now() - interval '36 days'
          from public.programs where id = src_program on conflict do nothing;
          insert into public.program_sessions (id, program_id, position, name, notes)
          select md5('seed:session:' || a || ps.id)::uuid, prog, ps.position, ps.name, ps.notes
          from public.program_sessions ps where ps.program_id = src_program on conflict (id) do nothing;
          insert into public.session_exercises (id, session_id, position, exercise_id, name, group_label, sets, reps, load, tempo, rir, rest_seconds, notes, film, bodyweight)
          select md5('seed:sx:' || a || se.id)::uuid, md5('seed:session:' || a || se.session_id)::uuid, se.position, null, se.name,
            se.group_label, se.sets, se.reps, se.load, se.tempo, se.rir, se.rest_seconds, se.notes, se.film, se.bodyweight
          from public.session_exercises se join public.program_sessions ps on ps.id = se.session_id
          where ps.program_id = src_program on conflict (id) do nothing;
        end if;
      end if;

      -- Sedute svolte nelle ultime 5 settimane, nei giorni della scheda, a rotazione.
      if prog is not null then
        n := 0;
        select training_weekdays into wdays from public.programs where id = prog;
        for i in reverse 35..1 loop
          d := current_date - i;
          continue when not extract(dow from d)::int = any (wdays);
          select * into sess from public.program_sessions where program_id = prog
            order by position offset (n % greatest((select count(*) from public.program_sessions where program_id = prog), 1)) limit 1;
          n := n + 1;
          exit when sess.id is null;
          wid := md5('seed:workout:' || a || d)::uuid;
          continue when exists (select 1 from public.workout_logs where athlete_id = a and performed_on = d);
          -- Una seduta saltata ogni tanto, con il motivo.
          if random() < ath.skip / 2 then
            insert into public.workout_logs (id, athlete_id, program_id, session_id, session_name, performed_on, status, notes, client_updated_at, synced_at)
            values (wid, a, prog, sess.id, sess.name, d, 'skipped', 'Turno al lavoro, recupero la prossima volta.', d + time '20:00', d + time '20:00')
            on conflict do nothing;
            continue;
          end if;
          insert into public.workout_logs (id, athlete_id, program_id, session_id, session_name, performed_on, status, notes, started_at, finished_at, client_updated_at, synced_at)
          values (wid, a, prog, sess.id, sess.name, d, 'done',
            case when random() < 0.3 then (array['Buone sensazioni, carichi saliti.', 'Poco sonno, ho tenuto i carichi.', 'Fastidio leggero al gomito sui curl.', 'Palestra piena, ho invertito due esercizi.'])[1 + floor(random() * 4)::int] else '' end,
            d + time '18:30', d + time '19:35', d + time '19:35', d + time '19:36')
          on conflict do nothing;
          for ex in select * from public.session_exercises where session_id = sess.id order by position loop
            base := coalesce(nullif(substring(ex.load from '([0-9]+(?:[.,][0-9]+)?)\s*kg'), '')::numeric,
              case when ex.name ilike 'croci%' then 15 when ex.name ilike 'push-down%' then 25 when ex.name ilike 'lat machine%' then 55
                   when ex.name ilike 'calf%' then 60 else 20 end);
            for k in 1..ex.sets loop
              insert into public.set_logs (id, workout_id, session_exercise_id, exercise_name, set_index, load, reps, note, done_at, client_updated_at)
              values (md5('seed:set:' || wid || ex.id || k)::uuid, wid, ex.id, ex.name, k - 1,
                case when ex.bodyweight then 0 else round(base * ath.factor * (0.92 + (35 - i) * 0.003) / 2.5) * 2.5 end,
                coalesce(nullif(substring(ex.reps from '^([0-9]+)'), '')::int, 8) + floor(random() * 3)::int - case when k = ex.sets then 1 else 0 end,
                case when ex.name ilike 'curl%' and k = ex.sets and random() < 0.3 then 'Fastidio al gomito, fermato prima' else '' end,
                d + time '18:30' + (ex.position * 12 + k * 3) * interval '1 minute', d + time '19:35')
              on conflict do nothing;
            end loop;
          end loop;
        end loop;
      end if;
    end if;

    -- Resoconti settimanali confermati (domenica), con i valori calcolati dai giornalieri.
    for k in 1..5 loop
      w_end := cur_end - 7 * k;
      -- Chi ha meno settimane confermate ha saltato le più recenti.
      continue when k <= 5 - ath.last_weeks;
      continue when exists (select 1 from public.weekly_checkins where athlete_id = a and week_end = w_end);
      select coalesce(jsonb_object_agg(key, jsonb_build_object('value', val, 'origin', 'computed', 'computed', val, 'count', c)), '{}')
        into snap
      from (
        select key, count(*) c,
          round(avg((e."values" -> key ->> 'v')::numeric), case key when 'steps' then 0 when 'sleep_hours' then 2 else 1 end) val
        from public.daily_entries e, unnest(array['weight','sleep_hours','sleep_quality','steps','stress','fatigue','hunger']) key
        where e.athlete_id = a and e.day between w_end - 6 and w_end and e."values" ? key
        group by key
      ) s;
      select count(*) into cnt from public.workout_logs where athlete_id = a and status = 'done' and performed_on between w_end - 6 and w_end;
      n := 6 + floor(random() * 4)::int;
      snap := snap || jsonb_build_object(
        'workouts_done', jsonb_build_object('value', cnt, 'origin', 'override', 'computed', null, 'count', 0),
        'diet_adherence', jsonb_build_object('value', n, 'origin', 'override', 'computed', null, 'count', 0));
      insert into public.weekly_checkins (id, athlete_id, week_end, overrides, answers, notes, snapshot, status, confirmed_at, updated_at)
      values (md5('seed:weekly:' || a || w_end)::uuid, a, w_end,
        jsonb_build_object('workouts_done', jsonb_build_object('v', cnt), 'diet_adherence', jsonb_build_object('v', n)),
        jsonb_build_object(
          'workouts_comment', (array['Sedute regolari, carichi in salita su panca.', 'Una seduta saltata per lavoro.', 'Bene, ma stanco a fine settimana.', 'Squat migliorato, più stabile in buca.'])[1 + floor(random() * 4)::int],
          'nutrition_notes', (array['Sabato cena fuori, pizza.', 'Tutto secondo piano.', 'Fatica con lo spuntino del pomeriggio.', 'Ho sostituito il tonno con il pollo due volte.'])[1 + floor(random() * 4)::int]),
        case when k = 1 then 'Settimana pesante al lavoro, ma ho tenuto il piano.' else '' end,
        snap, 'confirmed', (w_end + time '20:30'), (w_end + time '20:30'))
      on conflict do nothing;
    end loop;

    -- Chat: qualche scambio recente. L'ultimo messaggio dell'atleta resta da leggere per Giulia e Luca.
    insert into public.messages (id, care_link_id, sender_id, body, created_at, read_at)
    select md5('seed:msg:' || a || m.n)::uuid, link, case when m.from_coach then own else a end, m.body,
      now() - m.ago, case when m.unread then null else now() - m.ago + interval '5 minutes' end
    from (values
      (1, true,  'Ciao! Ho visto il check-in di domenica, come va il recupero tra le sedute?', interval '6 days', false),
      (2, false, 'Bene, solo un po'' di indolenzimento il giorno dopo le gambe.', interval '6 days' - interval '2 hours', false),
      (3, true,  'Normale nelle prime settimane. Se dura più di due giorni scrivimi.', interval '6 days' - interval '3 hours', false),
      (4, false, case ath.full_name when 'Giulia Bassi' then 'Sul Romanian deadlift sento più la schiena che i femorali, è normale?'
                                    when 'Luca Ferri' then 'Questa settimana sono stato fuori per lavoro, posso mandare il check-in lunedì?'
                                    else 'Ok, grazie!' end, interval '20 hours', ath.full_name in ('Giulia Bassi', 'Luca Ferri'))
    ) m(n, from_coach, body, ago, unread)
    where link is not null and ath.email <> 'nave@test.it'
    on conflict do nothing;
  end loop;

  -- ------------------------------------------------------------ Commenti sul check-in
  insert into public.checkin_comments (id, weekly_checkin_id, author_id, field_key, kind, body, created_at)
  select md5('seed:comment:' || w.id)::uuid, w.id, coach, 'weight', 'comment',
    'Peso in calo regolare, ottimo. Teniamo così anche la prossima settimana.', w.confirmed_at + interval '14 hours'
  from public.weekly_checkins w join auth.users u on u.id = w.athlete_id
  where u.email = 'nave@test.it' and w.week_end = cur_end - 7
  on conflict do nothing;
  insert into public.checkin_comments (id, weekly_checkin_id, author_id, field_key, kind, body, created_at)
  select md5('seed:question:' || w.id)::uuid, w.id, coalesce((select l.professional_id from public.care_links l
      where l.athlete_id = w.athlete_id and l.status = 'active' order by l.started_at limit 1), coach), 'sleep_hours', 'question',
    'Dormi meno di 7 ore quasi ogni notte: riesci ad anticipare di mezz''ora?', w.confirmed_at + interval '15 hours'
  from public.weekly_checkins w join auth.users u on u.id = w.athlete_id
  where u.email = 'giulia.bassi@test.it' and w.week_end = cur_end - 7
  on conflict do nothing;

  -- ------------------------------------------------------------ Agenda del coach
  insert into public.coach_tasks (id, professional_id, athlete_id, title, due_on, done_at, created_at)
  select md5('seed:task:' || t.title)::uuid, coach, (select id from auth.users where email = t.email), t.title,
    current_date + t.due, case when t.done then now() - interval '1 day' end, now() - interval '5 days'
  from (values
    ('nave@test.it', 'Rivedere il pranzo dei giorni di riposo', 1, false),
    ('giulia.bassi@test.it', 'Preparare la scheda del blocco 2', 3, false),
    ('luca.ferri@test.it', 'Sentire Luca per i check-in mancanti', -1, false),
    ('marco.riva@test.it', 'Aumentare le kcal di 150 nei giorni di allenamento', 5, false),
    ('sara.lodi@test.it', 'Controllare il video dello squat', -3, true)
  ) t(email, title, due, done)
  on conflict do nothing;

  -- ------------------------------------------------------------ Intolleranze e catalogo esercizi
  insert into public.athlete_diet_notes (athlete_id, lactose_intolerant, allergens, other, updated_by)
  select id, email = 'luca.ferri@test.it', case when email = 'sara.lodi@test.it' then array['frutta_a_guscio'] else '{}' end,
    null, coach from auth.users where email in ('luca.ferri@test.it', 'sara.lodi@test.it')
  on conflict do nothing;

  insert into public.exercises (id, owner_id, name, instructions, video_url, bodyweight)
  select md5('seed:exercise:' || e.name)::uuid, coach, e.name, e.instr, null, e.bw
  from (values
    ('Panca piana con bilanciere', 'Scapole addotte e depresse, piedi a terra. Bilanciere sullo sterno, gomiti a 45°.', false),
    ('Squat con bilanciere', 'Bilanciere sui trapezi, scendi sotto il parallelo mantenendo il busto stabile.', false),
    ('Stacco rumeno', 'Ginocchia leggermente flesse, spingi il bacino indietro e scendi finché senti i femorali.', false),
    ('Trazioni alla sbarra', 'Presa prona poco più larga delle spalle, petto verso la sbarra, scendi controllato.', true),
    ('Rematore con bilanciere', 'Busto a 45°, tira verso l''ombelico senza slanci.', false),
    ('Military press con manubri', 'Seduto, schiena appoggiata, spingi sopra la testa senza inarcare.', false),
    ('Lat machine presa stretta', 'Petto in fuori, tira verso lo sterno, gomiti vicini al corpo.', false),
    ('Affondi camminati', 'Passo lungo, ginocchio posteriore vicino a terra, busto dritto.', false),
    ('Curl con manubri', 'Gomiti fermi ai fianchi, sali in 1 secondo e scendi in 3.', false),
    ('Plank', 'Corpo in linea, glutei contratti, respira normalmente.', true)
  ) e(name, instr, bw)
  on conflict do nothing;

  -- Un invito ancora da accettare.
  insert into public.invites (id, email, full_name, invited_by, studio_id, modules, expires_at, created_at)
  values (md5('seed:invite:elena')::uuid, 'elena.conti@test.it', 'Elena Conti', coach, studio,
    array['training', 'checkin'], now() + interval '5 days', now() - interval '2 days')
  on conflict do nothing;

  -- ------------------------------------------------------------ Notifiche principali
  insert into public.notifications (recipient_id, kind, title, body, link, created_at)
  select coach, n.kind, n.title, n.body, y.link, now() - n.ago
  from (values
    ('message', 'Giulia Bassi', 'Sul Romanian deadlift sento più la schiena che i femorali, è normale?', 'giulia.bassi@test.it', interval '20 hours'),
    ('message', 'Luca Ferri', 'Questa settimana sono stato fuori per lavoro, posso mandare il check-in lunedì?', 'luca.ferri@test.it', interval '20 hours'),
    ('weekly_confirmed', 'Marco Riva ha inviato il check-in settimanale', '', 'marco.riva@test.it', interval '6 days')
  ) n(kind, title, body, email, ago)
  cross join lateral (select l.id lid, l.athlete_id aid from public.care_links l join auth.users u on u.id = l.athlete_id
    where u.email = n.email and l.professional_id = coach) x
  cross join lateral (select case n.kind when 'message' then '/messaggi/' || x.lid else '/atleti/' || x.aid end link) y
  where not exists (select 1 from public.notifications o where o.recipient_id = coach and o.title = n.title and o.link = y.link);

  alter table public.weekly_checkins enable trigger weekly_notify;
  alter table public.checkin_comments enable trigger checkin_comment_notify;
  alter table public.messages enable trigger messages_notify;
end
$seed$;


-- Piano alimentare FINTO per gli atleti di prova con il modulo alimentazione che non ne hanno uno attivo.
-- Nave Test ha già il suo, importato dal PDF: questo blocco non lo tocca.
insert into public.nutrition_plans (athlete_id, created_by, title, version, valid_from, status, week_pattern, content, review, parser_version, activated_at)
select cl.athlete_id, cl.professional_id, 'Piano alimentare (prova)', 1, current_date - 42, 'active',
  array['A','B','A','B','A','B','B'], $pf${"schema": 1, "parserVersion": "demo", "source": "demo", "athleteName": "", "version": 1, "startDate": null, "weekPattern": ["A", "B", "A", "B", "A", "B", "B"], "weeklyAverage": null, "dayTypes": [{"key": "A", "label": "Giorni di allenamento", "training": true, "printed": {"carbs": 250, "protein": 128, "fat": 50, "kcal": 1955}, "meals": [{"key": "A.colazione", "name": "Colazione", "printed": {"carbs": 70, "protein": 30, "fat": 12, "kcal": 510}, "groups": [{"key": "A.colazione.1", "options": [{"key": "A.colazione.1.1", "isDefault": true, "components": [{"name": "Fiocchi d'avena", "qty": 60, "unit": "g", "raw": "Fiocchi d'avena 60g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.colazione.2", "options": [{"key": "A.colazione.2.1", "isDefault": true, "components": [{"name": "Yogurt greco 0%", "qty": 170, "unit": "g", "raw": "Yogurt greco 0% 170g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.colazione.3", "options": [{"key": "A.colazione.3.1", "isDefault": true, "components": [{"name": "Frutti di bosco", "qty": 100, "unit": "g", "raw": "Frutti di bosco 100g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.colazione.4", "options": [{"key": "A.colazione.4.1", "isDefault": true, "components": [{"name": "Burro di arachidi", "qty": 15, "unit": "g", "raw": "Burro di arachidi 15g"}], "notes": [], "maxPerWeek": null}]}]}, {"key": "A.pranzo", "name": "Pranzo", "printed": {"carbs": 85, "protein": 40, "fat": 15, "kcal": 630}, "groups": [{"key": "A.pranzo.1", "options": [{"key": "A.pranzo.1.1", "isDefault": true, "components": [{"name": "Riso basmati", "qty": 90, "unit": "g", "raw": "Riso basmati 90g"}], "notes": [], "maxPerWeek": null}, {"key": "A.pranzo.1.2", "isDefault": false, "components": [{"name": "Pasta integrale", "qty": 90, "unit": "g", "raw": "Pasta integrale 90g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.pranzo.2", "options": [{"key": "A.pranzo.2.1", "isDefault": true, "components": [{"name": "Petto di pollo", "qty": 150, "unit": "g", "raw": "Petto di pollo 150g"}], "notes": [], "maxPerWeek": null}, {"key": "A.pranzo.2.2", "isDefault": false, "components": [{"name": "Merluzzo", "qty": 200, "unit": "g", "raw": "Merluzzo 200g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.pranzo.3", "options": [{"key": "A.pranzo.3.1", "isDefault": true, "components": [{"name": "Verdure di stagione", "qty": 200, "unit": "g", "raw": "Verdure di stagione 200g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.pranzo.4", "options": [{"key": "A.pranzo.4.1", "isDefault": true, "components": [{"name": "Olio extravergine di oliva", "qty": 10, "unit": "g", "raw": "Olio extravergine di oliva 10g"}], "notes": [], "maxPerWeek": null}]}]}, {"key": "A.spuntino", "name": "Spuntino", "printed": {"carbs": 35, "protein": 20, "fat": 5, "kcal": 265}, "groups": [{"key": "A.spuntino.1", "options": [{"key": "A.spuntino.1.1", "isDefault": true, "components": [{"name": "Gallette di riso", "qty": 30, "unit": "g", "raw": "Gallette di riso 30g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.spuntino.2", "options": [{"key": "A.spuntino.2.1", "isDefault": true, "components": [{"name": "Bresaola", "qty": 60, "unit": "g", "raw": "Bresaola 60g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.spuntino.3", "options": [{"key": "A.spuntino.3.1", "isDefault": true, "components": [{"name": "Mela", "qty": 150, "unit": "g", "raw": "Mela 150g"}], "notes": [], "maxPerWeek": null}]}]}, {"key": "A.cena", "name": "Cena", "printed": {"carbs": 60, "protein": 38, "fat": 18, "kcal": 550}, "groups": [{"key": "A.cena.1", "options": [{"key": "A.cena.1.1", "isDefault": true, "components": [{"name": "Patate", "qty": 300, "unit": "g", "raw": "Patate 300g"}], "notes": [], "maxPerWeek": null}, {"key": "A.cena.1.2", "isDefault": false, "components": [{"name": "Pane integrale", "qty": 80, "unit": "g", "raw": "Pane integrale 80g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.cena.2", "options": [{"key": "A.cena.2.1", "isDefault": true, "components": [{"name": "Salmone", "qty": 150, "unit": "g", "raw": "Salmone 150g"}], "notes": [], "maxPerWeek": null}, {"key": "A.cena.2.2", "isDefault": false, "components": [{"name": "Uova", "qty": 2, "unit": "pezzi", "raw": "Uova 2pezzi"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.cena.3", "options": [{"key": "A.cena.3.1", "isDefault": true, "components": [{"name": "Verdure di stagione", "qty": 250, "unit": "g", "raw": "Verdure di stagione 250g"}], "notes": [], "maxPerWeek": null}]}, {"key": "A.cena.4", "options": [{"key": "A.cena.4.1", "isDefault": true, "components": [{"name": "Olio extravergine di oliva", "qty": 10, "unit": "g", "raw": "Olio extravergine di oliva 10g"}], "notes": [], "maxPerWeek": null}]}]}]}, {"key": "B", "label": "Giorni di riposo", "training": false, "printed": {"carbs": 145, "protein": 108, "fat": 53, "kcal": 1500}, "meals": [{"key": "B.colazione", "name": "Colazione", "printed": {"carbs": 50, "protein": 30, "fat": 15, "kcal": 455}, "groups": [{"key": "B.colazione.1", "options": [{"key": "B.colazione.1.1", "isDefault": true, "components": [{"name": "Pane integrale", "qty": 60, "unit": "g", "raw": "Pane integrale 60g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.colazione.2", "options": [{"key": "B.colazione.2.1", "isDefault": true, "components": [{"name": "Yogurt greco 0%", "qty": 170, "unit": "g", "raw": "Yogurt greco 0% 170g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.colazione.3", "options": [{"key": "B.colazione.3.1", "isDefault": true, "components": [{"name": "Kiwi", "qty": 150, "unit": "g", "raw": "Kiwi 150g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.colazione.4", "options": [{"key": "B.colazione.4.1", "isDefault": true, "components": [{"name": "Burro di arachidi", "qty": 15, "unit": "g", "raw": "Burro di arachidi 15g"}], "notes": [], "maxPerWeek": null}]}]}, {"key": "B.pranzo", "name": "Pranzo", "printed": {"carbs": 55, "protein": 40, "fat": 18, "kcal": 545}, "groups": [{"key": "B.pranzo.1", "options": [{"key": "B.pranzo.1.1", "isDefault": true, "components": [{"name": "Farro", "qty": 70, "unit": "g", "raw": "Farro 70g"}], "notes": [], "maxPerWeek": null}, {"key": "B.pranzo.1.2", "isDefault": false, "components": [{"name": "Quinoa", "qty": 70, "unit": "g", "raw": "Quinoa 70g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.pranzo.2", "options": [{"key": "B.pranzo.2.1", "isDefault": true, "components": [{"name": "Tacchino", "qty": 150, "unit": "g", "raw": "Tacchino 150g"}], "notes": [], "maxPerWeek": null}, {"key": "B.pranzo.2.2", "isDefault": false, "components": [{"name": "Ceci", "qty": 200, "unit": "g", "raw": "Ceci 200g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.pranzo.3", "options": [{"key": "B.pranzo.3.1", "isDefault": true, "components": [{"name": "Verdure di stagione", "qty": 250, "unit": "g", "raw": "Verdure di stagione 250g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.pranzo.4", "options": [{"key": "B.pranzo.4.1", "isDefault": true, "components": [{"name": "Olio extravergine di oliva", "qty": 12, "unit": "g", "raw": "Olio extravergine di oliva 12g"}], "notes": [], "maxPerWeek": null}]}]}, {"key": "B.cena", "name": "Cena", "printed": {"carbs": 40, "protein": 38, "fat": 20, "kcal": 500}, "groups": [{"key": "B.cena.1", "options": [{"key": "B.cena.1.1", "isDefault": true, "components": [{"name": "Patate", "qty": 200, "unit": "g", "raw": "Patate 200g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.cena.2", "options": [{"key": "B.cena.2.1", "isDefault": true, "components": [{"name": "Orata", "qty": 200, "unit": "g", "raw": "Orata 200g"}], "notes": [], "maxPerWeek": null}, {"key": "B.cena.2.2", "isDefault": false, "components": [{"name": "Fesa di vitello", "qty": 150, "unit": "g", "raw": "Fesa di vitello 150g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.cena.3", "options": [{"key": "B.cena.3.1", "isDefault": true, "components": [{"name": "Verdure di stagione", "qty": 250, "unit": "g", "raw": "Verdure di stagione 250g"}], "notes": [], "maxPerWeek": null}]}, {"key": "B.cena.4", "options": [{"key": "B.cena.4.1", "isDefault": true, "components": [{"name": "Olio extravergine di oliva", "qty": 12, "unit": "g", "raw": "Olio extravergine di oliva 12g"}], "notes": [], "maxPerWeek": null}]}]}]}], "supplements": [{"name": "Vitamina D3", "product": "Vitamina D3", "brand": "", "dose": {"qty": 1, "unit": "capsula"}, "instructions": null, "schedule": "daily", "moment": "Dopo pranzo", "raw": "Vitamina D3 1 capsula"}], "portionTables": [], "notes": ["Piano dimostrativo con dati inventati."], "frequencyRules": [], "warnings": []}$pf$::jsonb, '[]', 'demo', now() - interval '42 days'
from public.care_links cl
join auth.users u on u.id = cl.athlete_id
where cl.status = 'active' and 'nutrition' = any(cl.modules)
  and u.email like '%@test.it' and u.email not in ('nave@test.it', 'vals@test.it', 'pino@test.it', 'toty@test.it', 'avvio@test.it', 'ruggeatleta@test.it')
  and not exists (select 1 from public.nutrition_plans np where np.athlete_id = cl.athlete_id);


-- Diario dei pasti degli ultimi 6 giorni per gli atleti di prova con un piano attivo (non Nave Test, che dal 7/12
-- usa l'app davvero, né Valentina Test). I pasti e le alternative si leggono dal piano già nel database:
-- qui non c'è nessun dato della dieta. Qualche pasto saltato e qualche nota
-- per il coach. Senza notifiche, per non riempire la campanella del coach.
alter table public.meal_logs disable trigger meal_note_notify;

with ath as (
  select np.athlete_id, np.id plan_id, np.content
  from public.nutrition_plans np join auth.users u on u.id = np.athlete_id
  where np.status = 'active' and u.email like '%@test.it' and u.email not in ('nave@test.it', 'vals@test.it', 'pino@test.it', 'toty@test.it', 'avvio@test.it', 'ruggeatleta@test.it')
), days as (
  select a.*, d::date as day,
    coalesce(
      (select t from jsonb_array_elements(a.content->'dayTypes') t
        where jsonb_array_length(coalesce(a.content->'weekPattern', '[]')) = 7
          and t->>'key' = a.content->'weekPattern'->>(extract(isodow from d)::int - 1) limit 1),
      a.content->'dayTypes'->0) as dtype
  from ath a cross join generate_series(current_date - 6, current_date - 1, interval '1 day') d
), meals as (
  select days.athlete_id, days.plan_id, days.day, m.meal, m.ord,
    abs(hashtext(days.athlete_id::text || days.day::text || (m.meal->>'key'))) as h
  from days cross join lateral jsonb_array_elements(days.dtype->'meals') with ordinality m(meal, ord)
), picked as (
  select meals.*, g.grp, g.gord,
    g.grp->'options'->(abs(hashtext(meals.day::text || (g.grp->>'key'))) % greatest(jsonb_array_length(g.grp->'options'), 1)) as opt
  from meals cross join lateral jsonb_array_elements(meals.meal->'groups') with ordinality g(grp, gord)
)
insert into public.meal_logs (athlete_id, day, kind, item_key, item_name, plan_id, status, choices, choice_names, note, created_by, created_at, updated_at)
select p.athlete_id, p.day, 'meal', p.meal->>'key', p.meal->>'name', p.plan_id,
  case when p.h % 13 = 0 then 'skipped' else 'done' end,
  coalesce(jsonb_object_agg(p.grp->>'key', p.opt->>'key') filter (where p.opt is not null), '{}'),
  array_agg((select string_agg(c->>'name', ' + ') from jsonb_array_elements(p.opt->'components') c) order by p.gord),
  case when p.h % 13 = 0 then 'Riunione lunga, ho saltato il pasto e recuperato con uno spuntino.'
       when p.h % 7 = 0 then (array['Porzione di verdura più piccola, non avevo fame.',
                                    'Fuori casa: ho preso l''alternativa più simile che c''era.',
                                    'Mi sono sentito gonfio dopo, da tenere d''occhio.',
                                    'Ho aggiunto un caffè, nient''altro di diverso.'])[1 + (p.h / 7) % 4]
       else '' end,
  p.athlete_id,
  p.day + time '08:00' + (p.ord * interval '3 hours'), p.day + time '08:00' + (p.ord * interval '3 hours')
from picked p
group by p.athlete_id, p.plan_id, p.day, p.meal, p.ord, p.h
on conflict (athlete_id, day, kind, item_key) do nothing;

-- Integratori presi negli stessi giorni (uno ogni tanto dimenticato).
insert into public.meal_logs (athlete_id, day, kind, item_key, item_name, plan_id, status, created_by, created_at, updated_at)
select np.athlete_id, d::date, 'supplement', s->>'name', s->>'name', np.id, 'done', np.athlete_id, d + time '21:00', d + time '21:00'
from public.nutrition_plans np
join auth.users u on u.id = np.athlete_id
cross join generate_series(current_date - 6, current_date - 1, interval '1 day') d
cross join lateral jsonb_array_elements(coalesce(np.content->'supplements', '[]')) s
where np.status = 'active' and u.email like '%@test.it' and u.email not in ('nave@test.it', 'vals@test.it', 'pino@test.it', 'toty@test.it', 'avvio@test.it', 'ruggeatleta@test.it')
  and abs(hashtext(np.athlete_id::text || d::text || (s->>'name'))) % 6 <> 0
on conflict (athlete_id, day, kind, item_key) do nothing;

alter table public.meal_logs enable trigger meal_note_notify;

-- Rese crudo/cotto "pesate" dagli atleti di prova (per vedere "la tua resa" in Cucina). Meal prep e lista
-- della spesa no: si creano provando l'app. Il blocco aspetta che la migrazione della cucina sia applicata.
do $kitchen$
begin
  if to_regclass('public.food_yields') is null then return; end if;
  execute $q$
    insert into public.food_yields (athlete_id, food_key, method, factor, samples, last_raw, last_cooked, updated_at)
    select u.id, y.food_key, y.method, y.factor, y.samples, y.raw, y.cooked, now() - interval '3 days'
    from auth.users u
    cross join (values ('riso basmati', 'bollito', 2.65, 2, 270, 715), ('petto pollo', 'piastra', 0.72, 3, 450, 324)) y(food_key, method, factor, samples, raw, cooked)
    where u.email like '%@test.it' and u.email not in ('nave@test.it', 'vals@test.it', 'pino@test.it', 'toty@test.it', 'avvio@test.it', 'ruggeatleta@test.it') and exists (select 1 from public.nutrition_plans np where np.athlete_id = u.id and np.status = 'active')
    on conflict (athlete_id, food_key, method) do nothing
  $q$;
end;
$kitchen$;


-- Valentina Navetta «Vals» (vals@test.it, prima comune@test.it), seguita da Rugge solo per alimentazione e check-in: niente Allenamento.
-- Account per le prove di Nave: parte vuoto (nessuno storico finto, nessun piano finto); il piano alimentare
-- lo importa il coach dall'app. La password nasce a caso: la prima si crea dalla Gestione.
do $valentina$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  luca uuid := (select id from auth.users where email = 'luca.ferri@test.it');
  a uuid := md5('seed:user:vals@test.it')::uuid;
  s uuid;
begin
  if coach is null then return; end if;
  select studio_id into s from public.studio_members where profile_id = coach and role = 'owner' limit 1;
  if not exists (select 1 from auth.users where email = 'vals@test.it') then
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', a, 'authenticated', 'authenticated', 'vals@test.it',
      crypt(gen_random_uuid()::text, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', 'Valentina Navetta'), now(), now(), '', '', '', '', '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (a::text, a, jsonb_build_object('sub', a::text, 'email', 'vals@test.it', 'email_verified', true), 'email', now(), now(), now());
    insert into public.profiles (id, full_name) values (a, 'Valentina Navetta') on conflict (id) do nothing;
    update public.profiles set full_name = 'Valentina Navetta', role = 'athlete' where id = a;
  end if;
  select id into a from auth.users where email = 'vals@test.it';
  if s is not null then
    insert into public.studio_members (studio_id, profile_id, role) values (s, a, 'member') on conflict do nothing;
  end if;
  insert into public.care_links (athlete_id, professional_id, studio_id, modules)
  values (a, coach, s, array['nutrition', 'checkin'])
  on conflict (athlete_id, professional_id) do nothing;
  -- Report come gli altri atleti di Rugge senza allenamento (stessa configurazione di Luca Ferri).
  insert into public.checkin_settings (athlete_id, config, updated_by)
  select a, config, coach from public.checkin_settings where athlete_id = luca
  on conflict (athlete_id) do nothing;
  -- Niente domande sull'allenamento: non ha il modulo (piacere di allenarsi, sedute svolte e commento).
  update public.checkin_settings set config = config
    || jsonb_build_object('evening', coalesce((select jsonb_agg(k) from jsonb_array_elements(config->'evening') k
         where k #>> '{}' <> 'training_enjoyment'), '[]'::jsonb))
    || jsonb_build_object('weekly', coalesce((select jsonb_agg(w) from jsonb_array_elements(config->'weekly') w
         where coalesce(w->>'key', w #>> '{}') not in ('training_enjoyment', 'workouts_done', 'workouts_comment')), '[]'::jsonb))
  where athlete_id = a and (config->'evening' ? 'training_enjoyment'
    or exists (select 1 from jsonb_array_elements(config->'weekly') w
      where coalesce(w->>'key', w #>> '{}') in ('training_enjoyment', 'workouts_done', 'workouts_comment')));
end;
$valentina$;

-- Andrea Navetta «Nave» (nave@test.it, prima atleta@test.it, «Nave Test») riparte da zero il 7/12 con le sue 4 sedute vere (Upper 1, Lower 1, Upper 2, Lower 2),
-- copiate dalle sue schermate. Toglie lo storico prima del 7/12 (Report, settimanali, sedute, diario pasti, cucina,
-- salute, cambi di giorno vecchi); restano il piano alimentare, la chat, gli appuntamenti e quello inserito dal 7/12.
-- Gira una volta sola: se la scheda Upper / Lower c'è già non fa niente.
do $navetest$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  a uuid := (select id from auth.users where email = 'nave@test.it');
  prog uuid := md5('seed:nave:upper-lower')::uuid;
  cutoff date := date '2026-12-07';
  wdays int[];
begin
  if coach is null or a is null then return; end if;
  if exists (select 1 from public.programs where id = prog) then return; end if;
  wdays := coalesce((select training_weekdays from public.programs where athlete_id = a and status = 'active' limit 1), array[1, 2, 4, 6]);

  delete from public.workout_logs where athlete_id = a and performed_on < cutoff;
  delete from public.programs where athlete_id = a;
  delete from public.schedule_overrides where athlete_id = a and day <> cutoff;
  delete from public.daily_entries where athlete_id = a and day < cutoff;
  delete from public.weekly_checkins where athlete_id = a and week_end < cutoff;
  delete from public.meal_logs where athlete_id = a and day < cutoff;
  delete from public.health_daily where athlete_id = a and day < cutoff;
  delete from public.health_samples where athlete_id = a and day < cutoff;
  delete from public.cooking_logs where athlete_id = a and created_at < cutoff;
  delete from public.meal_preps where athlete_id = a and created_at < cutoff;
  delete from public.shopping_lists where athlete_id = a and created_at < cutoff;
  delete from public.food_yields where athlete_id = a and updated_at < cutoff;
  delete from public.notifications where recipient_id = a and kind = 'checkin_comment' and created_at < cutoff;

  -- Esercizi nel catalogo di Rugge, con gruppo muscolare e video (link controllati uno per uno).
  insert into public.exercises (id, owner_id, name, instructions, video_url, bodyweight, muscle_group)
  select md5('seed:exercise:' || e.name)::uuid, coach, e.name, '', e.video, e.bw, e.mg
  from (values
    ('Scott-curl unilaterale con manubrio', 'https://youtube.com/shorts/9MYDPPbsAAI', false, 'Bicipiti'),
    ('Alzate laterali su panca ai cavi doppi', 'https://youtube.com/shorts/l7adlq7fIps', false, 'Deltoide laterale'),
    ('Seal-row con bilanciere sagomato', null, false, 'Upper-back'),
    ('Spinte su panca 30° con manubri', 'https://youtu.be/qY4hlQn5Dak', false, 'Pettorali'),
    ('Pull-down sagittale unilaterale con maniglia', 'https://youtu.be/tffImWNPrOs', false, 'Dorsali'),
    ('Crunch al cavo', 'https://youtube.com/shorts/1o2g5SZd6Gs', false, 'Addominali'),
    ('Flesso-estensione spinale alla panca romana', 'https://youtube.com/shorts/zNhG70AyEAw', false, 'Erettori spinali'),
    ('Push-down su panca al cavo', 'https://youtube.com/shorts/G3O2wUrihQU', false, 'Tricipiti'),
    ('French-press al cavo', null, false, 'Tricipiti'),
    ('Plank', 'https://youtu.be/KyClvRbkf3M', true, 'Addominali'),
    ('Calf-raise alla leg-press orizzontale', 'https://youtu.be/YEi_UUE52-I', false, 'Polpacci'),
    ('Leg-curl sdraiata', null, false, 'Ischiocrurali'),
    ('Hip-hinge alla panca romana', 'https://youtu.be/lNig-XSIo8Q', false, 'Glutei'),
    ('Adductor machine', null, false, 'Adduttori coscia'),
    ('Squat bulgaro al multipower', null, false, 'Quadricipiti'),
    ('Curl unilaterale con maniglia al cavo alto', 'https://youtube.com/shorts/m1H-5h76YqI', false, 'Bicipiti'),
    ('Hammer-curl con corda al cavo basso', null, false, 'Bicipiti'),
    ('Spinte su panca 80° ai cavi doppi regolabili con maniglie', 'https://youtu.be/DEQxbNe2YFM', false, 'Deltoide frontale'),
    ('Trazioni alla sbarra presa neutra', null, true, 'Dorsali'),
    ('Ab-roller', 'https://youtu.be/KyClvRbkf3M', true, 'Addominali'),
    ('Stacchi a gambe semi-tese con bilanciere', 'https://youtu.be/-kALeMFdOBA', false, 'Ischiocrurali'),
    ('Affondi in camminata', null, false, 'Quadricipiti')
  ) e(name, video, bw, mg)
  on conflict (id) do update set video_url = coalesce(public.exercises.video_url, excluded.video_url),
    muscle_group = coalesce(public.exercises.muscle_group, excluded.muscle_group);

  insert into public.programs (id, athlete_id, professional_id, name, notes, training_weekdays, status, starts_on)
  values (prog, a, coach, 'Upper / Lower', 'Rotazione: Upper 1, Lower 1, Upper 2, Lower 2.', wdays, 'active', cutoff);
  insert into public.program_sessions (id, program_id, position, name)
  select md5('seed:nave:session:' || s.pos)::uuid, prog, s.pos, s.name
  from (values (1, 'Upper 1'), (2, 'Lower 1'), (3, 'Upper 2'), (4, 'Lower 2')) s(pos, name);

  insert into public.session_exercises (id, session_id, position, exercise_id, name, group_label, sets, reps, load, tempo, rir,
    rest_seconds, notes, film, video_url, bodyweight, set_details)
  select md5('seed:nave:sx:' || x.s || ':' || x.p)::uuid, md5('seed:nave:session:' || x.s)::uuid, x.p,
    md5('seed:exercise:' || x.name)::uuid, x.name, x.g, x.sets, x.reps, x.load, x.tempo, x.rir, x.rest, x.notes, x.film,
    (select video_url from public.exercises where id = md5('seed:exercise:' || x.name)::uuid),
    (select bodyweight from public.exercises where id = md5('seed:exercise:' || x.name)::uuid), x.det::jsonb
  from (values
    -- Upper 1
    (1, 1, 'Scott-curl unilaterale con manubrio', null, 2, '7-11', 'Carico fisso', '3-1-1-1', '0-0', 90, '', '', '[]'),
    (1, 2, 'Alzate laterali su panca ai cavi doppi', null, 2, '7-11', 'Carico fisso', '3-1-1-1', '0-0', 120, '', '', '[]'),
    (1, 3, 'Seal-row con bilanciere sagomato', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 120, '', '', '[]'),
    (1, 4, 'Spinte su panca 30° con manubri', null, 2, '7-10', 'Carico fisso', '3-2-1-0', '1-1', 150, '', '', '[]'),
    (1, 5, 'Pull-down sagittale unilaterale con maniglia', null, 2, '8-12', 'Carico fisso', '3-1-1-1', '0-0', 120, '', '', '[]'),
    (1, 6, 'Crunch al cavo', 'A1', 2, '8-12', 'Carico fisso', '3-1-2-1', '0-0', 90, 'Jump set con la flesso-estensione spinale.', '', '[]'),
    (1, 7, 'Flesso-estensione spinale alla panca romana', 'A2', 2, '7-10', 'Carico fisso', '3-2-2-1', '1-1', 90, 'Jump set con il crunch al cavo.', '', '[]'),
    -- Lower 1
    (2, 1, 'Push-down su panca al cavo', 'A1', 3, '10-15', 'Carico fisso + drop meccanico', '2-1-1-1', '2-2-2', 0, 'Drop meccanico: passa subito al french-press al cavo.', '', '[]'),
    (2, 2, 'French-press al cavo', 'A2', 3, 'MAX', 'Carico fisso + drop meccanico', '2-1-1-1', '0-0-0', 120, 'Drop meccanico: subito dopo il push-down, stesso carico.', '', '[]'),
    (2, 3, 'Plank', null, 2, '45-75 s', 'Carico fisso', '', '', null, 'RPE 8-9.', 'Ultima serie di lato', '[]'),
    (2, 4, 'Calf-raise alla leg-press orizzontale', null, 3, '12', 'Target set @ 12RM', '3-3-1-1', '', 40, '', '', '[]'),
    (2, 5, 'Leg-curl sdraiata', null, 2, '8-11', 'Carico fisso', '3-1-1-1', '0-0', 120, '', '', '[]'),
    (2, 6, 'Hip-hinge alla panca romana', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 150, '', 'Ultima serie di lato', '[]'),
    (2, 7, 'Adductor machine', null, 3, '10', 'Target set @ 10RM', '3-1-2-2', '', 30, '', '', '[]'),
    (2, 8, 'Squat bulgaro al multipower', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 120, '', '', '[]'),
    -- Upper 2
    (3, 1, 'Curl unilaterale con maniglia al cavo alto', null, 2, '8-12', 'Carico fisso', '3-1-2-1', '0-0', 90, '', '', '[]'),
    (3, 2, 'Hammer-curl con corda al cavo basso', null, 2, '7-11', 'Carico fisso', '2-0-1-1', '0-0', 120, '', '', '[]'),
    (3, 3, 'Seal-row con bilanciere sagomato', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 120, '', '', '[]'),
    (3, 4, 'Spinte su panca 80° ai cavi doppi regolabili con maniglie', null, 2, '7-11', 'Carico fisso', '3-1-2-1', '0-0', 120, '', '', '[]'),
    (3, 5, 'Trazioni alla sbarra presa neutra', null, 3, 'MAX', 'Corpo libero', '3-1-1-1', '1-1', 120, '', 'Ultima serie di lato', '[]'),
    (3, 6, 'Ab-roller', null, 2, 'MAX', 'Target set · corpo libero', '', '', 120, '', 'Prima serie di lato',
      '[{"note": "In piedi con elastico"}, {"note": "In ginocchio"}]'),
    -- Lower 2
    (4, 1, 'Push-down su panca al cavo', 'A1', 3, '10-15', 'Carico fisso + drop meccanico', '2-1-1-1', '2-2-2', 0, 'Drop meccanico: passa subito al french-press al cavo.', '', '[]'),
    (4, 2, 'French-press al cavo', 'A2', 3, 'MAX', 'Carico fisso + drop meccanico', '2-1-1-1', '0-0-0', 120, 'Drop meccanico: subito dopo il push-down, stesso carico.', '', '[]'),
    (4, 3, 'Plank', null, 2, '45-75 s', 'Carico fisso', '', '', null, 'RPE 8-9.', '', '[]'),
    (4, 4, 'Calf-raise alla leg-press orizzontale', null, 3, '12', 'Target set @ 12RM', '3-3-1-1', '', 40, '', '', '[]'),
    (4, 5, 'Leg-curl sdraiata', null, 3, '7-10', 'Carico fisso + back-off', '3-1-1-1', '1', 120, '2 top set a 7-10 e poi 1 back-off a 12-15.', 'Ultima serie di lato',
      '[{"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "12-15", "rir": "0", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (4, 6, 'Stacchi a gambe semi-tese con bilanciere', null, 2, '5-7', 'Back-off', '3-1-1-1', '1', 240, '', 'Ultima serie di lato',
      '[{"row": 0, "reps": "5-7", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "8-11", "rir": "1", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (4, 7, 'Affondi in camminata', null, 2, '7-10 per gamba', 'Carico fisso', '', '1-1', 120, '', '', '[]')
  ) x(s, p, name, g, sets, reps, load, tempo, rir, rest, notes, film, det);
end;
$navetest$;

-- Storico della scheda di Nave Test (Nave 14/12): la versione caricata il 7/12, ricostruita dalle stesse righe del
-- blocco $navetest$, così lo storico mostra cosa Nave ha cambiato a mano il 14/12 (esercizio sostituito, serie,
-- RIR, recuperi, approcci). Gira una volta sola e solo se lo storico della scheda esiste già.
do $navestorico$
declare
  prog uuid := md5('seed:nave:upper-lower')::uuid;
  p public.programs%rowtype;
  snap jsonb;
begin
  select * into p from public.programs where id = prog;
  if p.id is null or to_regclass('public.program_versions') is null then return; end if;
  if exists (select 1 from public.program_versions where program_id = prog and note like 'Ricostruita%') then return; end if;
  with x as (select * from (values
    -- Upper 1
    (1, 1, 'Scott-curl unilaterale con manubrio', null, 2, '7-11', 'Carico fisso', '3-1-1-1', '0-0', 90, '', '', '[]'),
    (1, 2, 'Alzate laterali su panca ai cavi doppi', null, 2, '7-11', 'Carico fisso', '3-1-1-1', '0-0', 120, '', '', '[]'),
    (1, 3, 'Seal-row con bilanciere sagomato', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 120, '', '', '[]'),
    (1, 4, 'Spinte su panca 30° con manubri', null, 2, '7-10', 'Carico fisso', '3-2-1-0', '1-1', 150, '', '', '[]'),
    (1, 5, 'Pull-down sagittale unilaterale con maniglia', null, 2, '8-12', 'Carico fisso', '3-1-1-1', '0-0', 120, '', '', '[]'),
    (1, 6, 'Crunch al cavo', 'A1', 2, '8-12', 'Carico fisso', '3-1-2-1', '0-0', 90, 'Jump set con la flesso-estensione spinale.', '', '[]'),
    (1, 7, 'Flesso-estensione spinale alla panca romana', 'A2', 2, '7-10', 'Carico fisso', '3-2-2-1', '1-1', 90, 'Jump set con il crunch al cavo.', '', '[]'),
    -- Lower 1
    (2, 1, 'Push-down su panca al cavo', 'A1', 3, '10-15', 'Carico fisso + drop meccanico', '2-1-1-1', '2-2-2', 0, 'Drop meccanico: passa subito al french-press al cavo.', '', '[]'),
    (2, 2, 'French-press al cavo', 'A2', 3, 'MAX', 'Carico fisso + drop meccanico', '2-1-1-1', '0-0-0', 120, 'Drop meccanico: subito dopo il push-down, stesso carico.', '', '[]'),
    (2, 3, 'Plank', null, 2, '45-75 s', 'Carico fisso', '', '', null, 'RPE 8-9.', 'Ultima serie di lato', '[]'),
    (2, 4, 'Calf-raise alla leg-press orizzontale', null, 3, '12', 'Target set @ 12RM', '3-3-1-1', '', 40, '', '', '[]'),
    (2, 5, 'Leg-curl sdraiata', null, 2, '8-11', 'Carico fisso', '3-1-1-1', '0-0', 120, '', '', '[]'),
    (2, 6, 'Hip-hinge alla panca romana', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 150, '', 'Ultima serie di lato', '[]'),
    (2, 7, 'Adductor machine', null, 3, '10', 'Target set @ 10RM', '3-1-2-2', '', 30, '', '', '[]'),
    (2, 8, 'Squat bulgaro al multipower', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 120, '', '', '[]'),
    -- Upper 2
    (3, 1, 'Curl unilaterale con maniglia al cavo alto', null, 2, '8-12', 'Carico fisso', '3-1-2-1', '0-0', 90, '', '', '[]'),
    (3, 2, 'Hammer-curl con corda al cavo basso', null, 2, '7-11', 'Carico fisso', '2-0-1-1', '0-0', 120, '', '', '[]'),
    (3, 3, 'Seal-row con bilanciere sagomato', null, 2, '7-10', 'Carico fisso', '3-1-1-1', '1-1', 120, '', '', '[]'),
    (3, 4, 'Spinte su panca 80° ai cavi doppi regolabili con maniglie', null, 2, '7-11', 'Carico fisso', '3-1-2-1', '0-0', 120, '', '', '[]'),
    (3, 5, 'Trazioni alla sbarra presa neutra', null, 3, 'MAX', 'Corpo libero', '3-1-1-1', '1-1', 120, '', 'Ultima serie di lato', '[]'),
    (3, 6, 'Ab-roller', null, 2, 'MAX', 'Target set · corpo libero', '', '', 120, '', 'Prima serie di lato',
      '[{"note": "In piedi con elastico"}, {"note": "In ginocchio"}]'),
    -- Lower 2
    (4, 1, 'Push-down su panca al cavo', 'A1', 3, '10-15', 'Carico fisso + drop meccanico', '2-1-1-1', '2-2-2', 0, 'Drop meccanico: passa subito al french-press al cavo.', '', '[]'),
    (4, 2, 'French-press al cavo', 'A2', 3, 'MAX', 'Carico fisso + drop meccanico', '2-1-1-1', '0-0-0', 120, 'Drop meccanico: subito dopo il push-down, stesso carico.', '', '[]'),
    (4, 3, 'Plank', null, 2, '45-75 s', 'Carico fisso', '', '', null, 'RPE 8-9.', '', '[]'),
    (4, 4, 'Calf-raise alla leg-press orizzontale', null, 3, '12', 'Target set @ 12RM', '3-3-1-1', '', 40, '', '', '[]'),
    (4, 5, 'Leg-curl sdraiata', null, 3, '7-10', 'Carico fisso + back-off', '3-1-1-1', '1', 120, '2 top set a 7-10 e poi 1 back-off a 12-15.', 'Ultima serie di lato',
      '[{"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "12-15", "rir": "0", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (4, 6, 'Stacchi a gambe semi-tese con bilanciere', null, 2, '5-7', 'Back-off', '3-1-1-1', '1', 240, '', 'Ultima serie di lato',
      '[{"row": 0, "reps": "5-7", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "8-11", "rir": "1", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (4, 7, 'Affondi in camminata', null, 2, '7-10 per gamba', 'Carico fisso', '', '1-1', 120, '', '', '[]')
  ) x(s, p, name, g, sets, reps, load, tempo, rir, rest, notes, film, det)),
  ex as (
    select x.s, x.p, jsonb_build_object(
      'id', md5('seed:nave:sx:' || x.s || ':' || x.p)::uuid, 'exercise_id', md5('seed:exercise:' || x.name)::uuid, 'name', x.name,
      'group_label', x.g, 'sets', x.sets, 'reps', x.reps, 'load', x.load, 'tempo', x.tempo, 'rir', x.rir, 'rest_seconds', x.rest,
      'notes', x.notes, 'film', x.film, 'video_url', (select video_url from public.exercises where id = md5('seed:exercise:' || x.name)::uuid),
      'bodyweight', coalesce((select bodyweight from public.exercises where id = md5('seed:exercise:' || x.name)::uuid), false),
      'resistance', false, 'set_details', x.det::jsonb, 'warmup_sets', 0) as j
    from x
  )
  select jsonb_build_object('name', p.name, 'notes', p.notes, 'training_weekdays', to_jsonb(p.training_weekdays),
    'starts_on', p.starts_on, 'rotation', to_jsonb(p.rotation),
    'sessions', jsonb_agg(jsonb_build_object('id', md5('seed:nave:session:' || s.pos)::uuid, 'name', s.name, 'notes', '',
      'exercises', (select jsonb_agg(ex.j order by ex.p) from ex where ex.s = s.pos)) order by s.pos))
  into snap
  from (values (1, 'Upper 1'), (2, 'Lower 1'), (3, 'Upper 2'), (4, 'Lower 2')) s(pos, name);
  insert into public.program_versions (program_id, athlete_id, saved_by, saved_at, snapshot, note)
  values (prog, p.athlete_id, p.professional_id, timestamptz '2026-12-07 08:00:00+01', snap,
    'Ricostruita dal caricamento del 7/12');
end;
$navestorico$;

-- Guè Fattore «Guė» (ruggeatleta@test.it, 13/12) entra come loro, ma senza anamnesi: l'avvio lo chiude il blocco
-- $guescheda$ in fondo, insieme alla sua scheda.
-- Daniele Franco «Pino» (pino@test.it) e Andrea Totaro «Toty» (toty@test.it), atleti di Ruggero nello studio
-- Vis ae Vis con tutti i moduli. Partono vuoti come Nave e Vals: nessuno storico finto, scheda e piano li scrive
-- il coach dall'app (avvio aperto). Avvio Nome Avvio Cognome (avvio@test.it) è il nuovo utente "da zero": avvio
-- aperto, nessuna voce del Report e nessun soprannome, tutto da compilare nel primo avvio.
do $pino$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  marco uuid := (select id from auth.users where email = 'marco.riva@test.it');
  r record;
  a uuid;
  s uuid;
begin
  if coach is null then return; end if;
  select studio_id into s from public.studio_members where profile_id = coach and role = 'owner' limit 1;
  for r in select * from (values
    ('pino@test.it',  'Daniele Franco',           true),
    ('toty@test.it',  'Andrea Totaro',            true),
    ('avvio@test.it', 'Avvio Nome Avvio Cognome', false),
    ('ruggeatleta@test.it', 'Guè Fattore',        true)
  ) v(email, full_name, report) loop
    a := md5('seed:user:' || r.email)::uuid;
    if not exists (select 1 from auth.users where email = r.email) then
      insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
        email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
      values ('00000000-0000-0000-0000-000000000000', a, 'authenticated', 'authenticated', r.email,
        crypt(gen_random_uuid()::text, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb,
        jsonb_build_object('full_name', r.full_name), now(), now(), '', '', '', '', '', '', '', '');
      insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
      values (a::text, a, jsonb_build_object('sub', a::text, 'email', r.email, 'email_verified', true), 'email', now(), now(), now());
      insert into public.profiles (id, full_name) values (a, r.full_name) on conflict (id) do nothing;
      update public.profiles set full_name = r.full_name, role = 'athlete' where id = a;
    end if;
    select id into a from auth.users where email = r.email;
    if s is not null then
      insert into public.studio_members (studio_id, profile_id, role) values (s, a, 'member') on conflict do nothing;
    end if;
    insert into public.care_links (athlete_id, professional_id, studio_id, modules)
    values (a, coach, s, array['training', 'nutrition', 'checkin'])
    on conflict (athlete_id, professional_id) do nothing;
    -- Report come gli altri atleti di Ruggero con tutti i moduli (stessa configurazione di Marco Riva).
    if r.report then
      insert into public.checkin_settings (athlete_id, config, updated_by)
      select a, config, coach from public.checkin_settings where athlete_id = marco
      on conflict (athlete_id) do nothing;
    end if;
  end loop;
end;
$pino$;

-- Nomi e soprannomi del 7/12, impostati una volta sola per account (segno "credenziali" nei metadati dell'account):
-- se poi qualcuno li cambia dall'app, rieseguire il seed non li riporta indietro.
-- Le password non stanno qui, nemmeno cifrate (22/12): la repository è pubblica. Un account nuovo nasce con una
-- password casuale che nessuno conosce; quella per entrare si crea da Gestione > Persone > Aiuta con la password.
do $credenziali$
declare
  r record;
begin
  for r in select * from (values
    ('nave@test.it',         'Andrea Navetta',        'Nave'),
    ('rugge@test.it',        'Dott. Ruggero Fattore', null),
    ('vals@test.it',         'Valentina Navetta',     'Vals'),
    ('pino@test.it',         'Daniele Franco',        'Pino'),
    ('toty@test.it',         'Andrea Totaro',         'Toty'),
    ('avvio@test.it',        'Avvio Nome Avvio Cognome', null),
    ('ruggeatleta@test.it',  'Guè Fattore',           'Guė'),
    ('giulia.bassi@test.it', 'Giulia Bassi',          null),
    ('marco.riva@test.it',   'Marco Riva',            null),
    ('sara.lodi@test.it',    'Sara Lodi',             null),
    ('luca.ferri@test.it',   'Luca Ferri',            null)
  ) v(email, full_name, nickname) loop
    update public.profiles p set full_name = r.full_name
    from auth.users u where u.id = p.id and u.email = r.email
      and coalesce(u.raw_app_meta_data->>'credenziali', '') <> '0712';
    update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()),
      raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('full_name', r.full_name),
      raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"credenziali":"0712"}'::jsonb, updated_at = now()
    where email = r.email and coalesce(raw_app_meta_data->>'credenziali', '') <> '0712';
    -- Il soprannome solo se manca (e solo quando la migrazione del soprannome è già applicata).
    if r.nickname is not null and exists (select 1 from information_schema.columns
        where table_schema = 'public' and table_name = 'profiles' and column_name = 'nickname') then
      execute 'update public.profiles p set nickname = $1 from auth.users u where u.id = p.id and u.email = $2 and p.nickname is null'
        using r.nickname, r.email;
    end if;
  end loop;
end;
$credenziali$;

-- Leg-curl del Lower 2 di Nave Test (Nave 7/12): 3 serie totali, due top set e un back-off. Il blocco sopra gira una
-- volta sola ed era già passato con 4 serie: qui lo correggo, solo se la riga è ancora quella caricata allora.
update public.session_exercises
set sets = 3, notes = '2 top set a 7-10 e poi 1 back-off a 12-15.',
  set_details = '[{"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "12-15", "rir": "0", "tempo": "2-0-1-0", "note": "Back-off"}]'::jsonb
where id = md5('seed:nave:sx:4:5')::uuid and sets = 4 and notes = '3 serie a 7-10 e poi 1 di back-off a 12-15.';

-- Link degli integratori di Nave e Vals (Nave 10/12). I loro piani sono stati importati prima che l'app leggesse i link
-- cliccabili del PDF di Fiber: aggiungo l'indirizzo del prodotto (pagina pubblica del negozio) agli integratori che
-- non ce l'hanno. Il codice sconto l'app lo legge già dalle note del piano. Rigirarlo non cambia niente.
update public.nutrition_plans np
set content = jsonb_set(np.content, '{supplements}', (
    select jsonb_agg(case
      when coalesce(s->>'url', '') = '' and coalesce(s->>'brand', '') ilike '%nutraff%' and m.url is not null
        then s || jsonb_build_object('url', m.url)
      else s end order by i)
    from jsonb_array_elements(np.content->'supplements') with ordinality e(s, i)
    left join (values
      ('creatina x3', 'https://www.nutraff.com/products/creatina-x3'),
      ('magnesio bisglicinato', 'https://www.nutraff.com/products/magnesio-bisglicinato'),
      ('vitamina d3 + k2 mk7', 'https://www.nutraff.com/products/vitamina-d3-k2-mk7')
    ) m(product, url) on lower(trim(s->>'product')) = m.product)),
  updated_at = now()
from auth.users u
where u.id = np.athlete_id and u.email in ('nave@test.it', 'vals@test.it')
  and jsonb_typeof(np.content->'supplements') = 'array' and jsonb_array_length(np.content->'supplements') > 0
  and exists (select 1 from jsonb_array_elements(np.content->'supplements') s
    where coalesce(s->>'url', '') = '' and coalesce(s->>'brand', '') ilike '%nutraff%'
      and lower(trim(s->>'product')) in ('creatina x3', 'magnesio bisglicinato', 'vitamina d3 + k2 mk7'));

-- Andrea Totaro «Toty» (toty@test.it): la sua scheda vera dalle schermate di Nave (10/12), cinque giorni con la Push
-- che si ripete: lunedì Push, martedì Pull 1, giovedì Push, venerdì Pull 2, sabato Lower. La Push è una seduta sola
-- che compare due volte nella rotazione (programs.rotation). Gli esercizi stanno nel catalogo unico di Ruggero:
-- quelli che c'erano già (stesso video) vengono riusati, serie, ripetizioni e metodiche restano di Toty.
-- La scheda di prova "PULL" dell'8/12 viene archiviata, non cancellata: la seduta registrata resta nello storico.
-- Gira una volta sola: se la scheda c'è già non fa niente.
do $toty$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  a uuid := (select id from auth.users where email = 'toty@test.it');
  prog uuid := md5('seed:toty:push-pull-lower')::uuid;
  sess uuid[];
begin
  if coach is null or a is null then return; end if;
  if exists (select 1 from public.programs where id = prog) then return; end if;

  -- Doppione nel catalogo: "Affondi camminati" (vuoto, mai usato) è lo stesso di "Affondi in camminata".
  delete from public.exercises e where e.owner_id = coach and e.name = 'Affondi camminati'
    and not exists (select 1 from public.session_exercises se where se.exercise_id = e.id)
    and exists (select 1 from public.exercises x where x.owner_id = coach and x.name = 'Affondi in camminata');

  -- Esercizi nuovi nel catalogo di Ruggero (gli altri ci sono già con lo stesso video).
  insert into public.exercises (id, owner_id, name, instructions, video_url, bodyweight, muscle_group, equipment)
  select md5('seed:exercise:' || e.name)::uuid, coach, e.name, '', e.video, false, e.mg, e.eq
  from (values
    ('Alzate a Y su panca 45° con manubri', 'https://youtube.com/shorts/Pd6AFKnSRec', 'Deltoide laterale', 'Manubri'),
    ('Spinte su panca 15° con manubri', 'https://youtu.be/qY4hlQn5Dak', 'Pettorali', 'Manubri'),
    ('Chest-press machine presa prona', null, 'Pettorali', 'Macchina'),
    ('Chest-supported rear-delt-flyes ai cavi doppi', 'https://youtu.be/3Jp1AywxidQ', 'Deltoide posteriore', 'Cavi'),
    ('Pull-down al cavo con vulken', 'https://youtube.com/shorts/UjhYYWM0rdw', 'Dorsali', 'Cavi'),
    ('Lat-machine con sbarra in presa prona larga', 'https://youtu.be/ECx1b61veQg', 'Dorsali', 'Macchina'),
    ('Chest-supported-row al multipower', 'https://youtube.com/shorts/xtuXTbFqXbE', 'Upper-back', 'Multipower'),
    ('Stacchi a gambe semi-tese con manubri', 'https://youtu.be/uVmf3OEhJ-A', 'Ischiocrurali', 'Manubri'),
    ('Seated row plate loaded Prime Strength', null, 'Upper-back', 'Macchina'),
    ('Nautilus Nitro EVO biceps curl', null, 'Bicipiti', 'Macchina'),
    ('Calf-raise al multipower', 'https://youtube.com/shorts/wlqTemUXPXY', 'Polpacci', 'Multipower'),
    ('Leg-curl machine seduta', 'https://youtu.be/xF41JL4o41g', 'Ischiocrurali', 'Macchina'),
    ('Abductor machine a busto verticale', null, 'Abduttori coscia', 'Macchina'),
    ('Leg-press inclinata', 'https://youtu.be/8h6VR2Z10x8', 'Quadricipiti', 'Macchina')
  ) e(name, video, mg, eq)
  on conflict (id) do nothing;
  -- Il french-press al cavo non aveva il video: quello di Toty va nel catalogo.
  update public.exercises set video_url = 'https://youtu.be/poqK6MpECn8'
  where owner_id = coach and name = 'French-press al cavo' and video_url is null;

  update public.programs set status = 'archived', updated_at = now() where athlete_id = a and status = 'active';

  sess := array[md5('seed:toty:session:1')::uuid, md5('seed:toty:session:2')::uuid, md5('seed:toty:session:3')::uuid, md5('seed:toty:session:4')::uuid];
  insert into public.programs (id, athlete_id, professional_id, name, notes, training_weekdays, status, starts_on, rotation)
  values (prog, a, coach, 'Push / Pull / Lower', 'Lunedì Push, martedì Pull 1, giovedì Push, venerdì Pull 2, sabato Lower.',
    array[1, 2, 4, 5, 6], 'active', date '2026-12-10', array[sess[1], sess[2], sess[1], sess[3], sess[4]]);
  insert into public.program_sessions (id, program_id, position, name)
  values (sess[1], prog, 0, 'Push'), (sess[2], prog, 1, 'Pull 1'), (sess[3], prog, 2, 'Pull 2'), (sess[4], prog, 3, 'Lower');

  -- Esercizio del catalogo: per nome (quelli già presenti hanno id casuali o del seed di Nave Test).
  insert into public.session_exercises (id, session_id, position, exercise_id, name, sets, reps, load, tempo, rir,
    rest_seconds, notes, film, video_url, bodyweight, warmup_sets)
  select md5('seed:toty:sx:' || x.s || ':' || x.p)::uuid, sess[x.s], x.p,
    (select id from public.exercises where owner_id = coach and name = x.cat order by created_at limit 1),
    x.name, x.sets, x.reps, x.load, x.tempo, '', x.rest, '', x.film, x.video, x.bw, x.warm
  from (values
    -- Push (lunedì e giovedì)
    (1, 0, 'Crunch al cavo con vulken', 'Crunch al cavo', 1, '7-10', 'Carico fisso', '3-1-2-1', null, '', 'https://youtube.com/shorts/1o2g5SZd6Gs', false, 2),
    (1, 1, 'Alzate a Y su panca 45° con manubri', 'Alzate a Y su panca 45° con manubri', 3, '7-10', 'Carico fisso', '3-1-3-2', 90, '', 'https://youtube.com/shorts/Pd6AFKnSRec', false, 1),
    (1, 2, 'Alzate laterali su panca ai cavi doppi stretti', 'Alzate laterali su panca ai cavi doppi', 3, '7-11', 'Carico fisso', '3-1-1-1', 120, '', 'https://youtube.com/shorts/l7adlq7fIps', false, 1),
    (1, 3, 'Spinte su panca 15° con manubri', 'Spinte su panca 15° con manubri', 2, '5-8', 'Carico fisso', '3-2-1-1', 180, 'Ultima serie di lato', 'https://youtu.be/qY4hlQn5Dak', false, 2),
    (1, 4, 'Chest-press machine presa prona', 'Chest-press machine presa prona', 2, '7-10', 'Carico fisso', '3-1-1-1', 120, '', null, false, 1),
    (1, 5, 'Push-down su panca al cavo con vulken', 'Push-down su panca al cavo', 3, '10-15', 'Carico fisso', '2-1-1-1', 90, '', 'https://youtube.com/shorts/G3O2wUrihQU', false, 1),
    (1, 6, 'French-press al cavo', 'French-press al cavo', 3, '10', 'Target set @ 10RM', '3-1-1-1', 60, '', 'https://youtu.be/poqK6MpECn8', false, 0),
    -- Pull 1 (martedì)
    (2, 0, 'Chest-supported rear-delt-flyes ai cavi doppi', 'Chest-supported rear-delt-flyes ai cavi doppi', 2, '7-10', 'Carico fisso', '3-1-3-1', 120, '', 'https://youtu.be/3Jp1AywxidQ', false, 1),
    (2, 1, 'Pull-down al cavo con vulken', 'Pull-down al cavo con vulken', 2, '7-10', 'Carico fisso', '3-1-3-1', 150, '', 'https://youtube.com/shorts/UjhYYWM0rdw', false, 1),
    (2, 2, 'Lat-machine con sbarra in presa prona larga', 'Lat-machine con sbarra in presa prona larga', 3, '7-10', 'Carico fisso', '2-1-1-1', 120, '', 'https://youtu.be/ECx1b61veQg', false, 1),
    (2, 3, 'Chest-supported-row al multipower', 'Chest-supported-row al multipower', 3, '7-10', 'Carico fisso', '2-1-1-1', 180, 'Ultima serie postero-laterale', 'https://youtube.com/shorts/xtuXTbFqXbE', false, 1),
    (2, 4, 'Scott-curl unilaterale con manubrio', 'Scott-curl unilaterale con manubrio', 2, '7-10', 'Carico fisso', '3-1-1-0', 120, '', 'https://youtube.com/shorts/9MYDPPbsAAI', false, 1),
    (2, 5, 'Plank', 'Plank', 2, '30-60 s', 'Carico fisso', '', 120, '', 'https://youtu.be/KyClvRbkf3M', true, 1),
    (2, 6, 'Stacchi a gambe semi-tese con manubri', 'Stacchi a gambe semi-tese con manubri', 2, '5-9', 'Carico fisso', '3-1-1-1', 180, 'Ultima serie di lato', 'https://youtu.be/uVmf3OEhJ-A', false, 2),
    -- Pull 2 (venerdì)
    (3, 0, 'Chest-supported rear-delt-flyes ai cavi doppi', 'Chest-supported rear-delt-flyes ai cavi doppi', 3, '7-10', 'Carico fisso', '3-1-3-1', 90, '', 'https://youtu.be/8oR39x-45Xw', false, 1),
    (3, 1, 'Pull-down al cavo con vulken', 'Pull-down al cavo con vulken', 2, '7-10', 'Carico fisso', '3-1-3-1', 150, '', 'https://youtube.com/shorts/UjhYYWM0rdw', false, 1),
    (3, 2, 'Lat-machine con sbarra in presa prona larga', 'Lat-machine con sbarra in presa prona larga', 3, '7-10', 'Carico fisso', '2-1-1-1', 120, '', 'https://youtu.be/ECx1b61veQg', false, 1),
    (3, 3, 'Seated row plate loaded Prime Strength', 'Seated row plate loaded Prime Strength', 3, '7-10', 'Carico fisso', '3-1-1-1', 180, '', null, false, 1),
    (3, 4, 'Nautilus Nitro EVO biceps curl', 'Nautilus Nitro EVO biceps curl', 3, '8-12', 'Carico fisso', '3-1-1-1', 120, '', null, false, 1),
    (3, 5, 'Flesso-estensione spinale alla panca romana', 'Flesso-estensione spinale alla panca romana', 2, '7-10', 'Carico fisso', '3-1-2-1', 120, '', 'https://youtube.com/shorts/zNhG70AyEAw', false, 0),
    -- Lower (sabato)
    (4, 0, 'Plank', 'Plank', 2, '30-60 s', 'Carico fisso', '', 120, 'Ultima serie di lato', 'https://youtu.be/KyClvRbkf3M', true, 1),
    (4, 1, 'Calf-raise al multipower', 'Calf-raise al multipower', 3, '10', 'Target set @ 10RM', '3-3-1-2', 60, '', 'https://youtube.com/shorts/wlqTemUXPXY', false, 2),
    (4, 2, 'Leg-curl machine seduta', 'Leg-curl machine seduta', 3, '7-11', 'Carico fisso', '3-1-1-1', 120, '', 'https://youtu.be/xF41JL4o41g', false, 2),
    (4, 3, 'Abductor machine a busto verticale', 'Abductor machine a busto verticale', 3, '10-15', 'Carico fisso', '3-1-1-1', 90, '', null, false, 1),
    (4, 4, 'Leg-press inclinata', 'Leg-press inclinata', 2, '7-10', 'Carico fisso', '3-1-1-1', 240, 'Ultima serie di lato', 'https://youtu.be/8h6VR2Z10x8', false, 3),
    (4, 5, 'Affondi in camminata', 'Affondi in camminata', 1, 'MAX', 'Corpo libero', '', null, '', null, true, 0)
  ) x(s, p, name, cat, sets, reps, load, tempo, rest, film, video, bw, warm);
end;
$toty$;

-- Tabella delle porzioni di frutta uguale per tutti gli atleti di Ruggero (Nave 11/12): il PDF di Nave di ottobre
-- aveva ancora la tabella vecchia (albicocche 340, arancia 250, mandarini 150, melagrana 150, melone 250, pera 150,
-- uva 150). Si copia quella dei piani più recenti dello studio (Toty, identica a quella di Vals).
-- Gira solo se le due tabelle sono diverse.
update public.nutrition_plans np
set content = jsonb_set(np.content, '{portionTables}', (
    select jsonb_agg(case when t->>'key' = 'frutta' then t || jsonb_build_object('entries', src.entries) else t end order by i)
    from jsonb_array_elements(np.content->'portionTables') with ordinality e(t, i))),
  updated_at = now()
from auth.users u,
  lateral (select t->'entries' as entries
    from public.nutrition_plans tp join auth.users tu on tu.id = tp.athlete_id,
      jsonb_array_elements(tp.content->'portionTables') t
    where tu.email = 'toty@test.it' and tp.status = 'active' and t->>'key' = 'frutta' limit 1) src
where u.id = np.athlete_id and u.email = 'nave@test.it' and np.status = 'active'
  and src.entries is not null
  and exists (select 1 from jsonb_array_elements(np.content->'portionTables') t
    where t->>'key' = 'frutta' and t->'entries' is distinct from src.entries);

-- Colazione dei giorni di allenamento di nave@ (Nave 12/12): al posto dei frutti di bosco una mela, meglio cotta
-- (bollita nel pentolino). 150 g = una mela, come nella tabella della frutta dello studio.
-- Gira solo finché nel gruppo ci sono ancora i frutti di bosco.
update public.nutrition_plans np
set content = jsonb_set(np.content, '{dayTypes}', (
    select jsonb_agg(
      case when d->>'key' = 'A' then jsonb_set(d, '{meals}', (
        select jsonb_agg(
          case when m->>'key' = 'A.colazione' then jsonb_set(m, '{groups}', (
            select jsonb_agg(
              case when exists (select 1 from jsonb_array_elements(g->'options') o, jsonb_array_elements(o->'components') c
                                where c->>'name' = 'Frutti di bosco')
                then jsonb_set(g, '{options}', (
                  select jsonb_agg(
                    case when exists (select 1 from jsonb_array_elements(o->'components') c where c->>'name' = 'Frutti di bosco')
                      then o || jsonb_build_object(
                        'components', jsonb_build_array(jsonb_build_object('name', 'Mela', 'qty', 150, 'unit', 'g', 'raw', 'Mela 150g')),
                        'notes', jsonb_build_array('Meglio cotta: a pezzi nel pentolino con un dito d''acqua e cannella, 8-10 minuti.'))
                      else o end order by oi)
                  from jsonb_array_elements(g->'options') with ordinality x(o, oi)))
                else g end order by gi)
            from jsonb_array_elements(m->'groups') with ordinality y(g, gi)))
          else m end order by mi)
        from jsonb_array_elements(d->'meals') with ordinality z(m, mi)))
      else d end order by di)
    from jsonb_array_elements(np.content->'dayTypes') with ordinality w(d, di))),
  updated_at = now()
from auth.users u
where u.id = np.athlete_id and u.email = 'nave@test.it' and np.status = 'active'
  and exists (select 1 from jsonb_array_elements(np.content->'dayTypes') d, jsonb_array_elements(d->'meals') m,
                jsonb_array_elements(m->'groups') g, jsonb_array_elements(g->'options') o, jsonb_array_elements(o->'components') c
              where d->>'key' = 'A' and m->>'key' = 'A.colazione' and c->>'name' = 'Frutti di bosco');

-- Daniele Franco «Pino» (pino@test.it): la sua scheda vera dalle schermate di Nave (13/12), quattro sedute in fila:
-- lunedì Upper, martedì Lower, giovedì Push, venerdì Pull. Serie, ripetizioni, RIR, tempo, recupero, riscaldamento,
-- metodica e note dei video come nell'app di Nave; RIR vuoto dove l'app non lo scrive. Stacchi: 2 serie allenanti
-- (top + back-off) a RIR 1, Plank 2 serie a RPE 9 (Nave 13/12). Gli esercizi stanno nel catalogo
-- unico di Ruggero: quelli che c'erano già (stesso video) vengono riusati, gli 8 nuovi entrano con video controllati.
-- Gira una volta sola: se la scheda c'è già non fa niente.
do $pinoscheda$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  a uuid := (select id from auth.users where email = 'pino@test.it');
  prog uuid := md5('seed:pino:upper-lower-push-pull')::uuid;
  sess uuid[];
begin
  if coach is null or a is null then return; end if;
  if exists (select 1 from public.programs where id = prog) then return; end if;

  insert into public.exercises (id, owner_id, name, instructions, video_url, bodyweight, muscle_group, equipment)
  select md5('seed:exercise:' || e.name)::uuid, coach, e.name, '', e.video, false, e.mg, e.eq
  from (values
    ('Alzate a Y su panca ai cavi doppi', 'https://youtu.be/vpsz554MXK4', 'Deltoide laterale', 'Cavi'),
    ('Pull-down con triangolo', 'https://youtube.com/shorts/Y14rt6s8wLo', 'Dorsali', 'Cavi'),
    ('T-bar chest-supported-row machine', 'https://youtu.be/--XNhSL2QZM', 'Upper-back', 'Macchina'),
    ('Hammer curl con manubri', null, 'Bicipiti', 'Manubri'),
    ('Spinte su panca 15° al multipower', 'https://youtu.be/qGRESEg715k', 'Pettorali', 'Multipower'),
    ('Croci su panca 60° ai cavi doppi bassi regolabili con cavigliere', 'https://youtu.be/I_nKPwmP-uw', 'Pettorali', 'Cavi'),
    ('Cross-over push-down ai cavi doppi', 'https://youtu.be/V1CFKUiEB6I', 'Tricipiti', 'Cavi'),
    ('Leg-press unilaterale', 'https://youtube.com/shorts/OPlF1Ps5Ig8', 'Quadricipiti', 'Macchina')
  ) e(name, video, mg, eq)
  where not exists (select 1 from public.exercises x where x.owner_id = coach and x.name = e.name)
  on conflict (id) do nothing;
  -- La leg-curl sdraiata non aveva il video: quello di Pino va nel catalogo.
  update public.exercises set video_url = 'https://youtu.be/MuBiZewTbXk'
  where owner_id = coach and name = 'Leg-curl sdraiata' and video_url is null;

  update public.programs set status = 'archived', updated_at = now() where athlete_id = a and status = 'active';

  sess := array[md5('seed:pino:session:1')::uuid, md5('seed:pino:session:2')::uuid, md5('seed:pino:session:3')::uuid, md5('seed:pino:session:4')::uuid];
  insert into public.programs (id, athlete_id, professional_id, name, notes, training_weekdays, status, starts_on, rotation)
  values (prog, a, coach, 'Upper / Lower / Push / Pull', 'Lunedì Upper, martedì Lower, giovedì Push, venerdì Pull.',
    array[1, 2, 4, 5], 'active', date '2026-12-14', sess);
  insert into public.program_sessions (id, program_id, position, name)
  values (sess[1], prog, 0, 'Upper'), (sess[2], prog, 1, 'Lower'), (sess[3], prog, 2, 'Push'), (sess[4], prog, 3, 'Pull');

  insert into public.session_exercises (id, session_id, position, exercise_id, name, sets, reps, load, tempo, rir,
    rest_seconds, notes, film, video_url, bodyweight, warmup_sets, set_details)
  select md5('seed:pino:sx:' || x.s || ':' || x.p)::uuid, sess[x.s], x.p, ex.id, x.name, x.sets, x.reps, x.load, x.tempo,
    x.rir, x.rest, x.notes, x.film, ex.video_url, coalesce(ex.bodyweight, false), x.warm, x.det::jsonb
  from (values
    -- Upper (lunedì)
    (1, 0, 'Alzate a Y su panca ai cavi doppi', 3, '8-11', 'Carico fisso', '2-1-1-1', '1-0-0', 120, '', '', 1, '[]'),
    (1, 1, 'Pull-down con triangolo', 3, '7-10', 'Carico fisso', '2-1-2-1', '1-1-1', 120, '', '', 2, '[]'),
    (1, 2, 'Pull-down al cavo con vulken', 3, '7-10', 'Carico fisso', '3-1-2-1', '', 120, '', '', 1, '[]'),
    (1, 3, 'Lat-machine con sbarra in presa prona larga', 2, '7-10', 'Carico fisso', '3-1-1-1', '0-0', 180, '', '', 1, '[]'),
    (1, 4, 'T-bar chest-supported-row machine', 3, '7-10', 'Carico fisso', '2-1-1-1', '0-0-0', 180, '', 'Ultima serie di lato', 2, '[]'),
    (1, 5, 'Hammer curl con manubri', 3, '7-10', 'Carico fisso', '2-1-1-1', '0-0-0', 120, '', '', 1, '[]'),
    (1, 6, 'Crunch al cavo', 2, '7-12', 'Carico fisso', '3-1-2-1', '', 120, '', '', 1, '[]'),
    -- Lower (martedì)
    (2, 0, 'Chest-supported rear-delt-flyes ai cavi doppi', 3, '6-9', 'Carico fisso', '3-1-3-1', '1-1-1', 120, '', '', 1, '[]'),
    (2, 1, 'Alzate laterali su panca ai cavi doppi', 3, '7-10', 'Carico fisso', '2-1-1-1', '1-1-1', 120, '', '', 1, '[]'),
    (2, 2, 'Plank', 2, '30-60 s', 'Carico fisso', '', '', 120, 'RPE 9-9.', '', 0, '[]'),
    (2, 3, 'Leg-curl sdraiata', 3, '8-13', 'Carico fisso', '3-1-1-1', '1-1-1', 120, '', '', 2, '[]'),
    (2, 4, 'Calf-raise alla leg-press orizzontale', 3, '10', 'Target set @ 10RM', '3-3-1-1', '', 60, '', '', 2, '[]'),
    (2, 5, 'Hip-hinge alla panca romana', 3, '7-10', 'Carico fisso', '3-1-1-1', '1-1-1', 120, '', 'Ultima serie di lato', 1, '[]'),
    (2, 6, 'Leg-press unilaterale', 3, '7-10', 'Carico fisso', '3-2-1-0', '1-0-0', 120, '', 'Ultima serie di lato', 1, '[]'),
    -- Push (giovedì)
    (3, 0, 'Alzate a Y su panca ai cavi doppi', 3, '7-10', 'Carico fisso', '2-1-1-1', '1-0-0', 120, '', '', 1, '[]'),
    (3, 1, 'Alzate laterali su panca ai cavi doppi', 3, '7-10', 'Carico fisso', '2-1-1-1', '1-1-1', 120, '', '', 1, '[]'),
    (3, 2, 'Spinte su panca 15° al multipower', 2, '5-7', 'Back-off', '3-1-1-1', '', 210, '', 'Prima serie di lato', 2,
      '[{"row": 0, "reps": "5-7", "tempo": "3-1-1-1"}, {"row": 1, "reps": "8-10", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (3, 3, 'Croci su panca 60° ai cavi doppi bassi regolabili con cavigliere', 3, '7-10', 'Carico fisso', '3-1-1-1', '0-0-0', 120, '', '', 1, '[]'),
    (3, 4, 'Cross-over push-down ai cavi doppi', 3, '8-13', 'Carico fisso', '3-1-1-1', '', 90, '', '', 1, '[]'),
    (3, 5, 'Crunch al cavo', 2, '7-12', 'Carico fisso', '3-1-2-1', '', 120, '', '', 1, '[]'),
    -- Pull (venerdì)
    (4, 0, 'Chest-supported rear-delt-flyes ai cavi doppi', 3, '6-9', 'Carico fisso', '3-1-3-1', '1-1-1', 120, '', '', 1, '[]'),
    (4, 1, 'Pull-down con triangolo', 3, '7-10', 'Carico fisso', '2-1-2-1', '1-1-1', 120, '', '', 2, '[]'),
    (4, 2, 'Pull-down al cavo con vulken', 3, '8-13', 'Carico fisso', '3-1-2-1', '', 120, '', '', 1, '[]'),
    (4, 3, 'Lat-machine con sbarra in presa prona larga', 2, '7-10', 'Carico fisso', '2-1-1-1', '0-0', 180, '', '', 1, '[]'),
    (4, 4, 'Plank', 2, '30-60 s', 'Carico fisso', '', '', 120, 'RPE 9-9.', '', 0, '[]'),
    (4, 5, 'Stacchi a gambe semi-tese con bilanciere', 2, '5-7', 'Back-off', '3-1-1-1', '1-1', 240, '', 'Prima serie di lato', 3,
      '[{"row": 0, "reps": "5-7", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "8-10", "rir": "1", "tempo": "3-1-1-1", "note": "Back-off"}]')
  ) x(s, p, name, sets, reps, load, tempo, rir, rest, notes, film, warm, det)
  left join lateral (select e.id, e.video_url, e.bodyweight from public.exercises e
    where e.owner_id = coach and e.name = x.name order by e.created_at limit 1) ex on true;
end;
$pinoscheda$;

-- Creatina di Nave Test (Nave 13/12 sera): le 3 capsule tutte insieme in pausa pranzo, non divise nella giornata.
-- Cambio il momento nel piano attivo e tolgo la divisione e l'orario a mano che aveva scelto nell'app.
-- Rigirarlo non cambia niente (tocca solo la creatina ancora «Durante la giornata»).
with p as (
  select np.id, np.athlete_id from public.nutrition_plans np join auth.users u on u.id = np.athlete_id
  where u.email = 'nave@test.it' and np.status = 'active' and jsonb_typeof(np.content->'supplements') = 'array'
    and exists (select 1 from jsonb_array_elements(np.content->'supplements') s
      where s->>'name' = 'Creatina' and s->>'moment' = 'Durante la giornata')
), upd as (
  update public.nutrition_plans np
  set content = jsonb_set(np.content, '{supplements}', (
      select jsonb_agg(case when s->>'name' = 'Creatina' and s->>'moment' = 'Durante la giornata'
        then s || '{"moment": "In pausa pranzo, tutte e 3 insieme"}'::jsonb else s end order by i)
      from jsonb_array_elements(np.content->'supplements') with ordinality e(s, i))),
    updated_at = now()
  from p where np.id = p.id
  returning np.athlete_id
)
update public.profiles pr set day_times = coalesce(pr.day_times, '{}'::jsonb) - 'split:Creatina' - 'supp:Creatina'
from upd where pr.id = upd.athlete_id;

-- Guè Fattore «Guė» (ruggeatleta@test.it): atleta di Ruggero creato il 13/12 senza anamnesi (Nave: per ora si salta),
-- quindi l'avvio risulta già chiuso. La sua scheda vera dalle schermate di Nave, quattro sedute in fila: lunedì Pull 1,
-- martedì Push, mercoledì Lower, venerdì Pull 2. Serie, riscaldamento, ripetizioni, RIR per serie, tempo e recupero
-- come nell'app di Nave. Gli esercizi stanno nel catalogo unico di Ruggero: quelli che c'erano già vengono riusati,
-- i 12 nuovi entrano senza video (le schermate non li hanno). La dieta si importa dal PDF di Fiber nell'app.
-- Gira una volta sola: se la scheda c'è già non fa niente.
do $guescheda$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  a uuid := (select id from auth.users where email = 'ruggeatleta@test.it');
  prog uuid := md5('seed:gue:pull-push-lower-pull')::uuid;
  sess uuid[];
begin
  if coach is null or a is null then return; end if;
  if exists (select 1 from public.programs where id = prog) then return; end if;

  -- Niente anamnesi per ora: l'avvio è chiuso, Guè vede subito la Home piena.
  update public.care_links set setup_done_at = now() where athlete_id = a and professional_id = coach and setup_done_at is null;

  insert into public.exercises (id, owner_id, name, instructions, video_url, bodyweight, muscle_group, equipment)
  select md5('seed:exercise:' || e.name)::uuid, coach, e.name, '', null, false, e.mg, e.eq
  from (values
    ('Lat pulldown plate loaded Prime Strength', 'Dorsali', 'Macchina'),
    ('Pull-over Technogym', 'Dorsali', 'Macchina'),
    ('Lat-machine con multigrip', 'Dorsali', 'Macchina'),
    ('Alzate laterali ai cavi doppi', 'Deltoide laterale', 'Cavi'),
    ('Chest-press machine', 'Pettorali', 'Macchina'),
    ('Alzate a Y ai cavi doppi', 'Deltoide laterale', 'Cavi'),
    ('Spinte su panca con manubri', 'Pettorali', 'Manubri'),
    ('Rear-delt-flyes ai cavi doppi', 'Deltoide posteriore', 'Cavi'),
    ('Push-down al cavo alto', 'Tricipiti', 'Cavi'),
    ('Nautilus Nitro EVO triceps extension', 'Tricipiti', 'Macchina'),
    ('Hyperextension hinge Granite x TbJP', 'Glutei', 'Macchina'),
    ('Leg-extension', 'Quadricipiti', 'Macchina')
  ) e(name, mg, eq)
  where not exists (select 1 from public.exercises x where x.owner_id = coach and x.name = e.name)
  on conflict (id) do nothing;

  update public.programs set status = 'archived', updated_at = now() where athlete_id = a and status = 'active';

  sess := array[md5('seed:gue:session:1')::uuid, md5('seed:gue:session:2')::uuid, md5('seed:gue:session:3')::uuid, md5('seed:gue:session:4')::uuid];
  insert into public.programs (id, athlete_id, professional_id, name, notes, training_weekdays, status, starts_on, rotation)
  values (prog, a, coach, 'Pull / Push / Lower / Pull', 'Lunedì Pull 1, martedì Push, mercoledì Lower, venerdì Pull 2.',
    array[1, 2, 3, 5], 'active', date '2026-12-14', sess);
  insert into public.program_sessions (id, program_id, position, name)
  values (sess[1], prog, 0, 'Pull 1'), (sess[2], prog, 1, 'Push'), (sess[3], prog, 2, 'Lower'), (sess[4], prog, 3, 'Pull 2');

  insert into public.session_exercises (id, session_id, position, exercise_id, name, sets, reps, load, tempo, rir,
    rest_seconds, notes, film, video_url, bodyweight, warmup_sets, set_details)
  select md5('seed:gue:sx:' || x.s || ':' || x.p)::uuid, sess[x.s], x.p, ex.id, x.name, x.sets, x.reps, x.load, x.tempo,
    x.rir, x.rest, x.notes, '', ex.video_url, coalesce(ex.bodyweight, false), x.warm, x.det::jsonb
  from (values
    -- Pull 1 (lunedì)
    (1, 0, 'Lat pulldown plate loaded Prime Strength', 'Lat pulldown plate loaded Prime Strength', 3, '7-10', 'Carico fisso', '3-1-1-1', '1-1-0', 120, 'Recupero 120 s (+60 s).', 2, '[]'),
    (1, 1, 'T-bar chest-supported-row machine', 'T-bar chest-supported-row machine', 3, '6-9', 'Carico fisso', '2-1-1-1', '1-0-0', 180, '', 2, '[]'),
    (1, 2, 'Pull-over Technogym', 'Pull-over Technogym', 3, '7-10', 'Carico fisso', '3-1-2-1', '1-0-0', 120, '', 0, '[]'),
    (1, 3, 'Lat-machine con multigrip', 'Lat-machine con multigrip', 2, '7-10', 'Carico fisso', '3-1-1-1', '0-0', 180, '', 0, '[]'),
    (1, 4, 'Ab-roller in piedi', 'Ab-roller', 1, 'MAX', 'Corpo libero', '', '0', null, 'A cedimento.', 0, '[]'),
    -- Push (martedì)
    (2, 0, 'Alzate laterali ai cavi doppi', 'Alzate laterali ai cavi doppi', 3, '7-10', 'Carico fisso', '2-1-1-1', '1-1-0', 90, '', 1, '[]'),
    (2, 1, 'Chest-press machine', 'Chest-press machine', 2, '5-7', 'Back-off', '3-1-1-1', '1-0', 180, '1 serie a 5-7 e poi 1 back-off a 8-10.', 2,
      '[{"row": 0, "reps": "5-7", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "8-10", "rir": "0", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (2, 2, 'Alzate a Y ai cavi doppi', 'Alzate a Y ai cavi doppi', 3, '7-10', 'Carico fisso', '2-1-1-1', '1-1-0', 90, '', 0, '[]'),
    (2, 3, 'Spinte su panca con manubri', 'Spinte su panca con manubri', 2, '6-9', 'Carico fisso', '3-1-1-1', '1-1', 180, '', 1, '[]'),
    (2, 4, 'Rear-delt-flyes ai cavi doppi', 'Rear-delt-flyes ai cavi doppi', 3, '7-10', 'Carico fisso', '2-1-2-1', '1-0-0', 90, '', 0, '[]'),
    (2, 5, 'Push-down al cavo alto', 'Push-down al cavo alto', 3, '10-15', 'Carico fisso', '2-0-1-1', '0-0-0', 90, '', 1, '[]'),
    (2, 6, 'Nautilus Nitro EVO triceps extension', 'Nautilus Nitro EVO triceps extension', 3, '8-12', 'Carico fisso', '3-1-1-0', '0-0-0', 90, '', 1, '[]'),
    (2, 7, 'Nautilus Nitro EVO biceps curl', 'Nautilus Nitro EVO biceps curl', 3, '8-13', 'Carico fisso', '3-1-1-1', '0-0-0', 90, '', 1, '[]'),
    -- Lower (mercoledì)
    (3, 0, 'Plank', 'Plank', 1, '30-60 s', 'Carico fisso', '', '', null, 'RPE 9.', 2, '[]'),
    (3, 1, 'Leg-curl machine seduta', 'Leg-curl machine seduta', 3, '7-10', 'Carico fisso + back-off', '3-1-1-1', '1-0-0', 180, '2 serie a 7-10 e poi 1 back-off a 11-15.', 3,
      '[{"row": 0, "reps": "7-10", "rir": "1", "tempo": "3-1-1-1"}, {"row": 0, "reps": "7-10", "rir": "0", "tempo": "3-1-1-1"}, {"row": 1, "reps": "11-15", "rir": "0", "tempo": "3-1-1-1", "note": "Back-off"}]'),
    (3, 2, 'Hyperextension hinge Granite x TbJP', 'Hyperextension hinge Granite x TbJP', 3, '7-10', 'Carico fisso', '3-1-1-1', '1-1-0', 180, '', 2, '[]'),
    (3, 3, 'Leg-press unilaterale', 'Leg-press unilaterale', 2, '7-10', 'Carico fisso', '3-1-2-1', '1-1', 180, '', 2, '[]'),
    (3, 4, 'Leg-extension', 'Leg-extension', 3, '10-15', 'Carico fisso', '3-1-1-1', '1-0-0', 90, '', 1, '[]'),
    -- Pull 2 (venerdì)
    (4, 0, 'Lat pulldown plate loaded Prime Strength', 'Lat pulldown plate loaded Prime Strength', 3, '7-10', 'Carico fisso', '3-1-1-1', '1-1-0', 120, 'Recupero 120 s (+60 s).', 2, '[]'),
    (4, 1, 'Seated row plate loaded Prime Strength', 'Seated row plate loaded Prime Strength', 3, '5-7', 'Back-off', '3-1-1-1', '1-0-0', 180, '1 serie a 5-7 e poi 2 back-off a 8-10.', 3,
      '[{"row": 0, "reps": "5-7", "rir": "1", "tempo": "3-1-1-1"}, {"row": 1, "reps": "8-10", "rir": "0", "tempo": "2-0-1-0", "note": "Back-off"}, {"row": 1, "reps": "8-10", "rir": "0", "tempo": "2-0-1-0", "note": "Back-off"}]'),
    (4, 2, 'Pull-over Technogym', 'Pull-over Technogym', 3, '7-10', 'Carico fisso', '3-1-2-1', '1-0-0', 120, '', 0, '[]'),
    (4, 3, 'Lat-machine con multigrip', 'Lat-machine con multigrip', 2, '7-10', 'Carico fisso', '3-1-1-1', '0-0', 180, '', 0, '[]'),
    (4, 4, 'Crunch al cavo', 'Crunch al cavo', 1, '7-11', 'Carico fisso', '', '0', null, 'A cedimento.', 2, '[]')
  ) x(s, p, name, cat, sets, reps, load, tempo, rir, rest, notes, warm, det)
  left join lateral (select e.id, e.video_url, e.bodyweight from public.exercises e
    where e.owner_id = coach and e.name = x.cat order by e.created_at limit 1) ex on true;
end;
$guescheda$;

-- Studio Nova (Nave 23/12): secondo studio, con il Dott. Stefano Franchino come titolare. Gli atleti inventati passano
-- sotto di lui con tutto quello che hanno (chat, schede, diete, check-in, note, promemoria). Le persone che usano
-- l'app davvero restano nello studio di Ruggero.
-- Lo spostamento si fa una volta sola (segno "nova" nei metadati dell'account di Franchino): dopo decide la Gestione.
-- La password nasce a caso: quella per entrare si crea da Gestione > Persone > Aiuta con la password.
do $nova$
declare
  old_coach uuid := (select id from auth.users where email = 'rugge@test.it');
  new_coach uuid := (select id from auth.users where email = 'franchino@test.it');
  nova uuid;
  a uuid;
  moving record;
  col record;
begin
  if old_coach is null then return; end if;
  if new_coach is null then
    new_coach := md5('seed:user:franchino@test.it')::uuid;
    insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
      raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token, recovery_token,
      email_change_token_new, email_change, email_change_token_current, phone_change, phone_change_token, reauthentication_token)
    values ('00000000-0000-0000-0000-000000000000', new_coach, 'authenticated', 'authenticated', 'franchino@test.it',
      crypt(gen_random_uuid()::text, gen_salt('bf')), now(), '{"provider":"email","providers":["email"]}'::jsonb,
      jsonb_build_object('full_name', 'Dott. Stefano Franchino'), now(), now(), '', '', '', '', '', '', '', '');
    insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (new_coach::text, new_coach, jsonb_build_object('sub', new_coach::text, 'email', 'franchino@test.it', 'email_verified', true), 'email', now(), now(), now());
    insert into public.profiles (id, full_name) values (new_coach, 'Dott. Stefano Franchino') on conflict (id) do nothing;
    update public.profiles set full_name = 'Dott. Stefano Franchino', role = 'professional' where id = new_coach;
  end if;
  if exists (select 1 from auth.users where id = new_coach and raw_app_meta_data ? 'nova') then return; end if;

  -- Se lo studio è già stato creato a mano dalla Gestione si usa quello.
  select id into nova from public.studios where lower(name) = 'studio nova' order by created_at limit 1;
  if nova is null then
    insert into public.studios (name, created_by)
    values ('Studio Nova', coalesce((select id from public.profiles where is_master limit 1), new_coach)) returning id into nova;
  end if;
  insert into public.studio_members (studio_id, profile_id, role) values (nova, new_coach,
    case when exists (select 1 from public.studio_members where studio_id = nova and role = 'owner') then 'member' else 'owner' end)
  on conflict do nothing;

  for moving in select l.id, l.athlete_id from public.care_links l join auth.users u on u.id = l.athlete_id
    where l.professional_id = old_coach and l.status = 'active'
      and u.email in ('giulia.bassi@test.it', 'marco.riva@test.it', 'sara.lodi@test.it', 'luca.ferri@test.it') loop
    a := moving.athlete_id;
    -- Stesso collegamento, coach nuovo: la chat e le quote restano attaccate.
    update public.care_links set professional_id = new_coach, studio_id = nova, gym_id = null where id = moving.id;
    delete from public.studio_members where profile_id = a;
    insert into public.studio_members (studio_id, profile_id, role) values (nova, a, 'member') on conflict do nothing;
    -- Quello che Ruggero aveva scritto per questo atleta, in qualunque tabella, passa al coach nuovo.
    for col in select c.table_name t, c.column_name c from information_schema.columns c
      join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
      where c.table_schema = 'public' and c.table_name <> 'care_links'
        and c.column_name in ('professional_id', 'coach_id', 'author_id', 'created_by', 'updated_by', 'saved_by', 'enabled_by')
        and exists (select 1 from information_schema.columns k where k.table_schema = 'public' and k.table_name = c.table_name and k.column_name = 'athlete_id') loop
      execute format('update public.%I set %I = $1 where athlete_id = $2 and %I = $3', col.t, col.c, col.c) using new_coach, a, old_coach;
    end loop;
    update public.messages set sender_id = new_coach where care_link_id = moving.id and sender_id = old_coach;
    update public.recurring_messages set owner_id = new_coach where care_link_id = moving.id and owner_id = old_coach;
    update public.checkin_reviews r set professional_id = new_coach from public.weekly_checkins w
      where w.id = r.weekly_checkin_id and w.athlete_id = a and r.professional_id = old_coach;
    update public.notifications set recipient_id = new_coach
      where recipient_id = old_coach and (notifications.link like '/messaggi/' || moving.id || '%' or notifications.link like '/atleti/' || a || '%');
    -- I gruppi sono di Ruggero: chi non è più suo atleta ne esce.
    delete from public.athlete_group_members where care_link_id = moving.id;
  end loop;
  update public.invites set invited_by = new_coach, studio_id = nova
    where id = md5('seed:invite:elena')::uuid and invited_by = old_coach and accepted_at is null;
  update auth.users set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"nova":"2312"}'::jsonb where id = new_coach;
end;
$nova$;

-- $indirizzi$: gli account spostati riprendono il loro indirizzo. Deve restare l'ultima istruzione del file.
update auth.users u set email = m.email from seed_moved m where m.id = u.id;
drop table seed_moved;
