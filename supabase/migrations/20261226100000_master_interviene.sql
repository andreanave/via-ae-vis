-- Il master può intervenire al posto di un coach o di un atleta (Nave 25/12: «se qualcuno fa casino devo poter intervenire»).
-- L'app manda l'intestazione x-act-as con la persona: per quella sola richiesta il database applica i permessi della persona,
-- quindi tutte le regole di accesso restano quelle, senza eccezioni nuove tabella per tabella. Vale solo per il master
-- (con il suo codice dal telefono, se l'ha attivato), mai su un altro master, e ogni modifica finisce nel registro.

-- Cose che restano della persona: consensi e questionario sulla salute, accesso, dispositivi e collegamenti, quello che scrive
-- agli altri con il suo nome, e i segni «già letto». Vale anche per tabelle e funzioni future con questi nomi.
create or replace function public.act_is_personal(what text, method text) returns boolean
language sql immutable set search_path = public as $$
  select what ~ '(consent|account|password|mfa|push|telegram|google|oauth|connection_token|^seen_|(^|_)solo(_|$))'
    or what in ('athlete_intakes', 'connections', 'app_guides', 'coach_visits', 'notifications', 'accept_invite', 'leave_coach', 'send_announcement',
      'edit_message', 'community_edit_post', 'community_edit_comment', 'community_publish_now', 'community_poll_votes')
    or (method in ('POST', 'PUT') and what in ('messages', 'checkin_comments', 'community_posts', 'community_comments', 'announcements', 'recurring_messages'));
$$;

-- Una riga per persona ogni mezz'ora, con cosa è cambiato e quante volte: un'ora di lavoro su una scheda non riempie il registro.
-- detail: {"items": {"programs": 2, "-set_logs": 1}}, con il meno davanti per le eliminazioni.
create or replace function public.act_log(target uuid, name text, what text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update master_log set detail = jsonb_set(detail, array['items', what], to_jsonb(coalesce((detail -> 'items' ->> what)::int, 0) + 1))
  where id = (select id from master_log where action = 'act' and target_id = target and at > now() - interval '30 minutes' order by id desc limit 1);
  if not found then perform master_log_add('act', target, name, jsonb_build_object('items', jsonb_build_object(what, 1))); end if;
end;
$$;

create or replace function public.act_as(target uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  p profiles%rowtype;
  method text := upper(coalesce(current_setting('request.method', true), 'GET'));
  what text := regexp_replace(coalesce(current_setting('request.path', true), ''), '^.*/', '');
  claims jsonb := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
begin
  if not public.is_master() then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into p from profiles where id = target;
  if not found then raise exception 'person_not_found'; end if;
  if p.is_master or target = auth.uid() then raise exception 'master_locked' using errcode = '42501'; end if;
  perform public.solo_private_check(target); -- chi usa l'app da solo resta chiuso finché non dà il permesso
  -- Letture (anche le funzioni che leggono soltanto) girano in una transazione di sola lettura: niente da registrare.
  if method not in ('GET', 'HEAD') and current_setting('transaction_read_only') = 'off' then
    if public.act_is_personal(what, method) then raise exception 'act_personal' using errcode = '42501'; end if;
    perform public.act_log(target, p.full_name, case when method = 'DELETE' then '-' else '' end || what);
  end if;
  -- Da qui in poi, e solo per questa richiesta, valgono i permessi della persona. Il codice dal telefono l'ha già dato il master.
  claims := (claims - 'email') || jsonb_build_object('sub', target, 'aal', 'aal2');
  perform set_config('request.jwt.claims', claims::text, true), set_config('request.jwt.claim.sub', target::text, true);
end;
$$;
revoke all on function public.act_is_personal(text, text), public.act_log(uuid, text, text), public.act_as(uuid) from public, anon, authenticated;

-- Come prima, più l'intestazione. Non è più «stable» perché può scrivere nel registro.
create or replace function public.check_request() returns void
language plpgsql volatile security definer set search_path = public as $$
declare
  person text;
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from profiles where id = auth.uid() and suspended_at is not null) then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
  if not public.aal_ok() then raise exception 'mfa_required' using errcode = '42501'; end if;
  person := nullif(current_setting('request.headers', true), '')::json ->> 'x-act-as';
  if coalesce(person, '') <> '' then perform public.act_as(person::uuid); end if;
end;
$$;
