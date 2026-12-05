-- Gruppo muscolare degli esercizi del catalogo (5/12): serve al nuovo creatore di schede
-- per sfogliare la libreria per gruppi (Pettorali, Dorsali, ...). Facoltativo.
-- Le regole di accesso restano quelle della tabella exercises.
alter table public.exercises
  add column if not exists muscle_group text check (muscle_group is null or length(trim(muscle_group)) between 1 and 40);
