-- Il colore di uno studio si sceglie da un elenco (Nave 23/12): solo tinte che si leggono nel tema chiaro e in quello scuro.
-- L'elenco è lo stesso di src/config/studioColors.js (tests/studioColors.test.js controlla che coincidano).
-- Si controlla solo quando il colore cambia: uno studio con un colore di prima lo tiene e può modificare tutto il resto.
create or replace function public.studio_accent_ok(accent text) returns boolean
language sql immutable set search_path = '' as $$
  select accent is null or lower(accent) in (
    '#1c3d32', '#115e59', '#4a5a2a', '#1f3a5f', '#2b5c86', '#5b3a8c', '#6b2d5c', '#7d2a4a', '#5a4334', '#33333a');
$$;

create or replace function public.studios_accent_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if (tg_op = 'INSERT' or new.accent is distinct from old.accent) and not public.studio_accent_ok(new.accent) then
    raise exception 'accent_not_allowed' using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function public.studios_accent_guard() from public, anon, authenticated;
revoke all on function public.studio_accent_ok(text) from public, anon;
grant execute on function public.studio_accent_ok(text) to authenticated;

create trigger studios_accent_guard before insert or update of accent on public.studios
  for each row execute function public.studios_accent_guard();
