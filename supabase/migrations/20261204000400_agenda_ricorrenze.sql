-- Agenda, seconda parte (Consegna 2/12, "Agenda del coach"):
-- * attività con tipo (pagamento, rinnovo dell'alimentazione, appunto), ripetizione e "Riprendi al prossimo check";
-- * completando un'attività ricorrente nasce la successiva;
-- * promemoria anche per gli appuntamenti ricorrenti (le occorrenze dei prossimi 120 giorni);
-- * "questa e le successive": la serie si divide in due con un solo avviso all'atleta.

alter table public.coach_tasks
  add column repeat text check (repeat in ('weekly', 'biweekly', 'monthly')),
  add column kind text not null default 'task' check (kind in ('task', 'payment', 'nutrition', 'note')),
  add column next_check boolean not null default false;
alter table public.coach_tasks add constraint coach_tasks_repeat_due check (repeat is null or due_on is not null);

create or replace function public.coach_task_step(d date, rep text) returns date
language sql immutable set search_path = public as $$
  select case rep when 'monthly' then (d + interval '1 month')::date when 'biweekly' then d + 14 else d + 7 end;
$$;

-- Prima dell'aggiornamento: se un'attività ricorrente viene completata, si crea la prossima
-- (dopo oggi) e quella completata smette di ripetersi, così riaprirla non crea doppioni.
create or replace function public.coach_task_next() returns trigger
language plpgsql security definer set search_path = public as $$
declare d date;
begin
  if old.done_at is null and new.done_at is not null and new.repeat is not null then
    d := public.coach_task_step(new.due_on, new.repeat);
    while d <= current_date loop d := public.coach_task_step(d, new.repeat); end loop;
    insert into coach_tasks (professional_id, athlete_id, title, due_on, repeat, kind, next_check)
      values (new.professional_id, new.athlete_id, new.title, d, new.repeat, new.kind, new.next_check);
    new.repeat := null;
  end if;
  return new;
end;
$$;
create trigger coach_task_next before update of done_at on public.coach_tasks
  for each row execute function public.coach_task_next();

-- Promemoria di una singola occorrenza.
create or replace function public.appointment_add_reminder(a appointments, at timestamptz) returns void
language plpgsql security definer set search_path = public as $$
begin
  if at - make_interval(mins => a.remind_min) <= now() then return; end if;
  insert into notifications (recipient_id, kind, title, body, link, created_at)
    values (a.professional_id, 'appointment', 'Promemoria: ' || a.title, public.appointment_when(at), '/agenda?a=' || a.id,
      at - make_interval(mins => a.remind_min));
  if a.shared then
    insert into notifications (recipient_id, kind, title, body, link, created_at)
      values (a.athlete_id, 'appointment', 'Promemoria: ' || a.title, public.appointment_when(at), '/?a=' || a.id,
        at - make_interval(mins => a.remind_min));
  end if;
end;
$$;

-- Promemoria: un appuntamento singolo ne ha uno; una serie uno per occorrenza nei prossimi 120 giorni,
-- saltando quelle sostituite da un'eccezione (che ha i suoi).
create or replace function public.appointment_set_reminders(a appointments) returns void
language plpgsql security definer set search_path = public as $$
declare t timestamptz;
begin
  if a.remind_min is null or a.status <> 'scheduled' then return; end if;
  if a.repeat is null then perform public.appointment_add_reminder(a, a.starts_at); return; end if;
  for k in 0..520 loop
    t := case a.repeat
      when 'monthly' then a.starts_at + make_interval(months => k)
      when 'biweekly' then a.starts_at + make_interval(days => 14 * k)
      else a.starts_at + make_interval(days => 7 * k) end;
    exit when t > now() + interval '120 days' or (a.repeat_until is not null and t >= (a.repeat_until + 1)::timestamptz);
    continue when exists (select 1 from appointments e where e.series_id = a.id and e.original_start = t);
    perform public.appointment_add_reminder(a, t);
  end loop;
end;
$$;

-- Come prima, più: le eccezioni rifanno i promemoria della serie; con app.quiet = on niente avvisi
-- (li manda appointment_split, uno solo).
create or replace function public.on_appointment() returns trigger
language plpgsql security definer set search_path = public as $$
declare msg text; quiet boolean := coalesce(current_setting('app.quiet', true), '') = 'on'; parent appointments;
begin
  if tg_op = 'DELETE' then
    perform public.appointment_clear_reminders(old.id);
    if old.series_id is not null then
      select * into parent from appointments where id = old.series_id;
      if found then perform public.appointment_clear_reminders(parent.id); perform public.appointment_set_reminders(parent); end if;
    end if;
    if not quiet and old.shared and old.status = 'scheduled' and old.starts_at > now() then
      perform public.notify(old.athlete_id, 'appointment', 'Appuntamento annullato', old.title || ' · ' || public.appointment_when(old.starts_at), '/');
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then perform public.appointment_clear_reminders(new.id); end if;
  perform public.appointment_set_reminders(new);
  if new.series_id is not null then
    select * into parent from appointments where id = new.series_id;
    if found then perform public.appointment_clear_reminders(parent.id); perform public.appointment_set_reminders(parent); end if;
  end if;

  if quiet or not new.shared then return new; end if;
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

-- "Questa e le successive": la serie vecchia finisce il giorno prima dell'occorrenza scelta,
-- ne nasce una nuova con i valori dati. Le eccezioni da quell'occorrenza in poi si azzerano.
-- p_values: title, athlete_id, starts_at, duration_min, remind_min, shared, notes, repeat; oppure cancel = true.
create or replace function public.appointment_split(p_series uuid, p_from timestamptz, p_values jsonb) returns uuid
language plpgsql security definer set search_path = public as $$
declare s appointments; new_id uuid; v_athlete uuid := nullif(p_values->>'athlete_id', '')::uuid;
  v_shared boolean := coalesce((p_values->>'shared')::boolean, false) and v_athlete is not null;
  v_start timestamptz := (p_values->>'starts_at')::timestamptz;
begin
  select * into s from appointments where id = p_series and professional_id = auth.uid() and repeat is not null and series_id is null;
  if not found then raise exception 'Serie non trovata'; end if;
  if v_athlete is not null and not public.is_professional_of(v_athlete) then raise exception 'Atleta non seguito'; end if;
  if p_from <= s.starts_at then raise exception 'Per tutta la serie modifica la serie'; end if;

  perform set_config('app.quiet', 'on', true);
  delete from appointments where series_id = p_series and original_start >= p_from;
  update appointments set repeat_until = (p_from::date - 1) where id = p_series;
  -- Annullare questa e le successive: la serie finisce qui.
  if coalesce((p_values->>'cancel')::boolean, false) then
    perform set_config('app.quiet', 'off', true);
    if s.shared then
      perform public.notify(s.athlete_id, 'appointment', 'Appuntamenti annullati', s.title || ' · dal ' || public.appointment_when(p_from), '/');
    end if;
    return null;
  end if;
  insert into appointments (professional_id, athlete_id, title, starts_at, duration_min, remind_min, shared, notes, repeat, repeat_until)
    values (auth.uid(), v_athlete, coalesce(nullif(trim(p_values->>'title'), ''), s.title), v_start,
      coalesce((p_values->>'duration_min')::int, s.duration_min), nullif(p_values->>'remind_min', '')::int, v_shared,
      coalesce(p_values->>'notes', ''), nullif(p_values->>'repeat', ''), s.repeat_until)
    returning id into new_id;
  perform set_config('app.quiet', 'off', true);

  if s.shared and (not v_shared or v_athlete is distinct from s.athlete_id) then
    perform public.notify(s.athlete_id, 'appointment', 'Appuntamenti annullati', s.title || ' · dal ' || public.appointment_when(p_from), '/');
  end if;
  if v_shared then
    perform public.notify(v_athlete, 'appointment', case when s.shared and v_athlete = s.athlete_id then 'Appuntamenti spostati' else 'Nuovo appuntamento' end,
      coalesce(nullif(trim(p_values->>'title'), ''), s.title) || ' · dal ' || public.appointment_when(v_start)
        || case when nullif(p_values->>'repeat', '') is not null then ' (si ripete)' else '' end,
      '/?a=' || new_id);
  end if;
  return new_id;
end;
$$;

revoke all on function public.appointment_add_reminder(appointments, timestamptz), public.coach_task_next(),
  public.coach_task_step(date, text) from public, anon, authenticated;
revoke all on function public.appointment_split(uuid, timestamptz, jsonb) from public, anon;
grant execute on function public.appointment_split(uuid, timestamptz, jsonb) to authenticated;
