-- Sedute registrate: sul server resta la versione modificata per ultima sul dispositivo.
-- La coda del telefono reinvia righe intere (upsert per id). Se due invii si sovrappongono (due schede,
-- due dispositivi, una richiesta rimasta appesa) può arrivare per ultima la versione più vecchia:
-- qui la modifica viene scartata senza errore quando il suo client_updated_at è precedente a quello salvato.

create or replace function public.keep_newest_client_write() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.client_updated_at < old.client_updated_at then
    return null; -- riga più vecchia di quella salvata: nessuna modifica, nessun errore
  end if;
  return new;
end;
$$;

create trigger workout_logs_keep_newest before update on public.workout_logs
  for each row execute function public.keep_newest_client_write();
create trigger set_logs_keep_newest before update on public.set_logs
  for each row execute function public.keep_newest_client_write();
