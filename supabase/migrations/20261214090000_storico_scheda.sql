-- Storico delle versioni della scheda (Nave 14/12): ogni volta che il coach salva la scheda si conserva come era,
-- così si vede cosa è cambiato e quando (anche le micro-variazioni: serie, ripetizioni, RIR, recuperi, approcci)
-- e un domani le statistiche possono sapere quale scheda valeva in un certo giorno.
-- Le differenze tra due versioni si calcolano nell'app (src/lib/programHistory.js) confrontando le fotografie.

create table public.program_versions (
  id uuid primary key default gen_random_uuid(),
  program_id uuid not null references public.programs (id) on delete cascade,
  athlete_id uuid not null references public.profiles (id) on delete cascade,
  saved_by uuid references public.profiles (id) on delete set null,
  saved_at timestamptz not null default now(),
  -- Fotografia della scheda: nome, note, giorni, rotazione e sedute con gli esercizi, in ordine.
  snapshot jsonb not null,
  -- Per le versioni ricostruite dopo (es. «Ricostruita dal caricamento del 7/12»); vuota per i salvataggi normali.
  note text not null default ''
);
create index program_versions_by_program on public.program_versions (program_id, saved_at desc);
create index program_versions_by_athlete on public.program_versions (athlete_id, saved_at);
create index program_versions_by_author on public.program_versions (saved_by);
alter table public.program_versions enable row level security;
-- Le legge il coach che segue l'allenamento dell'atleta (e il master in sola lettura). Si scrivono solo con
-- save_program_version: nessuno può inserirle, cambiarle o cancellarle a mano.
create policy program_versions_read on public.program_versions for select to authenticated
  using (public.is_professional_of(athlete_id, 'training') or public.is_master());
grant select on public.program_versions to authenticated;

create or replace function public.program_snapshot(program uuid) returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'name', p.name, 'notes', p.notes, 'training_weekdays', to_jsonb(p.training_weekdays), 'starts_on', p.starts_on,
    'rotation', to_jsonb(p.rotation),
    'sessions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'name', s.name, 'notes', s.notes,
        'exercises', coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', e.id, 'exercise_id', e.exercise_id, 'name', e.name, 'group_label', e.group_label, 'sets', e.sets,
            'reps', e.reps, 'load', e.load, 'tempo', e.tempo, 'rir', e.rir, 'rest_seconds', e.rest_seconds,
            'notes', e.notes, 'film', e.film, 'video_url', e.video_url, 'bodyweight', e.bodyweight,
            'resistance', e.resistance, 'set_details', e.set_details, 'warmup_sets', e.warmup_sets
          ) order by e.position)
          from session_exercises e where e.session_id = s.id), '[]'::jsonb)
      ) order by s.position)
      from program_sessions s where s.program_id = p.id), '[]'::jsonb)
  )
  from programs p where p.id = program;
$$;
revoke all on function public.program_snapshot(uuid) from public, anon, authenticated;

-- Chiamata dall'app dopo ogni salvataggio della scheda. Se la scheda è identica all'ultima versione non aggiunge
-- niente (restituisce false). Solo il coach che segue l'allenamento di quell'atleta.
create or replace function public.save_program_version(program uuid) returns boolean
language plpgsql security definer set search_path = public as $$
declare p programs%rowtype; snap jsonb; last jsonb;
begin
  select * into p from programs where id = program;
  if p.id is null or not public.is_professional_of(p.athlete_id, 'training') then
    raise exception 'Non puoi salvare lo storico di questa scheda.';
  end if;
  snap := public.program_snapshot(program);
  select v.snapshot into last from program_versions v where v.program_id = program order by v.saved_at desc, v.id desc limit 1;
  if last is not distinct from snap then return false; end if;
  insert into program_versions (program_id, athlete_id, saved_by, snapshot) values (program, p.athlete_id, auth.uid(), snap);
  return true;
end;
$$;
revoke all on function public.save_program_version(uuid) from public, anon;
grant execute on function public.save_program_version(uuid) to authenticated;

-- Punto di partenza: ogni scheda esistente entra nello storico com'è adesso, all'ora dell'ultimo salvataggio.
-- Le versioni precedenti non si possono ricostruire in generale (per Nave Test lo fa il seed, dal caricamento del 7/12).
insert into public.program_versions (program_id, athlete_id, saved_by, saved_at, snapshot, note)
  select p.id, p.athlete_id, p.professional_id, p.updated_at, public.program_snapshot(p.id), 'Com''era all''avvio dello storico'
  from public.programs p;
