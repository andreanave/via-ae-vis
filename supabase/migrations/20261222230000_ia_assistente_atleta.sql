-- Nave 22/12: «la trascrizione vocale non è necessaria in chat, piuttosto l'atleta abbia un pulsante per chiedere all'IA».
--   ask   = domande a parole, ora per tutti: il coach sui suoi atleti, l'atleta su piano, alimenti, dati e allenamenti suoi.
--           Al fornitore va solo la domanda: le risposte le prepara l'app con i dati che la persona può già leggere.
--   voice = trascrizione dei vocali, spenta per tutti. Colonna e storico dei consumi restano, niente si cancella.
create or replace function public.ai_access_default() returns trigger
language plpgsql security definer set search_path = public as $$
declare pro boolean := new.role = 'professional';
begin
  if tg_op = 'UPDATE' and new.role is not distinct from old.role then return new; end if;
  insert into ai_access (athlete_id, meal_text, meal_photo, label, recipe, voice, program, ask, summary, enabled_by)
  values (new.id, not pro, not pro, true, true, false, pro, true, pro, null)
  on conflict (athlete_id) do update set program = pro, summary = pro, updated_at = now();
  return new;
end;
$$;
revoke execute on function public.ai_access_default() from public, anon, authenticated;

update public.ai_access set ask = true, voice = false, updated_at = now() where not ask or voice;
