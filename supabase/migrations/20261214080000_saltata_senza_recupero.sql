-- Nave 14/12 (Toty): un allenamento saltato non va per forza recuperato. Oltre a 'shift' (settimana spostata) e
-- 'manual' (scelte a mano), una riga 'skip' segna il giorno saltato senza recupero: è riposo, anche per l'alimentazione,
-- e la sua seduta si perde, così i giorni dopo fanno la loro seduta e la settimana resta com'è.
alter table public.schedule_overrides drop constraint if exists schedule_overrides_source_check;
alter table public.schedule_overrides
  add constraint schedule_overrides_source_check check (source is null or source in ('shift', 'manual', 'skip'));
