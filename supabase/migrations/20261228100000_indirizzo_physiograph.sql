-- La piattaforma passa a physiograph.navelab.it (Nave 26/12): nessuno studio può prendere quel nome. «coaching» resta riservato.
alter table public.studios drop constraint studios_address_format;
alter table public.studios add constraint studios_address_format check (address is null or (
  address ~ '^[a-z0-9]([a-z0-9-]{1,28}[a-z0-9])$'
  and address not in ('www', 'app', 'api', 'physiograph', 'coaching', 'mail', 'email', 'smtp', 'send', 'info', 'admin', 'gestione', 'master',
    'undicesimo', 'navelab', 'noreply', 'supporto', 'privacy', 'test', 'dev')));
