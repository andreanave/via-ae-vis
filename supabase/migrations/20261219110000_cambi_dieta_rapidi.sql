-- Nave 19/12: le modifiche rapide del coach (integratori, grammi, alternative) attivano subito una nuova versione
-- del piano. Il segno sui grafici dice cosa è cambiato (content.editNote) invece di «Dieta nuova» con il titolo.
create or replace function public.on_nutrition_change_log() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'active' and (tg_op = 'INSERT' or old.status is distinct from 'active') then
    insert into plan_changes (athlete_id, area, kind, ref_id, title, changed_on)
      values (new.athlete_id, 'nutrition', 'new', new.id,
        coalesce(nullif(left(new.content->>'editNote', 120), ''), new.title || ' v' || new.version),
        coalesce(new.valid_from, public.rome_today()))
      on conflict do nothing;
  end if;
  return null;
end;
$$;
revoke execute on function public.on_nutrition_change_log() from public, anon, authenticated;
