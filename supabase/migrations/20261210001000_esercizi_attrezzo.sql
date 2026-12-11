-- Attrezzo degli esercizi (Nave 10/12): la colonna arriva da 20261210000300; qui si aggiunge "Multipower"
-- alla lista chiusa (usato per esempio da "Squat bulgaro al multipower"). Le regole RLS di exercises non cambiano.
alter table public.exercises add column if not exists equipment text;
alter table public.exercises drop constraint if exists exercises_equipment_check;
alter table public.exercises add constraint exercises_equipment_check
  check (equipment is null or equipment in ('Bilanciere', 'Manubri', 'Cavi', 'Macchina', 'Multipower', 'Corpo libero', 'Kettlebell', 'Elastici', 'Altro'));
update public.exercises set equipment = 'Multipower' where equipment = 'Macchina' and name ~* '(multipower|smith)';
