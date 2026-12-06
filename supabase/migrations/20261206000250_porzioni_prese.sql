-- "Porzione presa" (prove iPhone 5/12 sera): dopo una cottura l'atleta segna le porzioni che prende,
-- così vede quante ne restano. Mai più di quelle fatte.
alter table public.cooking_logs
  add column if not exists portions_taken smallint not null default 0 check (portions_taken >= 0 and portions_taken <= 50);
alter table public.cooking_logs add constraint cooking_logs_taken_le_portions check (portions_taken <= portions);
grant update (portions_taken) on public.cooking_logs to authenticated;
