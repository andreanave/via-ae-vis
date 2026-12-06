-- Google Calendar, rilettura periodica (rilievo di Codex sulla #130): dopo un giro riuscito la riga resta in coda
-- con la prossima lettura fra 15 minuti, così uno spostamento o un annullamento fatto su Google arriva in agenda
-- anche senza modifiche nell'app. Dopo troppi errori di fila si riprova ogni 6 ore invece di fermarsi del tutto.
create or replace function public.google_sync_result(u uuid, err text default null, cal text default null, lease timestamptz default null)
returns void
language plpgsql volatile security definer set search_path = public as $$
declare fails int;
begin
  if err = 'revocato' then
    delete from google_accounts where user_id = u;
    delete from google_sync_queue where user_id = u;
    return;
  end if;
  update google_accounts set last_sync_at = case when err is null then now() else last_sync_at end,
    last_error = left(err, 200), calendar_id = coalesce(cal, calendar_id),
    fail_count = case when err is null then 0 else fail_count + 1 end
  where user_id = u returning fail_count into fails;
  if fails is null then return; end if;
  update google_sync_queue q set due_at = now() + case
      when err is null then interval '15 minutes'
      when fails > 24 then interval '6 hours'
      else make_interval(mins => least(60, power(2, greatest(fails, 1) - 1)::int)) end
  where q.user_id = u and (q.due_at = lease or (lease is null and q.due_at > now() + interval '1 minute'));
end;
$$;

-- Account già collegati senza riga in coda: rientrano nella rilettura periodica.
insert into public.google_sync_queue (user_id, due_at)
  select g.user_id, now() from public.google_accounts g
  where not exists (select 1 from public.google_sync_queue q where q.user_id = g.user_id);

revoke all on function public.google_sync_result(uuid, text, text, timestamptz) from public, anon, authenticated;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.google_sync_result(uuid, text, text, timestamptz) to service_role;
  end if;
end $$;
