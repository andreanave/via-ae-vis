-- Nave 11/12: l'atleta può correggere i giorni di allenamento della sua scheda attiva (se il coach li ha messi
-- sbagliati). Solo i giorni: il resto della scheda resta del coach. Il coach lo sa da un post nella chat.
create or replace function public.set_my_training_weekdays(program uuid, days int[]) returns void
language plpgsql security definer set search_path = public as $$
begin
  if days is null or cardinality(days) = 0 or not (days <@ array[0, 1, 2, 3, 4, 5, 6]) then
    raise exception 'invalid days';
  end if;
  update programs set training_weekdays = (select array_agg(distinct d order by d) from unnest(days) d), updated_at = now()
    where id = program and athlete_id = auth.uid() and status = 'active';
  if not found then raise exception 'forbidden'; end if;
end;
$$;
revoke all on function public.set_my_training_weekdays(uuid, int[]) from public, anon;
grant execute on function public.set_my_training_weekdays(uuid, int[]) to authenticated;
