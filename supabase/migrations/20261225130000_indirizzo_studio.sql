-- Indirizzo proprio di ogni studio (Nave 25/12): visaevis.navelab.it, nova.navelab.it… Si salva solo la prima parte.
-- L'app è una sola e il database anche: l'indirizzo decide il marchio mostrato prima di entrare, mai cosa si può vedere.
-- Un solo livello (non x.coaching.navelab.it): il certificato gratuito di Cloudflare non copre i sottodomini doppi.
alter table public.studios add column address text;
alter table public.studios add constraint studios_address_unique unique (address);
alter table public.studios add constraint studios_address_format check (address is null or (
  address ~ '^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])$'
  -- Nomi che servono alla piattaforma, alla posta o ad altri progetti di NaveLab.
  and address not in ('www', 'app', 'api', 'coaching', 'mail', 'email', 'smtp', 'send', 'info', 'admin', 'gestione', 'master',
    'undicesimo', 'navelab', 'noreply', 'supporto', 'privacy', 'test', 'dev')));

-- Il titolare cambia nome, colore e loghi del suo studio; l'indirizzo solo il master, perché va acceso anche su Cloudflare.
-- Senza utente (migrazioni, SQL Editor) passa.
create or replace function public.guard_studio_address() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_master()
     and new.address is distinct from (case when tg_op = 'UPDATE' then old.address end) then
    raise exception 'studio_address_locked';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_studio_address() from public, anon, authenticated;
create trigger studios_guard_address before insert or update of address on public.studios
  for each row execute function public.guard_studio_address();

-- Marchio per la pagina di accesso, prima di entrare. Dice solo ciò che la pagina mostra: niente persone.
create or replace function public.studio_by_address(host text)
returns table (studio_id uuid, brand_name text, tagline text, accent text, logo_light_url text, logo_dark_url text, icon_url text)
language sql stable security definer set search_path = public as $$
  select b.* from studios s cross join lateral public.studio_brand(s.id) b
  where s.address = lower(host) and s.suspended_at is null;
$$;
revoke all on function public.studio_by_address(text) from public;
grant execute on function public.studio_by_address(text) to anon, authenticated;

update public.studios set address = 'visaevis' where name = 'Vis Æ Vis' and address is null;
update public.studios set address = 'nova' where name = 'Studio Nova' and address is null;
