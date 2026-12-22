-- Regole di lavoro di ogni studio e di ogni coach (Nave 21/12): la base dell'app è uguale per tutti (src/lib/practice.js),
-- qui si salvano solo le differenze. Ordine: base → studio → coach. Senza righe vale la base, cioè l'app com'è oggi.
-- settings: { "training": {...}, "nutrition": {...}, "locked": true }.
-- locked (solo studio): valgono le regole dello studio anche per i coach che ne hanno di proprie.
create table public.practice_settings (
  id uuid primary key default gen_random_uuid(),
  studio_id uuid unique references public.studios (id) on delete cascade,
  professional_id uuid unique references public.profiles (id) on delete cascade,
  settings jsonb not null default '{}'::jsonb check (
    jsonb_typeof(settings) = 'object' and pg_column_size(settings) <= 65536
    and coalesce(jsonb_typeof(settings -> 'training'), 'object') = 'object'
    and coalesce(jsonb_typeof(settings -> 'nutrition'), 'object') = 'object'
    and coalesce(jsonb_typeof(settings -> 'locked'), 'boolean') = 'boolean'),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  check (num_nonnulls(studio_id, professional_id) = 1)
);
create index practice_settings_updated_by on public.practice_settings (updated_by);
alter table public.practice_settings enable row level security;

create or replace function public.touch_practice_settings() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end;
$$;
create trigger practice_settings_touch before insert or update on public.practice_settings
  for each row execute function public.touch_practice_settings();
revoke all on function public.touch_practice_settings() from public, anon, authenticated;

-- Le righe le leggono chi le scrive e i professionisti dello studio. Gli atleti passano da practice_for().
create policy practice_settings_read on public.practice_settings for select to authenticated using (
  professional_id = (select auth.uid()) or (select public.is_master())
  or exists (select 1 from public.studio_members m join public.profiles p on p.id = m.profile_id
    where m.studio_id = practice_settings.studio_id and m.profile_id = (select auth.uid()) and p.role = 'professional'));

-- Scrive: il titolare per lo studio, il coach per sé, il master per tutti.
create policy practice_settings_insert on public.practice_settings for insert to authenticated with check (
  (select public.is_master())
  or (studio_id is not null and public.is_studio_owner(studio_id))
  or (professional_id = (select auth.uid()) and exists (
    select 1 from public.profiles p where p.id = (select auth.uid()) and p.role = 'professional')));
create policy practice_settings_update on public.practice_settings for update to authenticated
  using ((select public.is_master()) or (studio_id is not null and public.is_studio_owner(studio_id)) or professional_id = (select auth.uid()))
  with check ((select public.is_master()) or (studio_id is not null and public.is_studio_owner(studio_id)) or professional_id = (select auth.uid()));
create policy practice_settings_delete on public.practice_settings for delete to authenticated
  using ((select public.is_master()) or (studio_id is not null and public.is_studio_owner(studio_id)) or professional_id = (select auth.uid()));
grant select, insert, delete on public.practice_settings to authenticated;
grant update (settings) on public.practice_settings to authenticated;

-- Regole di un professionista: quelle dello studio, poi le sue (voce per voce). Uso interno.
create or replace function public.practice_of(pro uuid, studio uuid default null) returns jsonb
language sql stable security definer set search_path = public as $$
  with s as (select settings from practice_settings where studio_id = coalesce(studio, public.studio_of(pro))),
  c as (select settings from practice_settings where professional_id = pro
    and not coalesce((select (settings ->> 'locked')::boolean from s), false))
  select jsonb_build_object(
    'training', coalesce((select settings -> 'training' from s), '{}'::jsonb) || coalesce((select settings -> 'training' from c), '{}'::jsonb),
    'nutrition', coalesce((select settings -> 'nutrition' from s), '{}'::jsonb) || coalesce((select settings -> 'nutrition' from c), '{}'::jsonb));
$$;
revoke all on function public.practice_of(uuid, uuid) from public, anon, authenticated;

-- Regole da usare nell'app. Professionista: le sue. Atleta: allenamento da chi segue l'allenamento, alimentazione
-- da chi segue l'alimentazione (possono essere due persone, anche di studi diversi). Un altro utente solo il master.
create or replace function public.practice_for(target uuid default null) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  who uuid := coalesce(target, auth.uid());
  t jsonb;
  n jsonb;
begin
  if who is null or (who is distinct from auth.uid() and not public.is_master()) then return '{}'::jsonb; end if;
  if (select role from profiles where id = who) = 'professional' then return public.practice_of(who); end if;
  select public.practice_of(l.professional_id, l.studio_id) -> 'training' into t from care_links l
    where l.athlete_id = who and l.status = 'active' and 'training' = any (l.modules) order by l.started_at, l.id limit 1;
  select public.practice_of(l.professional_id, l.studio_id) -> 'nutrition' into n from care_links l
    where l.athlete_id = who and l.status = 'active' and 'nutrition' = any (l.modules) order by l.started_at, l.id limit 1;
  return jsonb_build_object('training', coalesce(t, '{}'::jsonb), 'nutrition', coalesce(n, '{}'::jsonb));
end;
$$;
revoke all on function public.practice_for(uuid) from public, anon;
grant execute on function public.practice_for(uuid) to authenticated;

-- Metodiche spente e modo delle ripetizioni stavano nelle preferenze personali del coach: passano qui.
insert into public.practice_settings (professional_id, settings)
select id, jsonb_build_object('training', jsonb_strip_nulls(jsonb_build_object(
    'hiddenMethods', coach_prefs -> 'hiddenApproaches', 'repMode', coach_prefs -> 'defaultRepMode')))
from public.profiles
where role = 'professional' and (coach_prefs ? 'hiddenApproaches' or coach_prefs ? 'defaultRepMode');
