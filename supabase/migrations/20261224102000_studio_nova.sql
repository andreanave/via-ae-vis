-- Studio Nova (Nave 23/12): secondo studio, con il Dott. Stefano Franchino come titolare. Gli atleti inventati passano
-- sotto di lui con tutto quello che hanno (chat, schede, diete, check-in, note, promemoria). Le persone che usano
-- l'app davvero restano nello studio di Ruggero.
-- È una migrazione e non una parte dei dati di prova perché lo spostamento si fa una volta sola: dopo decide la Gestione
-- (segno "nova" nei metadati dell'account di Franchino, se qualcuno la riesegue). Dove quegli account non ci sono non fa niente.
-- Gli account si cercano con l'indirizzo di partenza, che resta in seed_email quando dalla Gestione si cambia l'e-mail.
-- Passa anche «Avvio Nome Avvio Cognome», l'account vuoto per provare il primo accesso: non lo usa nessuno.
do $nova$
declare
  old_coach uuid := (select id from auth.users where coalesce(raw_app_meta_data->>'seed_email', email) = 'rugge@test.it');
  new_coach uuid := (select id from auth.users where coalesce(raw_app_meta_data->>'seed_email', email) = 'franchino@test.it');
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
      '', now(), -- senza password non si entra: la crea il master da Persone > Azioni > Aiuta con la password
      '{"provider":"email","providers":["email"]}'::jsonb,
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
    -- Viola, uno dei colori che uno studio può scegliere: così si distingue subito da Vis Æ Vis.
    insert into public.studios (name, accent, created_by)
    values ('Studio Nova', '#5b3a8c', coalesce((select id from public.profiles where is_master limit 1), new_coach)) returning id into nova;
  end if;
  insert into public.studio_members (studio_id, profile_id, role) values (nova, new_coach,
    case when exists (select 1 from public.studio_members where studio_id = nova and role = 'owner') then 'member' else 'owner' end)
  on conflict do nothing;

  for moving in select l.id, l.athlete_id from public.care_links l join auth.users u on u.id = l.athlete_id
    where l.professional_id = old_coach and l.status = 'active'
      and coalesce(u.raw_app_meta_data->>'seed_email', u.email) in ('giulia.bassi@test.it', 'marco.riva@test.it', 'sara.lodi@test.it', 'luca.ferri@test.it', 'avvio@test.it') loop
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
