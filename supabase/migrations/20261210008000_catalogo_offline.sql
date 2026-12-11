-- Catalogo alimenti anche offline (Nave 10/12): il telefono tiene una copia leggera del catalogo
-- e ogni tanto scarica solo le voci aggiunte o cambiate dall'ultima volta.
-- foods.updated_at si muove a ogni modifica della voce: nuova versione dei valori (current_version_id),
-- accorpamento (merged_into), verifica, sinonimi. Le voci accorpate tornano anche loro, così il telefono le toglie.

alter table public.foods add column if not exists updated_at timestamptz not null default now();
create index if not exists foods_updated on public.foods (updated_at, id);

create or replace function public.foods_touch() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  return new;
end $$;
drop trigger if exists foods_touch on public.foods;
create trigger foods_touch before update on public.foods
  for each row execute function public.foods_touch();

-- Pagine di voci cambiate dopo (since, after_id), in ordine. Stessa visibilità della tabella (security invoker).
create or replace function public.catalog_changes(since timestamptz default '-infinity', after_id uuid default null, max_rows int default 1000)
returns table (
  id uuid, kind text, name text, brand text, variant text, category text, state text, basis text,
  barcode text, source text, status text, merged_into uuid, search_text text,
  unit_weight_g numeric, portion_g numeric, portion_label text, updated_at timestamptz,
  version_id uuid, kcal numeric, protein_g numeric, carbs_g numeric, fat_g numeric
)
language sql stable security invoker set search_path = public as $$
  select f.id, f.kind, f.name, f.brand, f.variant, f.category, f.state, f.basis,
         f.barcode, f.source, f.status, f.merged_into, f.search_text,
         f.unit_weight_g, f.portion_g, f.portion_label, f.updated_at,
         v.id, v.kcal, v.protein_g, v.carbs_g, v.fat_g
  from public.foods f
  left join public.food_versions v on v.id = f.current_version_id
  where (f.updated_at, f.id) > (coalesce(since, '-infinity'), coalesce(after_id, '00000000-0000-0000-0000-000000000000'::uuid))
  order by f.updated_at, f.id
  limit least(greatest(coalesce(max_rows, 1000), 1), 1000);
$$;

revoke execute on function public.catalog_changes(timestamptz, uuid, int) from public, anon;
grant execute on function public.catalog_changes(timestamptz, uuid, int) to authenticated;
revoke execute on function public.foods_touch() from public, anon, authenticated;
