-- Allenamento (vocali del 30/11 e del 4/12):
-- 1. una nota per esercizio nella seduta registrata (non più per singola serie), salvata con la seduta;
-- 2. le regolazioni dei macchinari, per atleta ed esercizio, che restano da una seduta all'altra;
-- 3. quante serie di riscaldamento calcolare dal carico allenante, scelto dal coach per esercizio.

-- 1. Note per esercizio: { session_exercise_id: "testo" }. Viaggia con la riga della seduta (anche offline).
alter table public.workout_logs add column exercise_notes jsonb not null default '{}'::jsonb
  check (jsonb_typeof(exercise_notes) = 'object');

-- 3. Serie di riscaldamento calcolate in app (0 = nessuna).
alter table public.session_exercises add column warmup_sets int not null default 0
  check (warmup_sets between 0 and 5);

-- 2. Regolazioni dei macchinari. exercise_key = id dell'esercizio di libreria, oppure il nome in minuscolo.
create table public.machine_settings (
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  exercise_key text not null check (length(exercise_key) between 1 and 200),
  exercise_name text not null default '',
  body text not null default '' check (length(body) <= 1000),
  updated_by uuid not null default auth.uid() references public.profiles (id),
  updated_at timestamptz not null default now(),
  primary key (athlete_id, exercise_key)
);
alter table public.machine_settings enable row level security;

-- Le legge chi vede l'allenamento dell'atleta; le scrivono l'atleta e il suo coach dell'allenamento.
create policy machine_settings_read on public.machine_settings for select to authenticated
  using (public.can_read_training(athlete_id));
create policy machine_settings_insert on public.machine_settings for insert to authenticated
  with check ((athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'training')) and updated_by = auth.uid());
create policy machine_settings_update on public.machine_settings for update to authenticated
  using (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'training'))
  with check ((athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'training')) and updated_by = auth.uid());
create policy machine_settings_delete on public.machine_settings for delete to authenticated
  using (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'training'));

grant select, insert, update, delete on public.machine_settings to authenticated;
