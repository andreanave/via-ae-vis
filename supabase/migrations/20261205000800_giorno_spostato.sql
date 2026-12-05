-- Prove iPhone 5/12 sera: "oggi riposo" sposta la settimana di un giorno, sia per l'allenamento sia per l'alimentazione,
-- e l'atleta può scegliere il tipo di giorno alimentare di oggi.
-- day_type: tipo di giorno del piano alimentare scelto per quel giorno (A, B...).
-- like_day: il giorno "si comporta come" quella data della settimana normale (giornate spostate).
-- source: 'shift' per le righe scritte dallo spostamento, così "Annulla" toglie solo quelle.
alter table public.schedule_overrides
  add column if not exists day_type text,
  add column if not exists like_day date,
  add column if not exists source text check (source is null or source in ('shift', 'manual'));
