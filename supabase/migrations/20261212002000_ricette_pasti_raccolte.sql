-- Ricette, giro del 12/12 (Nave):
-- 1) una ricetta può andare bene per più pasti (i pancake a colazione e come spuntino): colonna meals;
-- 2) categorie suggerite dal coach (raccolte: "Pre-gara", "Svuota frigo"...), sue, lette dai suoi atleti;
-- 3) l'atleta propone una sua ricetta al coach, che la approva e la mette nel ricettario dello studio
--    (approvare = condividere con gli altri atleti, con il nome di chi l'ha scritta sopra).

alter table public.recipes add column if not exists meals text[] not null default '{}'
  check (meals <@ array['colazione', 'spuntino', 'pranzo', 'cena']::text[]);
alter table public.recipes add column if not exists proposed boolean not null default false;

-- Ingredienti: nel jsonb ogni alimento può avere core: true (cuore della ricetta, resta in proporzione).
-- Nessuna colonna nuova: lo legge l'app (src/lib/recipeBook/fit.js).

-- Pasti di partenza per le ricette già salvate, dal tipo di piatto.
update public.recipes set meals = case cat
  when 'colazione' then array['colazione']
  when 'spuntino' then array['spuntino']
  when 'dolce' then array['spuntino', 'colazione']
  else array['pranzo', 'cena'] end
where meals = '{}';

create table public.recipe_collections (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  position int not null default 0,
  created_at timestamptz not null default now(),
  unique (professional_id, name)
);
alter table public.recipe_collections enable row level security;

create policy recipe_collections_read on public.recipe_collections for select to authenticated using (
  professional_id = auth.uid() or public.is_master() or public.follows_nutrition_of(professional_id));
create policy recipe_collections_write on public.recipe_collections for all to authenticated
  using (professional_id = auth.uid())
  with check (professional_id = auth.uid() and exists (select 1 from public.profiles where id = auth.uid() and role = 'professional'));
grant select, insert, update, delete on public.recipe_collections to authenticated;

alter table public.recipes add column if not exists collection_id uuid references public.recipe_collections (id) on delete set null;
create index if not exists recipes_collection on public.recipes (collection_id);

-- Regole aggiunte al guardiano delle ricette:
-- la raccolta deve essere del coach di quel ricettario; proporre lo fa solo l'autore (atleta);
-- quando il coach condivide, la proposta è chiusa. Il resto è come nella migrazione 20261207004000.
create or replace function public.recipes_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  me uuid := auth.uid();
  is_pro boolean;
begin
  if tg_op = 'INSERT' then
    new.author_id := me;
    new.created_at := now();
    if me <> new.professional_id then new.shared := false; end if;
    if me = new.professional_id then new.proposed := false; end if;
  else
    if new.author_id <> old.author_id or new.professional_id <> old.professional_id or new.created_at <> old.created_at then
      raise exception 'Autore e ricettario di una ricetta non si cambiano';
    end if;
    if new.shared <> old.shared and me <> old.professional_id and not public.is_master() then
      raise exception 'Solo il coach condivide le ricette con gli atleti';
    end if;
    if new.proposed and not old.proposed and me <> old.author_id then
      raise exception 'Solo chi ha scritto la ricetta la propone al coach';
    end if;
  end if;
  if new.shared then new.proposed := false; end if;
  if new.collection_id is not null and (select professional_id from recipe_collections where id = new.collection_id) is distinct from new.professional_id then
    raise exception 'recipe_collection_not_yours';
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

grant insert (meals, proposed, collection_id) on public.recipes to authenticated;
grant update (meals, proposed, collection_id) on public.recipes to authenticated;
