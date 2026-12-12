-- Da quanto la scheda non cambia esercizi (Nave 11/12): il coach vede per ogni atleta da quante settimane è attivo
-- lo stesso piano alimentare (si calcola da valid_from/activated_at, niente colonne nuove) e da quanto la scheda
-- attiva non cambia esercizi. Conta solo un esercizio aggiunto, tolto, sostituito o spostato in un'altra seduta,
-- e una seduta tolta: serie, ripetizioni, carichi, note e ordine no. Nessuna tabella nuova: valgono le regole di programs.
alter table public.programs add column if not exists exercises_changed_at timestamptz;
comment on column public.programs.exercises_changed_at is 'Ultima volta che la scheda ha cambiato esercizi (aggiunti, tolti, sostituiti).';

-- Schede già esistenti: dall'inizio della scheda (o dalla creazione se l'inizio è nel futuro).
update public.programs
  set exercises_changed_at = case when starts_on <= current_date then starts_on::timestamptz else created_at end
  where exercises_changed_at is null;
alter table public.programs alter column exercises_changed_at set default now();

-- Gli esercizi di una scheda come elenco confrontabile (catalogo o nome, seduta per nome).
create or replace function public.program_exercise_keys(program uuid) returns text[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(k order by k), '{}') from (
    select lower(trim(s.name)) || '|' || coalesce(e.exercise_id::text, lower(trim(e.name))) as k
    from program_sessions s join session_exercises e on e.session_id = s.id
    where s.program_id = program
  ) x;
$$;
revoke all on function public.program_exercise_keys(uuid) from public, anon, authenticated;

create or replace function public.on_session_exercise_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if tg_op = 'UPDATE' then
    if new.session_id is not distinct from old.session_id
       and coalesce(new.exercise_id::text, lower(trim(new.name))) is not distinct from coalesce(old.exercise_id::text, lower(trim(old.name))) then
      return null;
    end if;
    update programs set exercises_changed_at = now()
      where id in (select program_id from program_sessions where id in (new.session_id, old.session_id));
    return null;
  end if;
  sid := case when tg_op = 'DELETE' then old.session_id else new.session_id end;
  -- Se la seduta (o la scheda) è già stata cancellata non trova niente: ci pensa il trigger delle sedute.
  update programs set exercises_changed_at = now() where id = (select program_id from program_sessions where id = sid);
  return null;
end;
$$;
create trigger session_exercises_changed after insert or update or delete on public.session_exercises
  for each row execute function public.on_session_exercise_change();

create or replace function public.on_program_session_gone() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  update programs set exercises_changed_at = now() where id = old.program_id;
  return null;
end;
$$;
create trigger program_sessions_gone after delete on public.program_sessions
  for each row execute function public.on_program_session_gone();

revoke execute on function public.on_session_exercise_change(), public.on_program_session_gone() from public, anon, authenticated;

-- Attivare una scheda conta come cambio, tranne quando ha gli stessi esercizi della precedente (una copia
-- riattivata così com'è): allora resta la data della precedente.
create or replace function public.activate_program(program uuid) returns void
language plpgsql security definer set search_path = public as $$
declare a uuid; prev_id uuid; prev_at timestamptz;
begin
  select athlete_id into a from programs where id = program;
  if a is null or not public.is_professional_of(a, 'training') then raise exception 'forbidden'; end if;
  select id, exercises_changed_at into prev_id, prev_at from programs where athlete_id = a and status = 'active' and id <> program;
  update programs set status = 'archived', updated_at = now() where athlete_id = a and status = 'active' and id <> program;
  update programs set status = 'active', updated_at = now(),
    exercises_changed_at = case
      when prev_id is not null and public.program_exercise_keys(prev_id) = public.program_exercise_keys(program) then prev_at
      when status = 'active' then exercises_changed_at
      else now() end
    where id = program;
end;
$$;
revoke all on function public.activate_program(uuid) from public, anon;
grant execute on function public.activate_program(uuid) to authenticated;
