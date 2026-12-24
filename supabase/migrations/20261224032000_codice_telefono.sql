-- Codice dal telefono (verifica in due passaggi) per il super amministratore e i coach, passo 3 degli accessi
-- approvato da Nave il 22/12. Chi l'ha attivato deve aver scritto il codice: la sola password non apre più i dati.

-- Vero se la persona non ha attivato il codice, oppure se in questa sessione l'ha già scritto (aal2).
create or replace function public.aal_ok() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
    or not exists (select 1 from auth.mfa_factors f where f.user_id = auth.uid() and f.status = 'verified');
$$;
revoke all on function public.aal_ok() from public, anon;
grant execute on function public.aal_ok() to authenticated;

-- Le quattro funzioni da cui passano i permessi: così il codice vale anche per file e tempo reale.
create or replace function public.is_master() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_master from profiles where id = auth.uid()), false) and public.aal_ok();
$$;
create or replace function public.my_athletes(module text default null)
returns setof uuid
language sql stable security definer rows 50 set search_path = public as $$
  select athlete_id from care_links
  where professional_id = auth.uid() and status = 'active'
    and (module is null or module = any (modules)) and (select public.aal_ok());
$$;
create or replace function public.is_professional_of(athlete uuid, module text default null) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from care_links
    where athlete_id = athlete and professional_id = auth.uid() and status = 'active'
      and (module is null or module = any (modules))
  ) and public.aal_ok();
$$;
create or replace function public.my_links()
returns setof uuid
language sql stable security definer rows 50 set search_path = public as $$
  select id from care_links where auth.uid() in (athlete_id, professional_id) and (select public.aal_ok());
$$;

-- Prima di ogni richiesta dell'app: fuori chi deve ancora scrivere il codice e chi è stato sospeso (il suo accesso
-- altrimenti resterebbe buono fino alla scadenza, anche un'ora).
create or replace function public.check_request() returns void
language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then return; end if;
  if exists (select 1 from profiles where id = auth.uid() and suspended_at is not null) then
    raise exception 'account_suspended' using errcode = '42501';
  end if;
  if not public.aal_ok() then raise exception 'mfa_required' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.check_request() from public;
do $$
begin
  grant execute on function public.check_request() to anon, authenticated, service_role;
  if exists (select 1 from pg_roles where rolname = 'authenticator') then
    -- Se il progetto non lascia cambiare questa impostazione, le regole di accesso qui sopra valgono lo stesso.
    begin
      alter role authenticator set pgrst.db_pre_request = 'public.check_request';
      notify pgrst, 'reload config';
    exception when insufficient_privilege then
      raise warning 'check_request non attivato: %', sqlerrm;
    end;
  end if;
end;
$$;

-- Coach che ha perso il telefono: il master toglie il codice, il coach rientra con la password e lo riattiva.
create or replace function public.master_reset_mfa(target uuid) returns int
language plpgsql security definer set search_path = public as $$
declare
  p profiles%rowtype;
  n int;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into p from profiles where id = target;
  if not found then raise exception 'person_not_found'; end if;
  if p.is_master or target = auth.uid() then raise exception 'master_locked'; end if;
  delete from auth.mfa_factors where user_id = target;
  get diagnostics n = row_count;
  if n > 0 then
    delete from auth.sessions where user_id = target;
    perform master_log_add('mfa_reset', target, p.full_name);
  end if;
  return n;
end;
$$;
revoke all on function public.master_reset_mfa(uuid) from public, anon;
grant execute on function public.master_reset_mfa(uuid) to authenticated;
