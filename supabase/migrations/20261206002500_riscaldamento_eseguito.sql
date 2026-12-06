-- Riscaldamento confermato (revisione ChatGPT del 6/12, vocale 30/11): l'atleta può cambiare carico e ripetizioni
-- delle serie di riscaldamento proposte e confermarle. Restano nella seduta, separate dalle serie allenanti
-- (che restano le sole contate): { "<id esercizio>": [{ "load": 50, "reps": 8, "done_at": "..." }, ...] }.
alter table public.workout_logs add column if not exists warmups jsonb not null default '{}'::jsonb
  check (jsonb_typeof(warmups) = 'object');
