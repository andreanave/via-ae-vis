-- Diario delle cotture (5/12, richiesta di Nave): l'atleta registra quanto pesava l'alimento da crudo e da cotto,
-- quando l'ha cucinato, quante porzioni ha fatto e le sue note. Nessuna stima: solo pesi pesati.
create table public.cooking_logs (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  food_name text not null check (char_length(food_name) between 1 and 120),
  raw_g numeric(8, 1) not null check (raw_g > 0 and raw_g <= 20000),
  cooked_g numeric(8, 1) not null check (cooked_g > 0 and cooked_g <= 40000),
  cooked_on date not null default current_date,
  portions smallint not null default 1 check (portions between 1 and 50),
  method text check (method is null or char_length(method) <= 40),
  notes text not null default '' check (char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index cooking_logs_athlete_idx on public.cooking_logs (athlete_id, cooked_on desc);
alter table public.cooking_logs enable row level security;

create policy cooking_logs_read on public.cooking_logs for select to authenticated
  using (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'nutrition') or public.is_master());
create policy cooking_logs_insert on public.cooking_logs for insert to authenticated
  with check (athlete_id = auth.uid());
create policy cooking_logs_update on public.cooking_logs for update to authenticated
  using (athlete_id = auth.uid()) with check (athlete_id = auth.uid());
create policy cooking_logs_delete on public.cooking_logs for delete to authenticated
  using (athlete_id = auth.uid());
grant select, insert, delete on public.cooking_logs to authenticated;
grant update (food_name, raw_g, cooked_g, cooked_on, portions, method, notes, updated_at) on public.cooking_logs to authenticated;
