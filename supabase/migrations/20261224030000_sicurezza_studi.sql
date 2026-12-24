-- Sicurezza prima del sito pubblico (Nave 23/12): con più studi nello stesso database, ognuno resta nel suo.

-- 1. Inviti: il coach invita solo a nome di uno studio di cui fa parte. Prima poteva scrivere lo studio di altri e,
-- accettando il proprio invito, comparire sotto il loro marchio e nella loro community. Il codice, la data e
-- l'accettazione li decide il database; la durata non supera i 30 giorni. Il master resta libero.
create or replace function public.invites_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_master() then return new; end if;
  if new.studio_id is not null and not exists (
    select 1 from studio_members m where m.studio_id = new.studio_id and m.profile_id = auth.uid()) then
    raise exception 'studio_forbidden';
  end if;
  new.token := gen_random_uuid();
  new.created_at := now();
  new.expires_at := least(coalesce(new.expires_at, now() + interval '7 days'), now() + interval '30 days');
  new.accepted_at := null;
  new.accepted_by := null;
  new.with_demo := false;
  return new;
end;
$$;
create trigger invites_guard before insert on public.invites
  for each row execute function public.invites_guard();
revoke all on function public.invites_guard() from public, anon, authenticated;

-- 2. Un rapporto chiuso si riapre solo con il consenso dell'atleta (accetta un nuovo invito) o dalla Gestione.
-- Prima l'ex coach poteva riportarlo ad «attivo» da solo e tornare a leggere tutto.
create or replace function public.care_links_identity_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.is_master() then return new; end if;
  if new.athlete_id is distinct from old.athlete_id
    or new.professional_id is distinct from old.professional_id
    or new.studio_id is distinct from old.studio_id then
    raise exception 'link_identity_locked';
  end if;
  if old.status = 'ended' and new.status is distinct from old.status and auth.uid() <> new.athlete_id then
    raise exception 'link_reopen_forbidden';
  end if;
  return new;
end;
$$;

-- 3. Eliminare un accesso porta via tutto quello che gli è collegato (sedute, pasti, check-in, chat; per un coach
-- anche le schede dei suoi atleti). Il database rifiuta se la persona ha una storia: gli atleti di prova si
-- eliminano come prima. Se serve davvero (richiesta di cancellazione), nella stessa transazione:
--   select set_config('app.delete_person', '<id>', true);
create or replace function public.profiles_keep_history() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.is_demo or coalesce(current_setting('app.delete_person', true), '') = old.id::text then return old; end if;
  if exists (select 1 from care_links l
      where l.athlete_id = old.id
         or (l.professional_id = old.id and not exists (select 1 from profiles a where a.id = l.athlete_id and a.is_demo)))
    or exists (select 1 from programs where athlete_id = old.id)
    or exists (select 1 from nutrition_plans where athlete_id = old.id)
    or exists (select 1 from daily_entries where athlete_id = old.id)
    or exists (select 1 from workout_logs where athlete_id = old.id)
    or exists (select 1 from meal_logs where athlete_id = old.id) then
    raise exception 'person_has_history';
  end if;
  return old;
end;
$$;
create trigger profiles_keep_history before delete on public.profiles
  for each row execute function public.profiles_keep_history();
revoke all on function public.profiles_keep_history() from public, anon, authenticated;

-- 4. Permessi che l'app non usa e che le regole sulle righe non coprono (svuotare una tabella intera).
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;
alter default privileges in schema public revoke truncate, references, trigger on tables from anon, authenticated;

-- 5. Foto profilo: come gli altri contenitori, solo immagini e con un peso massimo.
do $$
begin
  if exists (select 1 from information_schema.columns
    where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    update storage.buckets set file_size_limit = 2097152, allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp']
    where id = 'avatars';
  end if;
end;
$$;
