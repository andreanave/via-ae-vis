-- Link di attivazione (Nave 23/12): chi usa già l'app con un indirizzo di prova passa alla sua e-mail vera senza
-- creare un account nuovo. L'account resta lo stesso (stesso id), quindi sedute, pasti, check-in, chat e foto non si
-- spostano e non si perdono. Finché la persona non apre il link e sceglie la password, non cambia nulla.
create table public.account_claims (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  -- Solo l'impronta: chi legge la tabella (o una copia di sicurezza) non può usare il link.
  token_hash text not null unique,
  email text not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_at timestamptz
);
create index account_claims_profile on public.account_claims (profile_id);
create index account_claims_created_by on public.account_claims (created_by);
-- Nessuna regola di accesso: si passa solo dalle funzioni qui sotto.
alter table public.account_claims enable row level security;
revoke all on public.account_claims from public, anon, authenticated;

create or replace function public.claim_hash(token uuid) returns text
language sql immutable set search_path = public as $$
  select encode(sha256(convert_to(token::text, 'UTF8')), 'hex');
$$;

-- Il master crea il link: torna il codice una volta sola. Un link nuovo annulla quello di prima.
create or replace function public.master_claim_link(target uuid, new_email text) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  p profiles%rowtype;
  mail text := lower(trim(coalesce(new_email, '')));
  code uuid := gen_random_uuid();
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into p from profiles where id = target;
  if not found then raise exception 'person_not_found'; end if;
  if p.is_master or target = auth.uid() then raise exception 'master_locked'; end if;
  if p.is_demo then raise exception 'demo_no_login'; end if;
  if p.suspended_at is not null then raise exception 'account_suspended'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email'; end if;
  if exists (select 1 from auth.users where lower(email) = mail and id <> target) then raise exception 'email_taken'; end if;
  delete from account_claims where profile_id = target and used_at is null;
  insert into account_claims (profile_id, token_hash, email, created_by) values (target, claim_hash(code), mail, auth.uid());
  perform master_log_add('claim_link', target, p.full_name);
  return code;
end;
$$;

-- La pagina del link, prima di entrare: di chi è l'account, con quale e-mail entrerà e il marchio del suo studio.
create or replace function public.claim_preview(token uuid)
returns table (full_name text, email text, status text, brand_name text, tagline text, accent text,
  logo_light_url text, logo_dark_url text, icon_url text)
language sql stable security definer set search_path = public as $$
  select p.full_name, case when s.status = 'valid' then c.email end, s.status,
    b.brand_name, b.tagline, b.accent, b.logo_light_url, b.logo_dark_url, b.icon_url
  from account_claims c
  join profiles p on p.id = c.profile_id
  cross join lateral (select case when c.used_at is not null then 'used' when c.expires_at < now() then 'expired' else 'valid' end as status) s
  left join lateral (
    select coalesce(l.studio_id, public.studio_of(l.professional_id)) as studio
    from care_links l where l.athlete_id = p.id and l.status = 'active' order by l.started_at limit 1) link on true
  left join lateral public.studio_brand(coalesce(link.studio, public.studio_of(p.id))) b on true
  where c.token_hash = claim_hash(token);
$$;

-- La persona sceglie la password: da qui in poi entra con la sua e-mail. I dispositivi già collegati escono; quello
-- che avevano da spedire resta sul telefono e parte quando rientra.
create or replace function public.claim_account(token uuid, new_password text) returns text
language plpgsql security definer set search_path = public as $$
declare
  c account_claims%rowtype;
  p profiles%rowtype;
  before text;
begin
  select * into c from account_claims where token_hash = claim_hash(token) for update;
  if not found then raise exception 'claim_not_found'; end if;
  if c.used_at is not null then raise exception 'claim_used'; end if;
  if c.expires_at < now() then raise exception 'claim_expired'; end if;
  if length(coalesce(new_password, '')) < 8 then raise exception 'password_short'; end if;
  -- bcrypt guarda solo i primi 72 byte.
  if octet_length(new_password) > 72 then raise exception 'password_long'; end if;
  select * into p from profiles where id = c.profile_id;
  if p.suspended_at is not null then raise exception 'account_suspended'; end if;
  select email into before from auth.users where id = c.profile_id for update;
  if exists (select 1 from auth.users where lower(email) = c.email and id <> c.profile_id) then raise exception 'email_taken'; end if;
  update auth.users set
    email = c.email,
    encrypted_password = extensions.crypt(new_password, extensions.gen_salt('bf', 10)),
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    recovery_token = '', email_change = '', email_change_token_new = '', email_change_token_current = '',
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"must_change_password": false}'::jsonb,
    -- claimed_at: account di una persona vera. I dati di prova (supabase/seed/demo.sql) non lo toccano più.
    raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('claimed_at', now())
      || case when before like '%@test.it' and not coalesce(raw_app_meta_data, '{}'::jsonb) ? 'seed_email'
           then jsonb_build_object('seed_email', before) else '{}'::jsonb end,
    updated_at = now()
  where id = c.profile_id;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', c.email), updated_at = now()
  where user_id = c.profile_id and provider = 'email';
  delete from auth.one_time_tokens where user_id = c.profile_id;
  delete from auth.sessions where user_id = c.profile_id;
  update account_claims set used_at = now() where id = c.id;
  perform master_log_add('claim_done', c.profile_id, p.full_name);
  return c.email;
end;
$$;

revoke all on function public.claim_hash(uuid) from public, anon, authenticated;
revoke all on function public.master_claim_link(uuid, text) from public, anon;
revoke all on function public.claim_preview(uuid), public.claim_account(uuid, text) from public;
grant execute on function public.master_claim_link(uuid, text) to authenticated;
grant execute on function public.claim_preview(uuid), public.claim_account(uuid, text) to anon, authenticated;
