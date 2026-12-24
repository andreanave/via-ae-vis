-- Colore personale dell'app (Nave 24/12): lo studio sceglie quello predefinito (studios.accent), ogni atleta può
-- cambiarlo per sé dalle impostazioni. null = quello dello studio, anche quando lo studio lo cambia.
-- Stesso elenco di tinte e stesso controllo dello studio (20261224150000_colori_studio.sql).
alter table public.profiles add column if not exists accent text;
comment on column public.profiles.accent is 'Colore dell''app scelto dalla persona; null = quello dello studio.';
grant update (accent) on public.profiles to authenticated;

create trigger profiles_accent_guard before update of accent on public.profiles
  for each row execute function public.studios_accent_guard();
