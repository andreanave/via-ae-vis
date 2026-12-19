-- Report settimanale come posto di lavoro del coach (Nave 19/12): «sostituire i fogli Excel, Word e le note
-- che oggi compila a mano».
-- 1) Appunti del coach sul report: uno per settimana e per voce (field_key '' = tutta la settimana).
--    Li vede solo il coach che li scrive (e il master), mai l'atleta.
-- 2) Un commento del report si può mandare anche in chat: il messaggio porta checkin_comment_id e in chat
--    diventa un riquadro che apre il filo del report, così la conversazione resta lì e non si perde.

create table public.coach_report_notes (
  id uuid primary key default gen_random_uuid(),
  coach_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  week_end date not null,
  field_key text not null default '' check (field_key ~ '^[a-z0-9_]{0,60}$'),
  body text not null default '' check (char_length(body) <= 4000),
  color text not null default '' check (char_length(color) <= 40),
  updated_at timestamptz not null default now(),
  unique (coach_id, athlete_id, week_end, field_key)
);
create index coach_report_notes_by_athlete on public.coach_report_notes (athlete_id, week_end);
alter table public.coach_report_notes enable row level security;

create policy coach_report_notes_coach on public.coach_report_notes for all to authenticated
  using (coach_id = auth.uid() and public.is_professional_of(athlete_id, 'checkin'))
  with check (coach_id = auth.uid() and public.is_professional_of(athlete_id, 'checkin'));
create policy coach_report_notes_master on public.coach_report_notes for select to authenticated using (public.is_master());
grant select, insert, update, delete on public.coach_report_notes to authenticated;

alter table public.messages add column if not exists checkin_comment_id uuid references public.checkin_comments (id) on delete set null;
create index if not exists messages_checkin_comment on public.messages (checkin_comment_id) where checkin_comment_id is not null;

-- Il riquadro in chat lo manda solo chi ha scritto il commento, nella chat dell'atleta di quel report.
create or replace function public.message_checkin_comment_check() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.checkin_comment_id is not null then
    if new.kind <> 'chat' or not exists (
      select 1 from checkin_comments c
        join weekly_checkins w on w.id = c.weekly_checkin_id
        join care_links l on l.athlete_id = w.athlete_id
      where c.id = new.checkin_comment_id and c.author_id = new.sender_id
        and l.id = new.care_link_id and l.professional_id = new.sender_id
    ) then
      raise exception 'Commento del report non valido.';
    end if;
  end if;
  return new;
end;
$$;
create trigger messages_checkin_comment_check before insert on public.messages
  for each row execute function public.message_checkin_comment_check();
