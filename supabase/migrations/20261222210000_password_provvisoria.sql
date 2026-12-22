-- Password provvisoria creata dal super amministratore (22/12). Serve quando l'e-mail di recupero non arriva
-- o l'indirizzo non è una casella vera (account di prova). La password esce una volta sola, nella risposta:
-- nel database resta solo l'impronta e nel registro solo il fatto che è stata creata.
-- Chi entra con quella provvisoria deve sceglierne una sua prima di usare l'app (must_change_password).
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
  delete from auth.sessions where user_id = target;
  perform master_log_add('temp_password', target, p.full_name);
  return pw;
end;
$$;
revoke all on function public.master_temp_password(uuid) from public, anon;
grant execute on function public.master_temp_password(uuid) to authenticated;
