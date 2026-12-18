-- Nave 19/12.
-- 1) Segni del coach sugli storici di allenamento: un colore della sua legenda (aumento, riduzione, tecnica,
--    dolore, macchinario diverso, variabile cambiata, scarico…) e una nota che si legge passandoci sopra.
--    Di solito li vede solo il coach; può scegliere di farli vedere all'atleta.
create table public.coach_marks (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  -- Cosa è segnato: «set:<id serie>», «ex:<id seduta>:<esercizio>» o «workout:<id seduta>».
  target text not null check (target ~ '^(set|ex|workout):[A-Za-z0-9:_-]{1,200}$'),
  color text not null default '' check (char_length(color) <= 40),
  note text not null default '' check (char_length(note) <= 1000),
  shared boolean not null default false,
  updated_at timestamptz not null default now(),
  unique (coach_id, target)
);
create index coach_marks_by_athlete on public.coach_marks (athlete_id);
alter table public.coach_marks enable row level security;

create policy coach_marks_coach on public.coach_marks for all to authenticated
  using (coach_id = auth.uid() and public.is_professional_of(athlete_id, 'training'))
  with check (coach_id = auth.uid() and public.is_professional_of(athlete_id, 'training'));
create policy coach_marks_athlete on public.coach_marks for select to authenticated
  using (athlete_id = auth.uid() and shared);
create policy coach_marks_master on public.coach_marks for select to authenticated using (public.is_master());
grant select, insert, update, delete on public.coach_marks to authenticated;

-- 2) Allenamento bonus: nei giorni di riposo l'atleta può allenarsi scrivendo da sé esercizi, serie e ripetizioni.
--    Resta una seduta a parte: non conta come seduta della scheda e i suoi carichi non entrano nelle proposte
--    e nello storico della scheda ufficiale.
alter table public.workout_logs add column bonus boolean not null default false;
