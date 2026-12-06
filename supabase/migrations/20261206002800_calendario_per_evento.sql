-- Calendario in abbonamento (6/12): il destinatario si controlla su ogni evento
-- emesso, non solo sulla serie. L'orario originale di un'occorrenza cambiata resta sempre escluso (EXDATE);
-- l'occorrenza nuova compare solo a chi la può vedere: un'occorrenza resa privata sparisce dal calendario
-- dell'atleta, una condivisa di una serie privata compare da sola.
create or replace function public.calendar_feed(tok text) returns text
language plpgsql volatile security definer set search_path = public as $$
declare
  u uuid; pro boolean; out text; a record; ev text; ex text;
  nl constant text := E'\r\n';
begin
  update connections set last_used_at = now()
    where kind = 'calendar' and token_hash = public.connection_hash(tok) returning user_id into u;
  if u is null then return null; end if;
  select role = 'professional' or is_master into pro from profiles where id = u;

  out := 'BEGIN:VCALENDAR' || nl || 'VERSION:2.0' || nl || 'PRODID:-//Via ae Vis//Agenda//IT' || nl
    || 'CALSCALE:GREGORIAN' || nl || 'METHOD:PUBLISH' || nl || 'X-WR-CALNAME:' || public.ics_text(case when pro then 'Agenda coach' else 'I miei appuntamenti' end) || nl
    || 'X-WR-TIMEZONE:Europe/Rome' || nl || 'REFRESH-INTERVAL;VALUE=DURATION:PT1H' || nl;

  for a in
    select ap.*
    from appointments ap
    where (case when pro then ap.professional_id = u else ap.athlete_id = u and ap.shared end)
      and ap.series_id is null
      and (ap.status = 'scheduled')
      and (ap.starts_at > now() - interval '90 days' or (ap.repeat is not null and (ap.repeat_until is null or ap.repeat_until > current_date - 90)))
    order by ap.starts_at
  loop
    ev := 'BEGIN:VEVENT' || nl || 'UID:' || a.id || '@via-ae-vis' || nl
      || 'DTSTAMP:' || public.ics_time(a.updated_at) || nl
      || 'DTSTART:' || public.ics_time(a.starts_at) || nl
      || 'DTEND:' || public.ics_time(a.starts_at + make_interval(mins => a.duration_min)) || nl
      || 'SUMMARY:' || public.ics_text(coalesce(nullif(a.title, ''), 'Appuntamento')) || nl;
    if a.repeat is not null then
      ev := ev || 'RRULE:FREQ=' || case a.repeat when 'monthly' then 'MONTHLY' else 'WEEKLY' end
        || case when a.repeat = 'biweekly' then ';INTERVAL=2' else '' end
        || case when a.repeat_until is not null then ';UNTIL=' || to_char(a.repeat_until, 'YYYYMMDD') || 'T225959Z' else '' end || nl;
      for ex in select public.ics_time(e.original_start) from appointments e where e.series_id = a.id order by e.original_start loop
        ev := ev || 'EXDATE:' || ex || nl;
      end loop;
    end if;
    if a.remind_min is not null then
      ev := ev || 'BEGIN:VALARM' || nl || 'ACTION:DISPLAY' || nl || 'DESCRIPTION:Promemoria' || nl
        || 'TRIGGER:-PT' || a.remind_min || 'M' || nl || 'END:VALARM' || nl;
    end if;
    out := out || ev || 'END:VEVENT' || nl;

  end loop;

  -- Occorrenze spostate o modificate: eventi a sé, ciascuno filtrato per destinatario.
  for ev in
    select 'BEGIN:VEVENT' || nl || 'UID:' || e.id || '@via-ae-vis' || nl
      || 'DTSTAMP:' || public.ics_time(e.updated_at) || nl
      || 'DTSTART:' || public.ics_time(e.starts_at) || nl
      || 'DTEND:' || public.ics_time(e.starts_at + make_interval(mins => e.duration_min)) || nl
      || 'SUMMARY:' || public.ics_text(coalesce(nullif(e.title, ''), 'Appuntamento')) || nl
      || 'END:VEVENT' || nl
    from appointments e
    where e.series_id is not null and e.status = 'scheduled'
      and (case when pro then e.professional_id = u else e.athlete_id = u and e.shared end)
      and e.starts_at > now() - interval '90 days'
    order by e.starts_at
  loop
    out := out || ev;
  end loop;
  return out || 'END:VCALENDAR' || nl;
end;
$$;

