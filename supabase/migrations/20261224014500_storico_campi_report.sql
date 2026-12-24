-- Campi del report creati dallo studio (Nave 24/12: il coach crea e modifica i campi di un atleta «mantenendo storico dati»).
-- 1. Un campo già salvato non può sparire dalla configurazione: se manca, il database lo rimette come archiviato, così le
--    risposte già date restano leggibili (nome e tipo) qualunque sia la versione dell'app che salva.
-- 2. Ogni configurazione salvata resta nello storico (checkin_settings_versions).
-- 3. Un modello di domande si può condividere con i coach dello stesso studio.

create or replace function public.keep_checkin_fields() returns trigger
language plpgsql set search_path = public as $$
declare
  lost jsonb;
  mine jsonb := case when jsonb_typeof(new.config -> 'custom') = 'array' then new.config -> 'custom' else '[]'::jsonb end;
begin
  if jsonb_typeof(old.config -> 'custom') is distinct from 'array' then return new; end if;
  select jsonb_agg(case when c ? 'archived' then c else c || jsonb_build_object('archived', to_char(now() at time zone 'Europe/Rome', 'YYYY-MM-DD')) end)
    into lost
    from jsonb_array_elements(old.config -> 'custom') c
    where c ->> 'key' is not null
      and not exists (select 1 from jsonb_array_elements(mine) n where n ->> 'key' = c ->> 'key');
  if lost is not null then new.config := jsonb_set(new.config, '{custom}', mine || lost); end if;
  return new;
end;
$$;
revoke all on function public.keep_checkin_fields() from public, anon, authenticated;
create trigger checkin_settings_keep before update of config on public.checkin_settings
  for each row execute function public.keep_checkin_fields();

create table public.checkin_settings_versions (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  config jsonb not null,
  saved_by uuid references public.profiles (id) on delete set null,
  saved_at timestamptz not null default now()
);
create index checkin_settings_versions_athlete on public.checkin_settings_versions (athlete_id, saved_at desc);
create index checkin_settings_versions_author on public.checkin_settings_versions (saved_by);
alter table public.checkin_settings_versions enable row level security;
-- Le legge chi segue il check-in dell'atleta (e il master). Le scrive solo il trigger qui sotto: nessuno le cambia o cancella.
create policy checkin_settings_versions_read on public.checkin_settings_versions for select to authenticated
  using (athlete_id in (select public.my_athletes('checkin')) or (select public.is_master()));
revoke all on public.checkin_settings_versions from anon, authenticated;
grant select on public.checkin_settings_versions to authenticated;

create or replace function public.log_checkin_settings() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.config is distinct from old.config then
    insert into checkin_settings_versions (athlete_id, config, saved_by) values (new.athlete_id, new.config, new.updated_by);
  end if;
  return null;
end;
$$;
revoke all on function public.log_checkin_settings() from public, anon, authenticated;
create trigger checkin_settings_log after insert or update on public.checkin_settings
  for each row execute function public.log_checkin_settings();

-- Le configurazioni di oggi sono la prima versione di ognuno.
insert into public.checkin_settings_versions (athlete_id, config, saved_by, saved_at)
  select athlete_id, config, updated_by, updated_at from public.checkin_settings;

-- Modelli condivisi con lo studio: li modifica e li toglie solo chi li ha scritti.
alter table public.checkin_templates add column studio_id uuid references public.studios (id) on delete set null;
create index checkin_templates_studio on public.checkin_templates (studio_id) where studio_id is not null;

create or replace function public.my_studios() returns setof uuid
language sql stable security definer rows 5 set search_path = public as $$
  select m.studio_id from studio_members m join profiles p on p.id = m.profile_id
  where m.profile_id = auth.uid() and p.role = 'professional';
$$;
revoke all on function public.my_studios() from public, anon;
grant execute on function public.my_studios() to authenticated;

create policy checkin_templates_studio_read on public.checkin_templates for select to authenticated
  using (studio_id in (select public.my_studios()));
alter policy checkin_templates_own on public.checkin_templates
  with check (professional_id = (select auth.uid()) and (studio_id is null or studio_id in (select public.my_studios())));
