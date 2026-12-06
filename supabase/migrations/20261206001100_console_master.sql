-- Console del master (gestore della piattaforma): letture d'insieme senza segreti e poche azioni di gestione.
-- Tutte le funzioni controllano is_master(): per chiunque altro rispondono "forbidden".

-- Persone con email e ultimo accesso (da auth.users, che il browser non può leggere).
create or replace function public.master_people()
returns table (id uuid, full_name text, role text, is_master boolean, email text, created_at timestamptz, last_sign_in_at timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query
    select p.id, p.full_name, p.role, p.is_master, u.email::text, p.created_at, u.last_sign_in_at
    from profiles p left join auth.users u on u.id = p.id
    order by lower(p.full_name);
end;
$$;

-- Stato dei collegamenti di ogni persona: solo sì/no e date, mai codici, token, chat o indirizzi dei dispositivi.
create or replace function public.master_connections()
returns table (
  user_id uuid,
  telegram boolean, telegram_label text, telegram_used_at timestamptz,
  calendar boolean, calendar_used_at timestamptz,
  health boolean, health_used_at timestamptz, health_last_sample timestamptz,
  push_devices int, push_ok_at timestamptz,
  supplements_planned int
)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  return query
    select p.id,
      coalesce(tg.chat_id is not null, false), coalesce(tg.label, ''), tg.last_used_at,
      coalesce(cal.token_hash is not null, false), cal.last_used_at,
      coalesce(hc.token_hash is not null, false), hc.last_used_at,
      (select max(h.received_at) from health_samples h where h.athlete_id = p.id),
      (select count(*)::int from push_subscriptions s where s.user_id = p.id),
      (select max(s.last_ok_at) from push_subscriptions s where s.user_id = p.id),
      (select count(*)::int from supplement_pushes sp where sp.user_id = p.id and sp.sent_at is null and sp.due_at > now())
    from profiles p
    left join connections tg on tg.user_id = p.id and tg.kind = 'telegram'
    left join connections cal on cal.user_id = p.id and cal.kind = 'calendar'
    left join connections hc on hc.user_id = p.id and hc.kind = 'health';
end;
$$;

-- Salute del sistema degli avvisi: code, ritardi e invio programmato.
create or replace function public.master_system_status()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  out jsonb;
  job jsonb := null;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select jsonb_build_object(
    -- Avvisi che dovevano già partire (chi li riceve ha push o Telegram) ma sono ancora in coda.
    'alerts_late', (select count(*) from notifications n
      where n.pushed_at is null and n.read_at is null
        and n.created_at < now() - interval '2 minutes' and n.created_at > now() - interval '30 minutes'
        and (exists (select 1 from push_subscriptions s where s.user_id = n.recipient_id and s.created_at <= n.created_at)
          or exists (select 1 from connections c where c.user_id = n.recipient_id and c.kind = 'telegram'
                     and c.chat_id is not null and c.linked_at <= n.created_at))),
    'alerts_sent_24h', (select count(*) from notifications where pushed_at > now() - interval '1 day'),
    'rest_late', (select count(*) from scheduled_pushes where due_at < now() - interval '2 minutes'),
    'supplements_late', (select count(*) from supplement_pushes sp
      where sp.sent_at is null and sp.due_at < now() - interval '5 minutes' and sp.due_at > now() - interval '1 day'
        and exists (select 1 from push_subscriptions s where s.user_id = sp.user_id)),
    'supplements_sent_24h', (select count(*) from supplement_pushes where sent_at > now() - interval '1 day'),
    'push_devices', (select count(*) from push_subscriptions),
    'push_ok_24h', (select count(*) from push_subscriptions where last_ok_at > now() - interval '1 day'),
    'telegram_users', (select count(*) from connections where kind = 'telegram' and chat_id is not null),
    'telegram_groups', (select count(*) from telegram_groups where chat_id is not null),
    'calendar_users', (select count(*) from connections where kind = 'calendar' and token_hash is not null),
    'health_users', (select count(*) from connections where kind = 'health' and token_hash is not null),
    'health_samples_24h', (select count(*) from health_samples where received_at > now() - interval '1 day')
  ) into out;
  -- Invio programmato (pg_cron): se l'estensione non c'è, la console lo dice.
  begin
    execute $q$
      select jsonb_build_object('active', j.active, 'schedule', j.schedule,
        'last_status', r.status, 'last_end', r.end_time)
      from cron.job j
      left join lateral (select d.status, d.end_time from cron.job_run_details d
                         where d.jobid = j.jobid order by d.runid desc limit 1) r on true
      where j.jobname = 'avvisi-invia'
    $q$ into job;
  exception when others then job := null;
  end;
  return out || jsonb_build_object('cron', job);
end;
$$;

-- Collega un atleta a un professionista (o riattiva il rapporto) con i moduli scelti.
create or replace function public.master_link(athlete uuid, professional uuid, mods text[], studio uuid default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  link_id uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  if athlete = professional then raise exception 'invalid_link'; end if;
  if not exists (select 1 from profiles where id = professional and role = 'professional') then raise exception 'not_professional'; end if;
  if not exists (select 1 from profiles where id = athlete and role = 'athlete') then raise exception 'not_athlete'; end if;
  if coalesce(array_length(mods, 1), 0) = 0 then raise exception 'no_modules'; end if;
  insert into care_links (athlete_id, professional_id, studio_id, modules)
  values (athlete, professional, studio, mods)
  on conflict (athlete_id, professional_id)
    do update set status = 'active', ended_at = null, modules = excluded.modules,
      studio_id = coalesce(excluded.studio_id, care_links.studio_id)
  returning id into link_id;
  return link_id;
end;
$$;

-- Passa un atleta a un altro professionista: chiude il rapporto vecchio e apre il nuovo con gli stessi moduli.
-- La chat vecchia resta al coach di prima; con il nuovo coach ne inizia una nuova.
create or replace function public.master_move_link(link uuid, professional uuid)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  l care_links%rowtype;
  new_id uuid;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into l from care_links where id = link for update;
  if not found then raise exception 'link_not_found'; end if;
  if l.professional_id = professional then return l.id; end if;
  new_id := public.master_link(l.athlete_id, professional, l.modules, l.studio_id);
  update care_links set status = 'ended', ended_at = now() where id = l.id;
  return new_id;
end;
$$;

-- Rinnova un invito non ancora usato: altri 7 giorni, stesso link.
create or replace function public.master_invite_renew(invite uuid)
returns timestamptz
language plpgsql security definer set search_path = public as $$
declare
  until timestamptz;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  update invites set expires_at = now() + interval '7 days'
  where id = invite and accepted_at is null
  returning expires_at into until;
  if until is null then raise exception 'invite_not_found'; end if;
  return until;
end;
$$;

do $$
declare f text;
begin
  foreach f in array array['master_people()', 'master_connections()', 'master_system_status()',
    'master_link(uuid, uuid, text[], uuid)', 'master_move_link(uuid, uuid)', 'master_invite_renew(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
