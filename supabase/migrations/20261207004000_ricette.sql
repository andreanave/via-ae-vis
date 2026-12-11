-- Ricette inserite a mano (Nave 7/12): le scrivono il coach (chi segue l'alimentazione) e i suoi atleti.
-- Ogni ricetta appartiene al ricettario di un professionista e porta i "badge" di chi l'ha caricata
-- e, se c'è, di chi l'ha suggerita (nomi copiati al salvataggio: gli atleti non leggono i profili degli altri).
-- Visibilità: chi l'ha scritta, il professionista e il master sempre; gli altri atleti del professionista
-- solo quando il professionista la condivide (le sue ricette nascono condivise, quelle degli atleti no).

-- L'utente segue l'alimentazione con questo professionista (collegamento attivo con il modulo nutrizione).
create or replace function public.follows_nutrition_of(professional uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from care_links l where l.athlete_id = auth.uid() and l.professional_id = professional
    and l.status = 'active' and 'nutrition' = any (l.modules));
$$;
revoke all on function public.follows_nutrition_of(uuid) from public, anon;
grant execute on function public.follows_nutrition_of(uuid) to authenticated;

create table public.recipes (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null references public.profiles (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  author_name text not null default '',
  suggested_by uuid references public.profiles (id) on delete set null,
  suggested_name text,
  shared boolean not null default true,
  title text not null check (char_length(btrim(title)) between 2 and 120),
  cat text not null check (cat in ('colazione', 'spuntino', 'primo', 'secondo', 'unico', 'dolce')),
  minutes int check (minutes is null or minutes between 1 and 600),
  tool text check (tool is null or char_length(tool) <= 80),
  -- [{ name, grams (null = a piacere), role, per100: { kcal, carbs_g, protein_g, fat_g }, food_id }]
  ingredients jsonb not null default '[]' check (jsonb_typeof(ingredients) = 'array' and jsonb_array_length(ingredients) <= 40),
  steps text[] not null default '{}' check (cardinality(steps) <= 30),
  tags text[] not null default '{}' check (cardinality(tags) <= 12),
  source_url text check (source_url is null or source_url ~ '^https://'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index recipes_professional on public.recipes (professional_id);
create index recipes_author on public.recipes (author_id);
alter table public.recipes enable row level security;

-- Nome da badge: il soprannome se c'è, se no il nome.
create or replace function public.badge_name(who uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce(nullif(btrim(nickname), ''), nullif(btrim(full_name), ''), 'Utente') from profiles where id = who;
$$;
revoke all on function public.badge_name(uuid) from public, anon;

-- Regole che le policy non sanno dire: chi scrive è l'autore, i nomi dei badge, chi può condividere,
-- e "suggerita da" solo il professionista o un suo atleta.
create or replace function public.recipes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  is_pro boolean;
begin
  if tg_op = 'INSERT' then
    new.author_id := me;
    new.created_at := now();
    -- Le ricette del professionista nascono condivise, quelle degli atleti restano sue e del coach finché il coach non le condivide.
    if me <> new.professional_id then new.shared := false; end if;
  else
    if new.author_id <> old.author_id or new.professional_id <> old.professional_id or new.created_at <> old.created_at then
      raise exception 'Autore e ricettario di una ricetta non si cambiano';
    end if;
    if new.shared <> old.shared and me <> old.professional_id and not public.is_master() then
      raise exception 'Solo il coach condivide le ricette con gli atleti';
    end if;
  end if;
  new.author_name := coalesce(public.badge_name(new.author_id), '');
  if new.suggested_by is null then
    new.suggested_name := null;
  else
    select new.suggested_by = new.professional_id or exists (select 1 from care_links l where l.athlete_id = new.suggested_by
      and l.professional_id = new.professional_id and l.status = 'active') into is_pro;
    if not is_pro then raise exception 'Chi suggerisce deve essere il coach o un suo atleta'; end if;
    new.suggested_name := public.badge_name(new.suggested_by);
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger recipes_guard before insert or update on public.recipes
  for each row execute function public.recipes_guard();

create policy recipes_select on public.recipes for select to authenticated using (
  public.is_master() or author_id = auth.uid() or professional_id = auth.uid()
  or (shared and public.follows_nutrition_of(professional_id)));
-- Scrive nel ricettario il professionista stesso, oppure un suo atleta seguito per l'alimentazione.
create policy recipes_insert on public.recipes for insert to authenticated with check (
  (professional_id = auth.uid() and exists (select 1 from profiles where id = auth.uid() and role = 'professional'))
  or public.follows_nutrition_of(professional_id));
-- Modifica e cancella chi l'ha scritta o il professionista del ricettario.
create policy recipes_update on public.recipes for update to authenticated
  using (author_id = auth.uid() or professional_id = auth.uid() or public.is_master())
  with check (author_id = auth.uid() or professional_id = auth.uid() or public.is_master());
create policy recipes_delete on public.recipes for delete to authenticated
  using (author_id = auth.uid() or professional_id = auth.uid() or public.is_master());

grant select, delete on public.recipes to authenticated;
grant insert (professional_id, suggested_by, shared, title, cat, minutes, tool, ingredients, steps, tags, source_url) on public.recipes to authenticated;
grant update (suggested_by, shared, title, cat, minutes, tool, ingredients, steps, tags, source_url) on public.recipes to authenticated;
