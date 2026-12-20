-- Esercizi unilaterali (Nave 19/12 sera):
-- 1. il coach segna nella scheda se un esercizio è unilaterale;
-- 2. l'atleta indica, per esercizio, l'arto debole e quanto recupera tra un arto e l'altro (resta da una seduta all'altra,
--    accanto alle regolazioni del macchinario, con le stesse regole di lettura e scrittura);
-- 3. ogni serie registra le ripetizioni dei due arti: reps = arto debole (quello che guida carichi e proposte),
--    reps_strong = arto forte.

alter table public.session_exercises add column unilateral boolean not null default false;

alter table public.machine_settings
  add column weak_side text check (weak_side in ('sx', 'dx')),
  add column limb_rest int check (limb_rest between 0 and 600);

alter table public.set_logs add column reps_strong int check (reps_strong between 0 and 1000);

-- Lo storico della scheda tiene anche l'unilaterale. Compare nella fotografia solo quando è acceso, così le schede
-- che non lo usano restano identiche all'ultima versione e non nasce una versione nuova senza modifiche.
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
          ) || case when e.unilateral then jsonb_build_object('unilateral', true) else '{}'::jsonb end
          order by e.position)
          from session_exercises e where e.session_id = s.id), '[]'::jsonb)
      ) order by s.position)
      from program_sessions s where s.program_id = p.id), '[]'::jsonb)
  )
  from programs p where p.id = program;
$$;
revoke all on function public.program_snapshot(uuid) from public, anon, authenticated;
