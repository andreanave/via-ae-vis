-- Assistente cucina dell'atleta: rese crudo/cotto pesate, meal prep e lista della spesa.
-- Scrive solo l'atleta; chi lo segue per l'alimentazione e il master leggono.

-- ---------------------------------------------------------------- Rese pesate dall'atleta
-- food_key: nome normalizzato (src/lib/kitchen/yields.js foodKey). factor = peso cotto / peso crudo.
create table public.food_yields (
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  food_key text not null check (length(food_key) between 1 and 120),
  method text not null check (method in ('bollito', 'padella', 'piastra', 'forno', 'vapore')),
  factor numeric(6, 3) not null check (factor between 0.2 and 5),
  samples int not null default 1 check (samples > 0),
  last_raw numeric(8, 1) check (last_raw > 0),
  last_cooked numeric(8, 1) check (last_cooked > 0),
  updated_at timestamptz not null default now(),
  primary key (athlete_id, food_key, method)
);
alter table public.food_yields enable row level security;

-- ---------------------------------------------------------------- Meal prep
-- items: [{ key, foodKey, name, method, factor, rawTotal, cookedTotal, fridgeDays, portions: [{ day, mealKey, mealName, raw }] }]
create table public.meal_preps (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'Meal prep' check (char_length(title) <= 120),
  start_day date not null,
  days int not null check (days between 1 and 7),
  cooked_on date not null default current_date,
  meals text[] not null default '{}',
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array'),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index meal_preps_athlete on public.meal_preps (athlete_id, start_day desc);
alter table public.meal_preps enable row level security;

-- ---------------------------------------------------------------- Lista della spesa
-- items: [{ id, name, qty, unit, size, aisle, text, checked, manual }]
create table public.shopping_lists (
  id uuid primary key default gen_random_uuid(),
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  start_day date not null,
  days int not null check (days between 1 and 14),
  skip_meals text[] not null default '{}',
  items jsonb not null default '[]' check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 400),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index shopping_lists_athlete on public.shopping_lists (athlete_id, created_at desc);
alter table public.shopping_lists enable row level security;

-- ---------------------------------------------------------------- Permessi (stessa regola per le tre tabelle)
do $$
declare t text;
begin
  foreach t in array array['food_yields', 'meal_preps', 'shopping_lists'] loop
    execute format($f$create policy %1$s_read on public.%1$s for select to authenticated
      using (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'nutrition') or public.is_master())$f$, t);
    execute format($f$create policy %1$s_insert on public.%1$s for insert to authenticated
      with check (athlete_id = auth.uid())$f$, t);
    execute format($f$create policy %1$s_update on public.%1$s for update to authenticated
      using (athlete_id = auth.uid()) with check (athlete_id = auth.uid())$f$, t);
    execute format($f$create policy %1$s_delete on public.%1$s for delete to authenticated
      using (athlete_id = auth.uid())$f$, t);
    execute format('grant select, insert, delete on public.%s to authenticated', t);
  end loop;
end;
$$;
-- Update solo sulle colonne di contenuto: l'atleta non può spostare una riga su un altro profilo.
grant update (factor, samples, last_raw, last_cooked, updated_at) on public.food_yields to authenticated;
grant update (title, start_day, days, cooked_on, meals, items, status, updated_at) on public.meal_preps to authenticated;
grant update (start_day, days, skip_meals, items, updated_at) on public.shopping_lists to authenticated;
