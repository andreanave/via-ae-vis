-- Alternative condivise fra atleta e nutrizionista (prove iPhone 5/12 sera): un alimento del catalogo (anche appena
-- scansionato) legato come alternativa a un alimento del piano, es. "farina d'avena" per "fiocchi d'avena".
-- Le proposte poi compaiono per prime quando l'atleta cambia quell'alimento.
create table public.food_alternatives (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  plan_food text not null check (char_length(plan_food) between 1 and 120),
  food_id uuid not null references public.foods (id) on delete cascade,
  note text not null default '' check (char_length(note) <= 300),
  created_by uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (athlete_id, plan_food, food_id)
);
create index food_alternatives_athlete_idx on public.food_alternatives (athlete_id, plan_food);
alter table public.food_alternatives enable row level security;

create policy food_alternatives_read on public.food_alternatives for select to authenticated
  using (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'nutrition') or public.is_master());
create policy food_alternatives_insert on public.food_alternatives for insert to authenticated
  with check (created_by = auth.uid() and (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'nutrition')));
create policy food_alternatives_delete on public.food_alternatives for delete to authenticated
  using (athlete_id = auth.uid() or created_by = auth.uid());
grant select, insert, delete on public.food_alternatives to authenticated;
