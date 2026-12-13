-- Nave 13/12, nutrizione lato coach.
-- 1) Intolleranze oltre al lattosio, da scegliere da un elenco fisso (il lattosio resta nella sua colonna).
alter table public.athlete_diet_notes add column if not exists intolerances text[] not null default '{}'
  check (intolerances <@ array['glutine', 'fruttosio', 'sorbitolo', 'istamina', 'nichel', 'fodmap', 'caffeina', 'alcol']::text[]);
grant update (intolerances) on public.athlete_diet_notes to authenticated;

-- 2) I piani archiviati si possono eliminare (prima solo le bozze). Il piano attivo no: va prima sostituito.
drop policy if exists nutrition_plans_delete on public.nutrition_plans;
create policy nutrition_plans_delete on public.nutrition_plans for delete to authenticated
  using (public.is_professional_of(athlete_id, 'nutrition') and status in ('draft', 'archived'));
