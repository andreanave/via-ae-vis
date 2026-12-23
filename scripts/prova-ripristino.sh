#!/usr/bin/env bash
# Prova di ripristino: carica una copia aperta con "copia-sicurezza.mjs scarica" in un Supabase locale appena creato
# (supabase start) e controlla che righe e file siano tutti. La lancia copia-sicurezza.yml, ogni domenica o a mano.
#   scripts/prova-ripristino.sh <cartella della copia>
# Variabili: DB_URL, SUPABASE_URL e SUPABASE_SECRET_KEY del Supabase locale.
# Per il ripristino vero su un progetto nuovo si segue docs/COPIE.md.
set -euo pipefail
copia=$1
qui=$(dirname "$0")

# Svuota tabelle: gira solo sul computer locale, mai su un progetto vero.
case "$DB_URL" in *@127.0.0.1:*) ;; *) echo "::error::DB_URL non è un database locale"; exit 1;; esac
case "$SUPABASE_URL" in http://127.0.0.1:*) ;; *) echo "::error::SUPABASE_URL non è locale"; exit 1;; esac

# Degli errori si stampa solo il codice: il testo può contenere dati delle persone.
sql() { psql "$DB_URL" -X -q -v ON_ERROR_STOP=1 -v VERBOSITY=sqlstate "$@" > /dev/null; }

# I lavori programmati si fermano prima di caricare i dati: con gli indirizzi veri chiamerebbero il progetto in uso.
sql -c "select cron.alter_job(jobid, active := false) from cron.job"
sql <<'SQL'
do $$
declare elenco text;
begin
  if exists (select 1 from auth.users) then raise exception 'database con utenti'; end if;
  select string_agg(format('public.%I', tablename), ', ') into elenco from pg_tables where schemaname = 'public';
  execute 'truncate ' || elenco || ' cascade';
end $$;
SQL
sql --single-transaction -c "set session_replication_role = replica" -f "$copia/data.sql" \
  -c "update public.service_config set value = 'http://127.0.0.1:1' where name = 'project_url'"
node "$qui/copia-sicurezza.mjs" confronta "$copia"

node "$qui/copia-storage.mjs" carica "$copia/storage" > /dev/null 2>&1 || { echo "::error::I file non si ricaricano"; exit 1; }
rm -rf "$copia/riletti"
node "$qui/copia-storage.mjs" scarica "$copia/riletti" > /dev/null 2>&1 || { echo "::error::I file ricaricati non si leggono"; exit 1; }
diff -rq -x elenco.json "$copia/storage" "$copia/riletti" > /dev/null || { echo "::error::I file ricaricati non sono uguali"; exit 1; }
echo "File uguali: $(find "$copia/riletti" -type f ! -name elenco.json | wc -l)."
