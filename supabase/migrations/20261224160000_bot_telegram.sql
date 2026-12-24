-- Bot Telegram, secondo giro (Nave 23/12). Cosa cambia:
--  1) gli avvisi personali arrivano solo in privato, mai nel gruppo coach-atleta;
--  2) nel gruppo il bot riconosce i video dell'atleta e li segnala al coach nell'app con il link al messaggio
--     (il video resta su Telegram), ricorda quelli chiesti dal coach e non ancora mandati, e scrive «nuova scheda»
--     e i promemoria degli appuntamenti. Ogni voce la spegne il coach, per tutti i suoi gruppi;
--  3) riepilogo di oggi in privato (/oggi) ed elenco dei video da mandare nel gruppo (/video).
-- Nel gruppo e in privato mai valori dei check-in né altri dati di salute (Nave 5/12): solo nomi di esercizi, orari e conteggi.
-- Parte da notify_due e avvisi_pending di 20261224100000_preferenze_notifiche.sql.

-- ---------------------------------------------------------------- Impostazioni del coach per i suoi gruppi
create table public.telegram_settings (
  professional_id uuid primary key references public.profiles (id) on delete cascade,
  group_program boolean not null default true,       -- «c'è una scheda nuova»
  group_appointments boolean not null default true,  -- promemoria degli appuntamenti condivisi (solo data e ora)
  group_videos boolean not null default true,        -- a fine seduta, i video chiesti e non ancora mandati
  welcome text not null default '' check (length(welcome) <= 500),
  updated_at timestamptz not null default now()
);
alter table public.telegram_settings enable row level security;
create policy telegram_settings_read on public.telegram_settings for select to authenticated
  using (professional_id = (select auth.uid()) or (select public.is_master()));
create policy telegram_settings_insert on public.telegram_settings for insert to authenticated
  with check (professional_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'professional'));
create policy telegram_settings_update on public.telegram_settings for update to authenticated
  using (professional_id = (select auth.uid())) with check (professional_id = (select auth.uid()));
revoke all on public.telegram_settings from anon, authenticated;
grant select, insert, update on public.telegram_settings to authenticated;

-- Avviso già scritto nel gruppo (pushed_at resta per push e chat privata) e sedute per cui il bot ha già ricordato i video.
alter table public.notifications add column if not exists group_at timestamptz;
create table public.telegram_video_reminders (
  workout_id uuid primary key references public.workout_logs (id) on delete cascade,
  sent_at timestamptz not null default now()
);
alter table public.telegram_video_reminders enable row level security;
revoke all on public.telegram_video_reminders from public, anon, authenticated;
create index if not exists workout_logs_finished on public.workout_logs (finished_at) where status = 'done';

-- ---------------------------------------------------------------- Collegamento del gruppo
-- Primo messaggio visto nel gruppo: serve per il link «Apri il gruppo» dell'app (solo i supergruppi hanno un link).
alter table public.telegram_groups add column if not exists entry_msg bigint;

create or replace function public.telegram_msg_url(chat bigint, msg bigint) returns text
language sql immutable set search_path = public as $$
  select case when chat < -1000000000000 and msg is not null
    then 'https://t.me/c/' || (-chat - 1000000000000)::text || '/' || msg::text end;
$$;

-- Dopo /collega: ricorda il messaggio e restituisce studio e saluto del coach.
create or replace function public.telegram_group_entry(chat bigint, msg bigint) returns jsonb
language plpgsql volatile security definer set search_path = public as $$
declare l care_links%rowtype;
begin
  update telegram_groups set entry_msg = msg where chat_id = chat;
  select c.* into l from care_links c join telegram_groups g on g.care_link_id = c.id where g.chat_id = chat;
  if l.id is null then return null; end if;
  return jsonb_build_object(
    'studio', (select b.brand_name from studio_brand(coalesce(l.studio_id, studio_of(l.professional_id))) b),
    'welcome', coalesce((select welcome from telegram_settings where professional_id = l.professional_id), ''));
end;
$$;

-- Conferma del coach: se nella scheda dell'atleta non c'è ancora un link per i video, vale quello del gruppo.
create or replace function public.telegram_group_confirm(link uuid) returns void
language plpgsql volatile security definer set search_path = public as $$
declare u text;
begin
  update telegram_groups g set confirmed_at = now()
    where g.care_link_id = link and g.chat_id is not null
      and exists (select 1 from care_links l where l.id = link and l.professional_id = auth.uid() and l.status = 'active')
    returning public.telegram_msg_url(g.chat_id, g.entry_msg) into u;
  if not found then raise exception 'Gruppo non trovato'; end if;
  if u is not null then update care_links set telegram_url = u where id = link and telegram_url is null; end if;
end;
$$;

-- ---------------------------------------------------------------- Video
-- Esercizi delle sedute degli ultimi 14 giorni: prima quelli da filmare non ancora mandati, poi gli altri dell'ultima seduta.
-- pending = da mandare; awaited = da filmare e mai visto dal bot (anche se l'atleta l'ha già spuntato a mano nell'app).
create or replace function public.telegram_video_list(ath uuid)
returns table (ex_id uuid, name text, film text, workout_id uuid, session text, day date, pending boolean, awaited boolean)
language sql stable security definer set search_path = public as $$
  with w as (
    select x.*, row_number() over (order by x.performed_on desc, x.started_at desc nulls last) as n
    from workout_logs x
    where x.athlete_id = ath and x.status in ('in_progress', 'done') and x.performed_on >= (now() at time zone 'Europe/Rome')::date - 14
  )
  select e.id, e.name, e.film, w.id, w.session_name, w.performed_on, p.pending, p.awaited
  from w join session_exercises e on e.session_id = w.session_id
  cross join lateral (select e.film <> '' and count(m.id) = 0 as pending,
      e.film <> '' and count(m.id) filter (where m.source = 'telegram' or m.context ? 'telegram') = 0 as awaited
    from messages m join care_links l on l.id = m.care_link_id
    where l.athlete_id = ath and m.sender_id = ath and m.kind = 'post' and m.context ->> 'type' = 'video'
      and m.context ->> 'exercise' = e.name and m.context ->> 'day' = w.performed_on::text) p
  where p.awaited or w.n = 1
  order by p.awaited desc, w.n, e.position;
$$;

-- Serie registrate di un esercizio, come le scrive l'app: «80×8 · 80×7» (senza riscaldamento).
create or replace function public.telegram_sets_text(workout uuid, ex uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(left(string_agg(coalesce(replace(trim_scale(s.load)::text, '.', ','), '0') || '×' || s.reps, ' · ' order by s.set_index), 300), '')
  from set_logs s where s.workout_id = workout and s.session_exercise_id = ex
    and s.done_at is not null and s.reps is not null and coalesce(s.kind, 'work') <> 'warmup';
$$;

-- Chi è, in quel gruppo, una persona di Telegram: solo se il gruppo è confermato e l'atleta ha dato il consenso.
create or replace function public.telegram_group_who(chat bigint, from_user bigint)
returns table (state text, link uuid, athlete uuid, who uuid)
language plpgsql stable security definer set search_path = public as $$
declare l care_links%rowtype; u uuid;
begin
  select c.* into l from care_links c join telegram_groups g on g.care_link_id = c.id where g.chat_id = chat and c.status = 'active';
  if l.id is null or not exists (select 1 from telegram_groups g where g.chat_id = chat and g.confirmed_at is not null) then
    return query select 'gruppo'::text, null::uuid, null::uuid, null::uuid; return;
  end if;
  select c.user_id into u from connections c
    where c.kind = 'telegram' and c.chat_id = from_user and c.user_id in (l.athlete_id, l.professional_id) limit 1;
  if u is null then return query select 'sconosciuto'::text, l.id, l.athlete_id, null::uuid; return; end if;
  if public.telegram_group_chat(l.id) is distinct from chat then return query select 'consenso'::text, l.id, l.athlete_id, u; return; end if;
  return query select 'ok'::text, l.id, l.athlete_id, u;
end;
$$;

-- Le scelte per la edge function: esercizi possibili per il video (solo per l'atleta).
create or replace function public.telegram_video_options(chat bigint, from_user bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g record;
begin
  select * into g from telegram_group_who(chat, from_user);
  if g.state <> 'ok' then return jsonb_build_object('state', g.state); end if;
  if g.who <> g.athlete then return jsonb_build_object('state', 'coach'); end if;
  return jsonb_build_object('state', 'ok', 'list', coalesce(
    (select jsonb_agg(jsonb_build_object('id', v.ex_id, 'name', v.name, 'film', v.film, 'workout', v.workout_id, 'day', v.day, 'pending', v.awaited))
      from telegram_video_list(g.athlete) v), '[]'::jsonb));
end;
$$;

-- Segnala il video al coach: un post con il link al messaggio. Se l'atleta l'aveva già spuntato nell'app («Ho mandato il
-- video») completa quel post invece di farne un altro. ex e workout nulli: video senza esercizio, si sceglie dopo.
-- Restituisce l'id del post (null se non si può).
create or replace function public.telegram_video_save(chat bigint, from_user bigint, tg bigint, caption text, ex uuid default null, workout uuid default null)
returns uuid
language plpgsql volatile security definer set search_path = public as $$
declare g record; v record; mid uuid; ctx jsonb; txt text := left(btrim(coalesce(caption, '')), 2000);
begin
  select * into g from telegram_group_who(chat, from_user);
  if g.state <> 'ok' or g.who <> g.athlete then return null; end if;
  select id into mid from messages where care_link_id = g.link and telegram_msg = tg;
  if mid is not null then return mid; end if;
  select * into v from telegram_video_list(g.athlete) x where x.ex_id = ex and x.workout_id = workout;
  ctx := jsonb_strip_nulls(jsonb_build_object('type', 'video', 'exercise', coalesce(v.name, ''), 'session', coalesce(v.session, ''),
    'day', coalesce(v.day, (now() at time zone 'Europe/Rome')::date)::text,
    'sets', case when v.name is null then '' else telegram_sets_text(workout, ex) end, 'telegram', telegram_msg_url(chat, tg)));
  if v.name is not null then
    update messages m set context = m.context || jsonb_strip_nulls(jsonb_build_object('telegram', ctx ->> 'telegram')), telegram_msg = tg,
        body = case when txt = '' then m.body else txt end
      where m.id = (select x.id from messages x where x.care_link_id = g.link and x.sender_id = g.athlete and x.kind = 'post' and x.source = 'app'
          and x.context ->> 'type' = 'video' and x.context ->> 'exercise' = v.name and x.context ->> 'day' = v.day::text
          and not x.context ? 'telegram' order by x.created_at desc limit 1)
      returning m.id into mid;
    if mid is not null then return mid; end if;
  end if;
  insert into messages (care_link_id, sender_id, body, kind, context, source, telegram_msg)
    values (g.link, g.athlete, case when txt <> '' then txt when v.name is null then 'Ho mandato un video su Telegram.'
      else 'Ho mandato su Telegram il video di ' || v.name || '.' end, 'post', ctx, 'telegram', tg)
    returning id into mid;
  -- Il coach è nel gruppo e lo vede già lì: nell'app resta la notifica, niente push né avviso in privato.
  update notifications set pushed_at = now(), title = replace(title, 'nuovo post', 'nuovo video')
    where kind = 'message' and link = '/messaggi/' || g.link || '?m=' || mid;
  return mid;
end;
$$;

-- Risposta ai pulsanti sotto il video: l'atleta (o il coach) dice di quale esercizio è. ex8 = inizio dell'id dell'esercizio.
create or replace function public.telegram_video_set(post uuid, chat bigint, from_user bigint, ex8 text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare g record; v record; m messages%rowtype;
begin
  select * into g from telegram_group_who(chat, from_user);
  if g.state <> 'ok' or ex8 !~ '^[0-9a-f]{8}$' then return null; end if;
  select * into m from messages where id = post and care_link_id = g.link and sender_id = g.athlete and context ->> 'type' = 'video' for update;
  if m.id is null then return null; end if;
  -- Il post di prima non conta come «già mandato» per l'esercizio che si sta scegliendo.
  select e.id, e.name, w.id as workout, w.session_name, w.performed_on into v
    from workout_logs w join session_exercises e on e.session_id = w.session_id
    where w.athlete_id = g.athlete and w.status in ('in_progress', 'done') and left(e.id::text, 8) = ex8
      and w.performed_on >= (now() at time zone 'Europe/Rome')::date - 14
    order by w.performed_on desc limit 1;
  if v.id is null then return null; end if;
  update messages set
    context = context || jsonb_build_object('exercise', v.name, 'session', v.session_name, 'day', v.performed_on::text, 'sets', telegram_sets_text(v.workout, v.id)),
    body = case when body = 'Ho mandato un video su Telegram.' or body = 'Ho mandato su Telegram il video di ' || (context ->> 'exercise') || '.'
      then 'Ho mandato su Telegram il video di ' || v.name || '.' else body end
    where id = m.id;
  return v.name;
end;
$$;

-- Video del coach nel gruppo (di solito la correzione): nella chat dell'app resta una riga con il link, sotto il video dell'atleta se è una risposta.
create or replace function public.telegram_coach_video(chat bigint, from_user bigint, tg bigint, caption text, reply_tg bigint default null) returns text
language plpgsql volatile security definer set search_path = public as $$
declare r text; g record;
begin
  r := telegram_group_message(chat, from_user, coalesce(nullif(btrim(caption), ''), 'Ho mandato un video su Telegram.'), tg, reply_tg);
  if r = 'ok' and telegram_msg_url(chat, tg) is not null then
    select * into g from telegram_group_who(chat, from_user);
    update messages set context = jsonb_build_object('type', 'telegram_video', 'telegram', telegram_msg_url(chat, tg))
      where care_link_id = g.link and telegram_msg = tg and context is null;
  end if;
  return r;
end;
$$;

-- /video nel gruppo: cosa resta da mandare.
create or replace function public.telegram_group_videos(chat bigint, from_user bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g record;
begin
  select * into g from telegram_group_who(chat, from_user);
  if g.state in ('gruppo', 'sconosciuto') then return jsonb_build_object('state', g.state); end if;
  return jsonb_build_object('state', 'ok', 'list', coalesce(
    (select jsonb_agg(jsonb_build_object('name', v.name, 'film', v.film, 'day', v.day, 'session', v.session)) from telegram_video_list(g.athlete) v where v.pending), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------- Prossimi appuntamenti (anche le serie)
create or replace function public.telegram_appointments(who uuid, dal timestamptz, al timestamptz, only_link uuid default null)
returns table (at timestamptz, title text)
language sql stable security definer set search_path = public as $$
  with a as (
    select x.*, x.professional_id = who as pro from appointments x
    where x.status = 'scheduled' and (x.professional_id = who or (x.athlete_id = who and x.shared))
      and (only_link is null or exists (select 1 from care_links l where l.id = only_link and x.shared
        and l.athlete_id = x.athlete_id and l.professional_id = x.professional_id))
  ), occ as (
    select a.id, a.title, a.pro, a.athlete_id, a.starts_at as t from a where a.repeat is null
    union all
    select a.id, a.title, a.pro, a.athlete_id, o.t from a
      cross join lateral (select (a.starts_at at time zone 'Europe/Rome' + case a.repeat when 'monthly' then make_interval(months => k)
        when 'biweekly' then make_interval(days => 14 * k) else make_interval(days => 7 * k) end) at time zone 'Europe/Rome' as t
        from generate_series(0, 520) k) o
      where a.repeat is not null and (a.repeat_until is null or o.t < (a.repeat_until + 1)::timestamptz)
        and not exists (select 1 from appointments e where e.series_id = a.id and e.original_start = o.t)
  )
  select occ.t, occ.title || case when occ.pro and occ.athlete_id is not null then ' · ' || call_name(occ.athlete_id) else '' end
  from occ where occ.t >= dal and occ.t < al order by occ.t limit 10;
$$;

-- /appuntamento nel gruppo: solo il prossimo di quel percorso, senza titolo (nel gruppo può esserci qualcun altro).
create or replace function public.telegram_group_next(chat bigint, from_user bigint) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare g record;
begin
  select * into g from telegram_group_who(chat, from_user);
  if g.state in ('gruppo', 'sconosciuto') then return jsonb_build_object('state', g.state); end if;
  return jsonb_build_object('state', 'ok', 'when', (select appointment_when(a.at)
    from telegram_appointments(g.athlete, now(), now() + interval '60 days', g.link) a limit 1));
end;
$$;

-- /oggi in privato: solo conteggi, orari e nomi di esercizi. Una voce per ogni account collegato a quella chat.
create or replace function public.telegram_today(chat bigint) returns jsonb
language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'name', call_name(p.id), 'coach', p.role = 'professional' or p.is_master,
    'unread', (select count(*) from messages m join care_links l on l.id = m.care_link_id
      where p.id in (l.athlete_id, l.professional_id) and l.status = 'active' and m.sender_id <> p.id and m.read_at is null and m.created_at <= now()
        and coalesce(m.context ->> 'type', '') <> 'video'),
    'videos', case when p.role = 'professional' then (select count(*) from messages m join care_links l on l.id = m.care_link_id
        where l.professional_id = p.id and l.status = 'active' and m.sender_id <> p.id and m.read_at is null and m.context ->> 'type' = 'video')
      else (select count(*) from telegram_video_list(p.id) v where v.pending) end,
    'report', case when p.role <> 'professional' and exists (select 1 from care_links l where l.athlete_id = p.id and l.status = 'active' and 'checkin' = any (l.modules))
      then report_missing(p.id, (now() at time zone 'Europe/Rome')::date) end,
    'weeklies', case when p.role = 'professional' then (select count(*) from weekly_checkins w join care_links l on l.athlete_id = w.athlete_id
      where l.professional_id = p.id and l.status = 'active' and 'checkin' = any (l.modules) and w.status = 'confirmed' and w.confirmed_at > now() - interval '24 hours') end,
    'appointments', coalesce((select jsonb_agg(jsonb_build_object('when', to_char(a.at at time zone 'Europe/Rome', 'HH24:MI'), 'title', a.title))
      from telegram_appointments(p.id, now(), ((now() at time zone 'Europe/Rome')::date + 1)::timestamp at time zone 'Europe/Rome') a), '[]'::jsonb)
  ) order by c.linked_at desc), '[]'::jsonb)
  from connections c join profiles p on p.id = c.user_id
  where c.kind = 'telegram' and c.chat_id = chat;
$$;

-- Studio che firma gli avvisi di una persona (null: nessuno studio).
create or replace function public.telegram_studio(who uuid) returns text
language sql stable security definer set search_path = public as $$
  select b.brand_name from studio_brand(coalesce(public.studio_of(who),
    (select coalesce(l.studio_id, public.studio_of(l.professional_id)) from care_links l
      where l.athlete_id = who and l.status = 'active' and coalesce(l.studio_id, public.studio_of(l.professional_id)) is not null
      order by ('training' = any (l.modules)) desc, l.started_at limit 1))) b;
$$;
create or replace function public.telegram_chat_studio(chat bigint) returns text
language sql stable security definer set search_path = public as $$
  select public.telegram_studio(c.user_id) from connections c where c.kind = 'telegram' and c.chat_id = chat order by c.linked_at desc limit 1;
$$;

-- ---------------------------------------------------------------- Avvisi nel gruppo
-- Cosa c'è da scrivere adesso nei gruppi. Solo gruppi confermati, atleta con un solo percorso attivo (l'avviso non deve
-- finire nel gruppo di un altro coach), voce accesa dal coach. Nessun titolo libero: il testo lo scrive il bot.
create or replace function public.telegram_group_waiting()
returns table (kind text, ref uuid, chat_id bigint, athlete uuid, body text, link text)
language sql stable security definer set search_path = public as $$
  with g as (
    select t.chat_id, t.confirmed_at, l.athlete_id,
      coalesce(s.group_program, true) as program, coalesce(s.group_appointments, true) as appts, coalesce(s.group_videos, true) as videos
    from telegram_groups t join care_links l on l.id = t.care_link_id and l.status = 'active'
    left join telegram_settings s on s.professional_id = l.professional_id
    where t.chat_id is not null and t.confirmed_at is not null
      and (select count(*) from care_links x where x.athlete_id = l.athlete_id and x.status = 'active') = 1
  )
  select case when n.kind = 'program_active' then 'program' when n.title like 'Promemoria:%' then 'reminder'
      when n.title like '%annullat%' then 'cancelled' when n.title like '%spostat%' then 'moved' else 'appointment' end,
    n.id, g.chat_id, g.athlete_id,
    -- Il titolo dell'appuntamento può dire troppo: esce solo la parte «24/12 alle 18:00» (o «dal …»).
    case when n.kind = 'appointment' then coalesce(substring(n.body from '\d\d/\d\d alle \d\d:\d\d(?=( \(si ripete\))?$)'), '') else '' end, n.link
  from g join notifications n on n.recipient_id = g.athlete_id
  where n.group_at is null and n.created_at <= now() and n.created_at > now() - interval '30 minutes' and n.created_at >= g.confirmed_at
    and ((n.kind = 'program_active' and g.program) or (n.kind = 'appointment' and g.appts))
  union all
  select 'video', w.id, g.chat_id, g.athlete_id, '', '/'
  from g join workout_logs w on w.athlete_id = g.athlete_id
  where g.videos and w.status = 'done' and w.finished_at between now() - interval '3 hours' and now() - interval '20 minutes'
    and w.finished_at >= g.confirmed_at
    and not exists (select 1 from telegram_video_reminders r where r.workout_id = w.id)
    and exists (select 1 from session_exercises e where e.session_id = w.session_id and e.film <> ''
      and not exists (select 1 from messages m join care_links l on l.id = m.care_link_id
        where l.athlete_id = w.athlete_id and m.sender_id = w.athlete_id and m.kind = 'post' and m.context ->> 'type' = 'video'
          and m.context ->> 'exercise' = e.name and m.context ->> 'day' = w.performed_on::text));
$$;

-- Prende gli avvisi da scrivere e li segna subito: se due giri si incrociano, uno solo li manda.
create or replace function public.telegram_group_due()
returns table (kind text, chat_id bigint, body text, link text, exercises jsonb)
language plpgsql volatile security definer set search_path = public as $$
declare r record; taken boolean;
begin
  for r in select * from telegram_group_waiting() limit 30 loop
    if r.kind = 'video' then
      insert into telegram_video_reminders (workout_id) values (r.ref) on conflict do nothing;
      taken := found;
    else
      update notifications n set group_at = now() where n.id = r.ref and n.group_at is null;
      taken := found;
    end if;
    continue when not taken;
    kind := r.kind; chat_id := r.chat_id; body := r.body; link := r.link;
    exercises := case when r.kind = 'video' then (select jsonb_agg(jsonb_build_object('name', v.name, 'film', v.film))
      from telegram_video_list(r.athlete) v where v.pending and v.workout_id = r.ref) end;
    return next;
  end loop;
end;
$$;

-- ---------------------------------------------------------------- Avvisi personali: solo in privato
-- Come in 20261224100000, ma il gruppo non riceve più gli avvisi dell'atleta (group_chat resta, sempre falso) e in fondo
-- c'è lo studio che firma il messaggio.
drop function if exists public.notify_due(int);
create function public.notify_due(lim int default 50)
returns table (id uuid, title text, link text, chat_id bigint, group_chat boolean, subs jsonb, recipient uuid, kind text, unread int, badge int, studio text)
language sql stable security definer set search_path = public as $$
  with due as (
    select n.*, public.notify_release(n.recipient_id, n.kind, n.link, n.created_at) as at
    from notifications n
    where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '25 hours'
  ), ready as (
    select d.*
    from due d
    where d.at <= now() and d.at > now() - interval '30 minutes'
    order by d.created_at limit lim
  )
  select r.id, r.title, r.link,
    (select c.chat_id from connections c where c.user_id = r.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= r.created_at
      -- Messaggio già copiato nel gruppo: niente doppione in privato.
      and not (r.kind = 'message' and exists (select 1 from telegram_outbox o where o.message_id::text = split_part(r.link, '?m=', 2)))),
    false,
    coalesce((select jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth))
      from push_subscriptions s where s.user_id = r.recipient_id and s.created_at <= r.created_at), '[]'),
    r.recipient_id, r.kind,
    (select count(*)::int from notifications u where u.recipient_id = r.recipient_id and u.read_at is null and u.created_at <= now()
      and u.kind = r.kind and split_part(u.link, '?', 1) = split_part(r.link, '?', 1)),
    (select count(*)::int from notifications u where u.recipient_id = r.recipient_id and u.read_at is null and u.created_at <= now()),
    public.telegram_studio(r.recipient_id)
  from ready r
  order by r.created_at;
$$;


create or replace function public.avvisi_pending() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from scheduled_pushes where due_at <= now())
    or exists (select 1 from supplement_pushes p where p.sent_at is null and p.due_at <= now())
    or exists (select 1 from telegram_outbox o where o.sent_at is null and o.due_at <= now())
    or exists (
      select 1 from notifications n
        cross join lateral (select public.notify_release(n.recipient_id, n.kind, n.link, n.created_at) as at) r
      where n.pushed_at is null and n.read_at is null and n.created_at <= now() and n.created_at > now() - interval '25 hours'
        and r.at <= now() and r.at > now() - interval '30 minutes'
        and (exists (select 1 from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at)
          or exists (select 1 from connections c where c.user_id = n.recipient_id and c.kind = 'telegram' and c.chat_id is not null and c.linked_at <= n.created_at)))
    or exists (select 1 from public.telegram_group_waiting());
$$;

-- ---------------------------------------------------------------- Permessi: solo il servizio
do $$
declare f text;
begin
  foreach f in array array['telegram_msg_url(bigint, bigint)', 'telegram_group_entry(bigint, bigint)', 'telegram_video_list(uuid)',
    'telegram_sets_text(uuid, uuid)', 'telegram_group_who(bigint, bigint)', 'telegram_video_options(bigint, bigint)',
    'telegram_video_save(bigint, bigint, bigint, text, uuid, uuid)', 'telegram_video_set(uuid, bigint, bigint, text)',
    'telegram_coach_video(bigint, bigint, bigint, text, bigint)', 'telegram_group_videos(bigint, bigint)',
    'telegram_appointments(uuid, timestamptz, timestamptz, uuid)', 'telegram_group_next(bigint, bigint)', 'telegram_today(bigint)',
    'telegram_studio(uuid)', 'telegram_chat_studio(bigint)', 'telegram_group_waiting()', 'telegram_group_due()',
    'notify_due(int)', 'avvisi_pending()'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
    if exists (select 1 from pg_roles where rolname = 'service_role') then
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;
