-- Ottavo giro di Nave (11/12): in cima alla scheda dell'atleta il coach vede cosa è successo dall'ultima volta
-- che l'ha aperta (record, peso, note, sedute saltate). Qui si ricorda quando l'ha aperta, su ogni dispositivo.
create table public.coach_visits (
  professional_id uuid not null references public.profiles (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  visited_at timestamptz not null default now(),
  primary key (professional_id, athlete_id)
);
create index coach_visits_athlete on public.coach_visits (athlete_id);
alter table public.coach_visits enable row level security;
-- Solo il professionista per sé e per gli atleti che segue; il master legge. L'atleta non le vede.
create policy coach_visits_own on public.coach_visits for all to authenticated
  using (professional_id = auth.uid() and public.is_professional_of(athlete_id))
  with check (professional_id = auth.uid() and public.is_professional_of(athlete_id));
create policy coach_visits_master on public.coach_visits for select to authenticated using (public.is_master());
grant select, insert, update on public.coach_visits to authenticated;
