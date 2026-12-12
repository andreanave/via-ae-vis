-- Quinto giro di Nave (11/12).
-- 1. Nota del coach su un cambio di scheda o di dieta: il coach la scrive sul segno del cambio (plan_changes),
--    l'atleta la legge aprendo il piano nuovo e la segna come letta.
-- 2. Note private del coach divise per data, come una cartella dell'atleta (la nota generale resta in coach_notes).

-- ---------------------------------------------------------------- 1. Nota sul cambio
alter table public.plan_changes add column if not exists note text not null default ''
  check (length(note) <= 2000);
alter table public.plan_changes add column if not exists note_at timestamptz;
alter table public.plan_changes add column if not exists note_seen_at timestamptz;

-- Il coach scrive (o toglie, con testo vuoto) la nota sull'ultimo cambio di quella scheda o dieta.
-- Restituisce l'id del cambio; null se la scheda o dieta non è mai stata attiva.
create or replace function public.note_plan_change(ref uuid, body text) returns uuid
language plpgsql security definer set search_path = public as $$
declare c plan_changes%rowtype; clean text := trim(coalesce(body, ''));
begin
  select * into c from plan_changes where ref_id = ref order by changed_on desc, created_at desc limit 1;
  if c.id is null then return null; end if;
  if not public.is_professional_of(c.athlete_id, c.area) then raise exception 'forbidden'; end if;
  if length(clean) > 2000 then raise exception 'La nota è troppo lunga.'; end if;
  update plan_changes set note = clean, note_at = case when clean = '' then null else now() end,
    -- Una nota nuova o cambiata torna da leggere.
    note_seen_at = case when clean = note then note_seen_at else null end
    where id = c.id;
  return c.id;
end;
$$;
revoke all on function public.note_plan_change(uuid, text) from public, anon;
grant execute on function public.note_plan_change(uuid, text) to authenticated;

-- L'atleta segna come letta la nota di un suo cambio.
create or replace function public.seen_plan_change(change uuid) returns void
language sql security definer set search_path = public as $$
  update plan_changes set note_seen_at = now() where id = change and athlete_id = auth.uid() and note <> '';
$$;
revoke all on function public.seen_plan_change(uuid) from public, anon;
grant execute on function public.seen_plan_change(uuid) to authenticated;

-- ---------------------------------------------------------------- 2. Note private datate
create table public.coach_note_entries (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  professional_id uuid not null references public.profiles (id) on delete cascade,
  noted_on date not null default current_date,
  body text not null check (length(trim(body)) > 0 and length(body) <= 4000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index coach_note_entries_by on public.coach_note_entries (professional_id, athlete_id, noted_on desc);
create index coach_note_entries_athlete on public.coach_note_entries (athlete_id);
alter table public.coach_note_entries enable row level security;
-- Solo il coach che le scrive, e solo per atleti che segue; il master legge (assistenza). L'atleta mai.
create policy coach_note_entries_own on public.coach_note_entries for all to authenticated
  using (professional_id = auth.uid() and public.is_professional_of(athlete_id))
  with check (professional_id = auth.uid() and public.is_professional_of(athlete_id));
create policy coach_note_entries_master on public.coach_note_entries for select to authenticated using (public.is_master());
grant select, insert, update, delete on public.coach_note_entries to authenticated;
