-- Cambio dell'e-mail di accesso fatto dal super amministratore (22/12): serve a spostare gli account di prova
-- su caselle vere e a correggere un indirizzo sbagliato. Password e sessioni non cambiano.
create or replace function public.master_set_email(target uuid, new_email text) returns text
language plpgsql security definer set search_path = public as $$
declare
  p profiles%rowtype;
  mail text := lower(trim(coalesce(new_email, '')));
  before text;
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into p from profiles where id = target;
  if not found then raise exception 'person_not_found'; end if;
  if p.is_master or target = auth.uid() then raise exception 'master_locked'; end if;
  if p.is_demo then raise exception 'demo_no_login'; end if;
  if mail !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then raise exception 'invalid_email'; end if;
  select email into before from auth.users where id = target for update;
  if lower(before) = mail then return mail; end if;
  if exists (select 1 from auth.users where lower(email) = mail and id <> target) then raise exception 'email_taken'; end if;
  update auth.users set
    email = mail,
    email_confirmed_at = coalesce(email_confirmed_at, now()),
    -- Link chiesti con il vecchio indirizzo: non devono più valere.
    recovery_token = '', email_change = '', email_change_token_new = '', email_change_token_current = '',
    -- L'indirizzo di partenza degli account di prova: il seed li ritrova da qui (supabase/seed/demo.sql).
    raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb)
      || case when before like '%@test.it' and not coalesce(raw_app_meta_data, '{}'::jsonb) ? 'seed_email'
           then jsonb_build_object('seed_email', before) else '{}'::jsonb end,
    updated_at = now()
  where id = target;
  update auth.identities set identity_data = identity_data || jsonb_build_object('email', mail), updated_at = now()
  where user_id = target and provider = 'email';
  delete from auth.one_time_tokens where user_id = target;
  perform master_log_add('email', target, p.full_name);
  return mail;
end;
$$;
revoke all on function public.master_set_email(uuid, text) from public, anon;
grant execute on function public.master_set_email(uuid, text) to authenticated;

-- La password provvisoria annulla anche i link di recupero già spediti: Supabase li tiene in auth.one_time_tokens.
create or replace function public.master_temp_password(target uuid) returns text
language plpgsql security definer set search_path = public as $$
declare
  p profiles%rowtype;
  -- 32 segni senza i, l, o, u: si dettano e si ricopiano senza confonderli. 16 segni = 80 bit.
  signs constant text := '0123456789abcdefghjkmnpqrstvwxyz';
  bytes bytea := extensions.gen_random_bytes(16);
  pw text := '';
begin
  if not public.is_master() then raise exception 'forbidden'; end if;
  select * into p from profiles where id = target;
  if not found then raise exception 'person_not_found'; end if;
  if p.is_master or target = auth.uid() then raise exception 'master_locked'; end if;
  if p.is_demo then raise exception 'demo_no_login'; end if;
  for i in 0..15 loop
    if i > 0 and i % 4 = 0 then pw := pw || '-'; end if;
    pw := pw || substr(signs, (get_byte(bytes, i) & 31) + 1, 1);
  end loop;
  update auth.users set
    encrypted_password = extensions.crypt(pw, extensions.gen_salt('bf', 10)),
    -- Un link di recupero chiesto prima non deve più valere.
    recovery_token = '',
    raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || '{"must_change_password": true}'::jsonb,
    updated_at = now()
  where id = target;
  delete from auth.one_time_tokens where user_id = target;
  delete from auth.sessions where user_id = target;
  perform master_log_add('temp_password', target, p.full_name);
  return pw;
end;
$$;
