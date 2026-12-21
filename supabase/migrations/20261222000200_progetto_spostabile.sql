-- L'indirizzo del progetto Supabase sta in un solo punto: i lavori programmati non lo hanno più scritto dentro.
-- La action "Aggiorna il database Supabase" lo riscrive a ogni giro con quello del progetto su cui lavora,
-- quindi su un progetto nuovo i cron chiamano le functions giuste senza toccare le migrazioni.
create table if not exists public.service_config (name text primary key, value text not null);
alter table public.service_config enable row level security;
revoke all on public.service_config from public, anon, authenticated;
insert into public.service_config (name, value)
  values ('project_url', 'https://eizgzpfkumigvfzjaudu.supabase.co') on conflict (name) do nothing;

-- Sveglia una edge function con il gettone interno. La usa solo pg_cron.
create or replace function public.call_edge_function(path text)
returns bigint
language plpgsql security definer set search_path = public as $$
declare base text := (select rtrim(value, '/') from service_config where name = 'project_url');
begin
  if base is null then return null; end if;
  return net.http_post(url := base || '/functions/v1/' || path,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-avvisi', public.avvisi_token()),
    body := '{}'::jsonb);
end;
$$;
revoke all on function public.call_edge_function(text) from public, anon, authenticated;

do $$
declare j record;
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  for j in select * from (values
    ('avvisi-invia', 'select public.call_edge_function(''avvisi?azione=invia'') where public.avvisi_pending()'),
    ('google-sync', 'select public.call_edge_function(''google?azione=sync'') where public.google_sync_pending()')) v(name, cmd)
  loop
    -- Stesso nome: cron.schedule aggiorna il lavoro esistente. Senza i secondi, ogni minuto.
    begin
      perform cron.schedule(j.name, '10 seconds', j.cmd);
    exception when others then
      perform cron.schedule(j.name, '* * * * *', j.cmd);
    end;
  end loop;
end $$;
