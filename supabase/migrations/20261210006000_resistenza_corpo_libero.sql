-- Esercizi a corpo libero con resistenza (Nave 10/12): per l'Ab roller non c'è zavorra ma un elastico
-- ("elastico giallo 5 kg"), mentre per il plank resta la zavorra in kg addosso.
-- session_exercises.resistance = nella seduta l'atleta scrive la resistenza (testo) invece della zavorra.
-- set_logs.resistance = la resistenza usata nella serie, scritta dall'atleta.
alter table public.session_exercises add column resistance boolean not null default false;
alter table public.set_logs add column resistance text
  check (resistance is null or length(resistance) <= 60);

-- Le righe di Ab roller già nelle schede passano a corpo libero con resistenza.
update public.session_exercises
   set bodyweight = true, resistance = true
 where name ~* 'ab[ -]?roll' and not resistance;
