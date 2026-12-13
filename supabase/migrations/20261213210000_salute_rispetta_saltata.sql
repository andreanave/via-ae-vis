-- Revisione Codex della PR 210 (13/12): una voce del report saltata per oggi ({"v": null, "status": "skipped"})
-- non viene più sovrascritta dal dato di Salute che arriva dopo. Stessa funzione di 20261205000300, con un controllo in più.
create or replace function public.health_refresh(ath uuid, d date, m text) returns void
language plpgsql volatile security definer set search_path = public as $$
declare src text; val numeric; mom text; fkey text; cell jsonb;
begin
  -- Se più app mandano la stessa metrica, vale quella che ha scritto per ultima.
  select source into src from health_samples where athlete_id = ath and day = d and metric = m
    order by received_at desc, recorded_at desc limit 1;
  if src is null then return; end if;
  select case
      when m in ('steps', 'active_kcal', 'sleep_hours') then sum(value)
      when m = 'weight' then (array_agg(value order by recorded_at))[1]
      else avg(value) end
    into val from health_samples where athlete_id = ath and day = d and metric = m and source = src;
  val := round(val, case when m in ('steps', 'active_kcal', 'resting_hr') then 0 when m = 'weight' then 1 else 2 end);
  insert into health_daily (athlete_id, day, metric, value, source) values (ath, d, m, val, src)
    on conflict (athlete_id, day, metric) do update set value = excluded.value, source = excluded.source, updated_at = now();

  mom := case m when 'steps' then 'evening' when 'weight' then 'morning' when 'sleep_hours' then 'morning' end;
  if mom is null then return; end if;
  fkey := m;
  insert into daily_entries (athlete_id, day, moment) values (ath, d, mom) on conflict (athlete_id, day, moment) do nothing;
  select "values" -> fkey into cell from daily_entries where athlete_id = ath and day = d and daily_entries.moment = mom;
  -- Voce saltata dall'atleta per quel giorno (13/12): resta saltata anche se poi arriva un dato da Salute.
  if cell is not null and cell ->> 'status' = 'skipped' and cell ->> 'v' is null then
    return;
  end if;
  if cell is not null and cell ->> 'v' is not null
     and (coalesce(cell ->> 'source', 'manual') <> 'health' or coalesce((cell ->> 'edited')::boolean, false)) then
    return;
  end if;
  update daily_entries set "values" = "values" || jsonb_build_object(fkey, jsonb_build_object('v', val, 'source', 'health', 'edited', false)),
      updated_at = now()
    where athlete_id = ath and day = d and daily_entries.moment = mom;
end;
$$;
