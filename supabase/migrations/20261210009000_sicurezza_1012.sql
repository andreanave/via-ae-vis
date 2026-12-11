-- Giro di sicurezza del 10/12, prima degli atleti veri (thread "Verificare sicurezza e stabilità dell'app").
-- 1. Un professionista non può spostare un collegamento su un altro atleta, professionista o studio.
-- 2. Registrazione solo con un invito valido (la registrazione di Supabase è aperta a chiunque abbia la chiave pubblica).
-- 3. Catalogo alimenti e foto delle etichette solo per chi è dentro l'app (professionisti, atleti seguiti, master).
-- 4. Nuovi studi solo dal master (come fa già la console).
-- 5. Funzioni dei trigger e gym_owner non più chiamabili dall'API; search_path fisso sulle funzioni segnalate.
-- 6. Limiti di peso e di tipo sui file caricati.
-- 7. Indici sulle chiavi esterne che non ne avevano (avviso "unindexed foreign keys").

-- 1. care_links: atleta, professionista e studio cambiano solo dal master (o dalle funzioni di servizio).
-- Prima la regola controllava solo il nuovo professional_id: un coach poteva mettere al posto dell'atleta
-- l'id di un'altra persona e leggerne i dati.
create or replace function public.care_links_identity_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master() and (
       new.athlete_id is distinct from old.athlete_id
    or new.professional_id is distinct from old.professional_id
    or new.studio_id is distinct from old.studio_id) then
    raise exception 'link_identity_locked';
  end if;
  return new;
end;
$$;
drop trigger if exists care_links_identity_guard on public.care_links;
create trigger care_links_identity_guard before update on public.care_links
  for each row execute function public.care_links_identity_guard();

-- 2. Registrazione solo con invito. Vale per le registrazioni dall'app e dal pannello di Supabase
-- (girano come supabase_auth_admin); i dati di prova creati in SQL dalle action non passano di qui.
-- session_user e non current_user: dentro una funzione security definer current_user è il proprietario.
create or replace function public.signup_needs_invite() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if session_user = 'supabase_auth_admin' and not exists (
    select 1 from public.invites i
    where lower(i.email) = lower(new.email) and i.accepted_at is null and i.expires_at > now()) then
    raise exception 'invito_richiesto';
  end if;
  return new;
end;
$$;
-- Senza "drop trigger": su auth.users servirebbe esserne proprietari.
do $$
begin
  if not exists (select 1 from pg_trigger where tgname = 'signup_needs_invite' and tgrelid = 'auth.users'::regclass) then
    create trigger signup_needs_invite before insert on auth.users
      for each row execute function public.signup_needs_invite();
  end if;
end $$;

-- 3. Chi è dentro l'app: master, professionista, atleta con almeno un collegamento attivo.
create or replace function public.is_app_member() returns boolean
language sql stable security definer set search_path = public as $$
  select auth.uid() is not null and (
    public.is_master()
    or exists (select 1 from profiles where id = auth.uid() and role = 'professional')
    or exists (select 1 from care_links where athlete_id = auth.uid() and status = 'active'));
$$;
revoke all on function public.is_app_member() from public, anon;
grant execute on function public.is_app_member() to authenticated;

create or replace function public.foods_member_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_app_member() then raise exception 'forbidden'; end if;
  return new;
end;
$$;
drop trigger if exists foods_member_guard on public.foods;
create trigger foods_member_guard before insert on public.foods
  for each row execute function public.foods_member_guard();

drop policy if exists food_labels_insert on storage.objects;
create policy food_labels_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'food-labels' and (storage.foldername(name))[1] = auth.uid()::text and public.is_app_member());

-- 4. Studi: li crea solo il master.
drop policy if exists studios_insert on public.studios;
create policy studios_insert on public.studios for insert to authenticated
  with check (created_by = auth.uid() and public.is_master());

-- 5. Funzioni che dall'API non servono.
do $$
declare f text;
begin
  foreach f in array array[
    'care_links_gym_guard()', 'recipes_guard()', 'care_links_identity_guard()', 'signup_needs_invite()', 'foods_member_guard()'
  ] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
end $$;
-- gym_owner serve alle regole (utenti con l'accesso), non a chi non ha fatto l'accesso.
revoke all on function public.gym_owner(uuid) from public, anon;
grant execute on function public.gym_owner(uuid) to authenticated;

alter function public.report_optional_keys() set search_path = public;
alter function public.weight_of(jsonb) set search_path = public;
alter function public.hm_of(jsonb, text) set search_path = public;
alter function public.evening_reminder_at(time) set search_path = public;

-- 6. Limiti sui file (solo dove le colonne esistono: nei test locali lo storage è ridotto).
do $$
begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'storage' and table_name = 'buckets' and column_name = 'file_size_limit') then
    update storage.buckets set file_size_limit = 20 * 1024 * 1024, allowed_mime_types = array['application/pdf']
      where id = 'nutrition-pdfs';
    update storage.buckets set file_size_limit = 10 * 1024 * 1024,
      allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
      where id in ('food-labels', 'community');
    update storage.buckets set file_size_limit = 2 * 1024 * 1024,
      allowed_mime_types = array['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp']
      where id = 'brand-assets';
  end if;
end $$;

-- 7. Un indice per ogni chiave esterna di public che non ne ha uno che la copra.
do $$
declare r record;
begin
  for r in
    select c.conrelid::regclass as tbl, c.conname,
      string_agg(quote_ident(a.attname), ', ' order by k.ord) as cols
    from pg_constraint c
    join pg_namespace n on n.oid = c.connamespace and n.nspname = 'public'
    cross join lateral unnest(c.conkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = k.attnum
    where c.contype = 'f'
      and not exists (
        select 1 from pg_index i
        where i.indrelid = c.conrelid
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] @> c.conkey
          and (i.indkey::int2[])[0:cardinality(c.conkey) - 1] <@ c.conkey)
    group by c.conrelid, c.conname
  loop
    execute format('create index if not exists %I on %s (%s)', left(r.conname, 55) || '_idx', r.tbl, r.cols);
  end loop;
end $$;
