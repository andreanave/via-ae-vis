-- Attrezzo degli esercizi del catalogo (Nave 10/12): secondo filtro accanto al gruppo muscolare.
-- Facoltativo; per gli esercizi già presenti si ricava dal nome, il coach lo corregge dal catalogo.
-- Le regole di accesso restano quelle della tabella exercises.
alter table public.exercises
  add column if not exists equipment text check (equipment is null or equipment in
    ('Bilanciere', 'Manubri', 'Cavi', 'Macchina', 'Corpo libero', 'Kettlebell', 'Elastici', 'Altro'));

update public.exercises set equipment = case
  when bodyweight then 'Corpo libero'
  when name ~* '(\mcav[oi]\M|\mcorda\M|pulley|cable)' then 'Cavi'
  when name ~* '(manubri|dumbbell)' then 'Manubri'
  when name ~* '(bilanciere|barbell|trap.?bar)' then 'Bilanciere'
  when name ~* '(kettlebell)' then 'Kettlebell'
  when name ~* '(elastic)' then 'Elastici'
  when name ~* '(macchina|machine|leg.?press|pressa|smith|hack|pec.?deck|pull.?down|chest.?press|leg.?curl|leg.?extension)' then 'Macchina'
  when name ~* '(trazion|pull.?up|chin.?up|push.?up|piegament|plank|crunch|ab.?roller|affond)' then 'Corpo libero'
  else null end
where equipment is null;
