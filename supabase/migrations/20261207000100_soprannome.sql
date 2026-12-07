-- Soprannome mostrato nell'app al posto del nome (es. Andrea Navetta → «Nave»).
-- Lo cambia la persona stessa (o il master), come il nome: stessa policy profiles_update_self.
alter table public.profiles add column nickname text
  check (nickname is null or char_length(btrim(nickname)) between 1 and 30);
grant update (nickname) on public.profiles to authenticated;
