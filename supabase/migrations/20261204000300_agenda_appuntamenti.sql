-- Agenda del coach (Consegna 2/12): appuntamenti con promemoria, condivisibili con l'atleta, anche ricorrenti.
-- Un'occorrenza di una serie si sposta o si annulla con una riga "eccezione" (series_id + original_start):
-- le altre occorrenze restano come sono. Gli avvisi all'atleta e i promemoria li crea il database.

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  professional_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  athlete_id uuid references public.profiles (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  starts_at timestamptz not null,
  duration_min int not null default 30 check (duration_min between 5 and 720),
  remind_min int check (remind_min is null or remind_min between 0 and 10080),
  shared boolean not null default false,
  notes text not null default '' check (length(notes) <= 2000),
  repeat text check (repeat is null or repeat in ('weekly', 'biweekly', 'monthly')),
  repeat_until date,
  series_id uuid references public.appointments (id) on delete cascade,
  original_start timestamptz,
  status text not null default 'scheduled' check (status in ('scheduled', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not shared or athlete_id is not null),
  check ((series_id is null) = (original_start is null)),
  check (series_id is null or repeat is null)
);
create index appointments_pro on public.appointments (professional_id, starts_at);
create index appointments_athlete on public.appointments (athlete_id, starts_at) where shared;
create unique index appointments_one_exception on public.appointments (series_id, original_start) where series_id is not null;
alter table public.appointments enable row level security;

create policy appointments_pro on public.appointments for all to authenticated
  using (professional_id = auth.uid())
  with check (professional_id = auth.uid() and (athlete_id is null or public.is_professional_of(athlete_id)));
create policy appointments_athlete_read on public.appointments for select to authenticated
  using ((athlete_id = auth.uid() and shared) or public.is_master());
grant select, insert, update, delete on public.appointments to authenticated;

-- ---------------------------------------------------------------- Avvisi e promemoria
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check
  check (kind in ('message', 'weekly_confirmed', 'checkin_comment', 'program_active', 'meal_note', 'appointment'));

create or replace function public.appointment_when(t timestamptz) returns text
language sql immutable set search_path = public as $$
  select to_char(t at time zone 'Europe/Rome', 'DD/MM "alle" HH24:MI');
$$;

-- Toglie i promemoria futuri di un appuntamento (riconosciuti dal link).
create or replace function public.appointment_clear_reminders(appt uuid) returns void
language sql security definer set search_path = public as $$
  delete from notifications where kind = 'appointment' and link = '/agenda?a=' || appt and created_at > now();
  delete from notifications where kind = 'appointment' and link = '/?a=' || appt and created_at > now();
$$;

-- Promemoria con anticipo: una notifica "futura" che compare all'ora giusta (come i messaggi programmati).
-- Solo per appuntamenti singoli o eccezioni; per le serie vale l'avviso in agenda.
create or replace function public.appointment_set_reminders(a appointments) returns void
language plpgsql security definer set search_path = public as $$
begin
  if a.remind_min is null or a.repeat is not null or a.status <> 'scheduled' then return; end if;
  if a.starts_at - make_interval(mins => a.remind_min) <= now() then return; end if;
  insert into notifications (recipient_id, kind, title, body, link, created_at)
    values (a.professional_id, 'appointment', 'Promemoria: ' || a.title, public.appointment_when(a.starts_at), '/agenda?a=' || a.id,
      a.starts_at - make_interval(mins => a.remind_min));
  if a.shared then
    insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (a.athlete_id, 'appointment', 'Promemoria: ' || a.title, public.appointment_when(a.starts_at), '/?a=' || a.id,
        a.starts_at - make_interval(mins => a.remind_min));
  end if;
end;
$$;

create or replace function public.on_appointment() returns trigger
language plpgsql security definer set search_path = public as $$
declare msg text;
begin
  if tg_op = 'DELETE' then
    perform public.appointment_clear_reminders(old.id);
    if old.shared and old.status = 'scheduled' and old.starts_at > now() then
      perform public.notify(old.athlete_id, 'appointment', 'Appuntamento annullato', old.title || ' · ' || public.appointment_when(old.starts_at), '/');
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then perform public.appointment_clear_reminders(new.id); end if;
  perform public.appointment_set_reminders(new);

  if not new.shared then return new; end if;
  if tg_op = 'INSERT' then
    msg := case
      when new.series_id is not null and new.status = 'cancelled' then 'Appuntamento annullato'
      when new.series_id is not null then 'Appuntamento spostato'
      when new.status = 'scheduled' then 'Nuovo appuntamento' end;
  elsif new.status = 'cancelled' and old.status <> 'cancelled' then msg := 'Appuntamento annullato';
  elsif not old.shared then msg := 'Nuovo appuntamento';
  elsif new.starts_at <> old.starts_at then msg := 'Appuntamento spostato';
  end if;
  if msg is not null then
    perform public.notify(new.athlete_id, 'appointment', msg,
      new.title || ' · ' || public.appointment_when(coalesce(case when new.status = 'cancelled' then new.original_start end, new.starts_at))
        || case when new.repeat is not null then ' (si ripete)' else '' end,
      '/?a=' || new.id);
  end if;
  return new;
end;
$$;
create trigger appointments_notify after insert or update or delete on public.appointments
  for each row execute function public.on_appointment();

create or replace function public.appointment_touch() returns trigger
language plpgsql set search_path = public as $$ begin new.updated_at := now(); return new; end; $$;
create trigger appointments_touch before update on public.appointments for each row execute function public.appointment_touch();

revoke all on function public.appointment_clear_reminders(uuid), public.appointment_set_reminders(appointments),
  public.on_appointment(), public.appointment_touch(), public.appointment_when(timestamptz) from public, anon, authenticated;
