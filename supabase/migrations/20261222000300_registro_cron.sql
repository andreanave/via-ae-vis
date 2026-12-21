-- pg_cron scrive una riga di registro a ogni giro e non le toglie mai: circa 7 MB al giorno, l'80% del database.
-- Sono solo orari ed esiti dei lavori programmati, nessun dato di atleti o coach.
-- Il registro riparte da vuoto e ogni notte si tengono gli ultimi 3 giorni.
do $$
begin
  if not exists (select 1 from pg_extension where extname = 'pg_cron') then return; end if;
  perform cron.schedule('pulizia-registro', '17 3 * * *',
    $c$delete from cron.job_run_details where coalesce(end_time, start_time) < now() - interval '3 days'$c$);
  truncate cron.job_run_details;
end $$;
