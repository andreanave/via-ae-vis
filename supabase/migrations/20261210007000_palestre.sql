-- Palestra di ogni atleta (Nave 10/12). Ogni atleta si allena sempre nella stessa palestra: il coach la abbina
-- all'atleta e segna, esercizio per esercizio del suo catalogo, cosa c'è e cosa no (un hack squat non c'è dappertutto).
-- Quando scrive la scheda vede subito se un esercizio si può fare dove si allena l'atleta e può nascondere quelli che mancano.
-- Niente profili di macchinario separati: la disponibilità sta sull'esercizio del catalogo.

-- Palestre del coach (sue, come il catalogo esercizi).
create table public.gyms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  city text,
  created_at timestamptz not null default now(),
  unique (owner_id, name)
);

-- Cosa c'è in ciascuna palestra: true = c'è, false = non c'è; nessuna riga = non ancora segnato.
create table public.gym_exercises (
  gym_id uuid not null references public.gyms (id) on delete cascade,
  exercise_id uuid not null references public.exercises (id) on delete cascade,
  available boolean not null,
  updated_at timestamptz not null default now(),
  primary key (gym_id, exercise_id)
);
create index gym_exercises_exercise on public.gym_exercises (exercise_id);

-- Palestra dell'atleta: sta sul collegamento con il coach (la scrive il coach, come il gruppo Telegram).
alter table public.care_links add column gym_id uuid references public.gyms (id) on delete set null;

create or replace function public.gym_owner(gym uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select owner_id from gyms where id = gym;
$$;
grant execute on function public.gym_owner(uuid) to authenticated;

-- Il collegamento può puntare solo a una palestra del professionista di quel collegamento.
create or replace function public.care_links_gym_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.gym_id is not null and (select owner_id from gyms where id = new.gym_id) is distinct from new.professional_id then
    raise exception 'gym_not_yours';
  end if;
  return new;
end;
$$;
create trigger care_links_gym_guard before insert or update of gym_id on public.care_links
  for each row execute function public.care_links_gym_guard();

alter table public.gyms enable row level security;
alter table public.gym_exercises enable row level security;

-- Palestre: le gestisce il coach che le ha create, il master le legge. L'atleta legge solo la sua (per il nome).
create policy gyms_read on public.gyms for select to authenticated
  using (owner_id = auth.uid() or public.is_master() or exists (
    select 1 from public.care_links l where l.gym_id = gyms.id and l.athlete_id = auth.uid() and l.status = 'active'));
create policy gyms_write on public.gyms for all to authenticated
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and (select role from public.profiles where id = auth.uid()) = 'professional');

-- Disponibilità: solo il coach della palestra, e solo per esercizi del suo catalogo.
create policy gym_exercises_read on public.gym_exercises for select to authenticated
  using (public.gym_owner(gym_id) = auth.uid() or public.is_master());
create policy gym_exercises_write on public.gym_exercises for all to authenticated
  using (public.gym_owner(gym_id) = auth.uid())
  with check (public.gym_owner(gym_id) = auth.uid()
    and exists (select 1 from public.exercises e where e.id = exercise_id and e.owner_id = auth.uid()));

grant select, insert, update, delete on public.gyms, public.gym_exercises to authenticated;

-- Nave Test (nave@test.it) si allena al RS Fitness Club Vercelli, dove c'è l'hack squat.
-- La palestra è del suo coach (Dott. Ruggero, rugge@test.it); gli esercizi della sua scheda attiva ci sono di sicuro.
-- Se gli account non esistono (test, altri ambienti) non fa nulla.
do $$
declare
  coach uuid := (select id from auth.users where email = 'rugge@test.it');
  athlete uuid := (select id from auth.users where email = 'nave@test.it');
  gym uuid;
  hack uuid;
begin
  if coach is null or athlete is null then return; end if;
  insert into public.gyms (owner_id, name, city) values (coach, 'RS Fitness Club', 'Vercelli')
    on conflict (owner_id, name) do update set city = excluded.city returning id into gym;
  update public.care_links set gym_id = gym where athlete_id = athlete and professional_id = coach;

  select id into hack from public.exercises where owner_id = coach and name ~* '^hack' limit 1;
  if hack is null then
    insert into public.exercises (owner_id, name, muscle_group, equipment, instructions)
    values (coach, 'Hack squat', 'Quadricipiti', 'Macchina',
      'Schiena e bacino appoggiati, piedi a larghezza spalle a metà pedana. Scendi controllato fin dove tieni il bacino fermo, spingi con tutto il piede.')
    returning id into hack;
  end if;

  insert into public.gym_exercises (gym_id, exercise_id, available)
  select gym, hack, true
  union
  select distinct gym, se.exercise_id, true
  from public.programs p
  join public.program_sessions s on s.program_id = p.id
  join public.session_exercises se on se.session_id = s.id
  where p.athlete_id = athlete and p.status = 'active' and se.exercise_id is not null
  on conflict (gym_id, exercise_id) do nothing;
end $$;
