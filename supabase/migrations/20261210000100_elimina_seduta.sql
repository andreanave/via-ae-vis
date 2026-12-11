-- Eliminare una seduta registrata (Nave 10/12): l'atleta le sue, il coach dell'allenamento quelle dei suoi atleti.
-- Le serie se ne vanno con la seduta (on delete cascade). Una seduta eliminata resta segnata in deleted_workouts:
-- se un telefono la reinvia dalla sua coda (era offline, o la teneva ancora da inviare) il server la ignora
-- senza errore, così la coda non si blocca e la seduta non ricompare.

create table public.deleted_workouts (
  id uuid primary key,
  athlete_id uuid not null,
  deleted_by uuid,
  deleted_at timestamptz not null default now()
);
alter table public.deleted_workouts enable row level security;
create policy deleted_workouts_read on public.deleted_workouts for select to authenticated
  using (public.can_read_training(athlete_id));
grant select on public.deleted_workouts to authenticated;

create policy workouts_delete on public.workout_logs for delete to authenticated
  using (athlete_id = auth.uid() or public.is_professional_of(athlete_id, 'training'));
grant delete on public.workout_logs to authenticated;

create or replace function public.remember_deleted_workout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into deleted_workouts (id, athlete_id, deleted_by) values (old.id, old.athlete_id, auth.uid())
    on conflict (id) do nothing;
  return old;
end;
$$;
create trigger workout_logs_remember_deleted after delete on public.workout_logs
  for each row execute function public.remember_deleted_workout();

-- Reinvio di una seduta eliminata, o di sue serie: la riga viene scartata (nessuna modifica, nessun errore).
create or replace function public.skip_deleted_workout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from deleted_workouts where id = new.id) then return null; end if;
  return new;
end;
$$;
create or replace function public.skip_sets_of_deleted_workout() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if exists (select 1 from deleted_workouts where id = new.workout_id) then return null; end if;
  return new;
end;
$$;
create trigger workout_logs_skip_deleted before insert on public.workout_logs
  for each row execute function public.skip_deleted_workout();
create trigger set_logs_skip_deleted before insert on public.set_logs
  for each row execute function public.skip_sets_of_deleted_workout();

revoke execute on function public.remember_deleted_workout(), public.skip_deleted_workout(),
  public.skip_sets_of_deleted_workout() from public, anon, authenticated;
