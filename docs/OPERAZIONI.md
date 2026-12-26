# Comandi, configurazione e lavori ricorrenti

## Sviluppo

Serve Node 22.

```bash
npm ci
npm run dev                                  # app in locale (usa il Supabase online: solo account di prova)
npm test                                     # tutti i test
npx vitest run tests/rls.test.js             # un solo file
npm run build && npm run preview             # versione di produzione su http://localhost:4173
```

Per usare un altro progetto Supabase senza toccare il codice:

```bash
VITE_SUPABASE_URL=https://<ref>.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=<chiave publishable> npm run dev
```

## Cosa parte da solo

| Workflow | Quando | Fa |
|---|---|---|
| `ci.yml` | PR verso `main` o `ai/review`, se non cambia solo documenti | test e build, senza segreti |
| `deploy.yml` | push su `main` | test, build e pubblicazione su Cloudflare Pages |
| `accesso.yml` | solo a mano | indirizzi ammessi, posta in uscita ed e-mail di Supabase Auth; senza spunte dice solo cosa cambierebbe ([MIGRAZIONE.md](MIGRAZIONE.md), C) |
| `database.yml` | cambia `supabase/migrations/**` | test, poi `supabase db push` |
| `functions.yml` | cambia `supabase/functions/**` | pubblica le functions, crea le chiavi VAPID se mancano, collega il bot |
| `seed.yml` | solo a mano | si ferma se un account è già di una persona vera; altrimenti carica i dati di prova sul progetto scritto nel file (non segue `SUPABASE_PROJECT_REF`) |
| `solo-documenti.yml` | PR verso `ai/review` | accetta solo documenti |

Tutti tranne CI e `solo-documenti.yml` usano i segreti della repository e partono solo da `main`. Si rilanciano a mano da **Actions › Run workflow**.

**Minuti**: con la repository privata sul piano gratuito sono 2.000 al mese, in comune con le altre repository private; ogni lavoro si arrotonda
al minuto intero. Finiti i minuti si fermano pubblicazioni **e copie di sicurezza** fino al mese dopo. Indicativamente: PR 3-4 minuti a invio,
pubblicazione 3-4, migrazioni 3, copie circa 370 al mese. Si controllano in GitHub › Settings (account) › Billing and licensing › Usage.
Per stare larghi: raccogliere le modifiche in poche PR e pubblicarle insieme.

## Servizi e segreti

Qui ci sono solo i nomi. I valori non vanno mai scritti in repository, chat o documenti.

**GitHub › Settings › Secrets and variables › Actions › Repository secrets**

Fino al 25/12/2026 stavano nell'ambiente `produzione`, che sul piano gratuito vale solo per le repository pubbliche.
Senza ambiente li può usare ogni workflow, da qualunque ramo: può scrivere sulla repository solo chi ha bisogno di pubblicare.

| Nome | A cosa serve | Come si rifà |
|---|---|---|
| `SUPABASE_ACCESS_TOKEN` | La CLI pubblica database, functions e seed | Supabase › Account › Access Tokens. È personale e **può scadere** |
| `SUPABASE_DB_PASSWORD` | Migrazioni | Supabase › Database › Settings › Reset password |
| `R2_ENDPOINT`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | Copie di sicurezza | Cloudflare › R2 › API Tokens ([COPIE.md](COPIE.md)) |
| `BACKUP_PASSWORD` | Apre le copie di sicurezza | **Non si rifà**: la conserva il proprietario fuori da GitHub |
| `TELEGRAM_BOT_TOKEN` | Bot | @BotFather › `/token` o `/revoke` |
| `SMTP_USER`, `SMTP_PASS` | Posta in uscita | Brevo › SMTP e API › chiave SMTP nuova, poi `accesso.yml` |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_TOKEN` | Pubblicare sul dominio | Cloudflare › API Tokens, solo Account › Cloudflare Pages › Edit |

Variabili GitHub, non segrete, della repository (non dell'ambiente):

| Nome | A cosa serve | Se manca |
|---|---|---|
| `SUPABASE_PROJECT_REF` | progetto su cui lavorano le Action, dalla PR 250 | quello di origine |
| `CLOUDFLARE_PAGES_PROJECT` | nome del progetto Pages | `deploy.yml` si ferma |
| `APP_URL` | indirizzo principale nuovo | `accesso.yml` si ferma |
| `STUDIO_DOMAIN`, `STUDIO_ADDRESSES` | `navelab.it` e gli indirizzi degli studi, separati da virgole | link sull'indirizzo principale |
| `MAIL_FROM`, `MAIL_NAME` | mittente delle e-mail | `noreply@navelab.it` e «PhysioGraph» |

**Supabase › Edge Functions › Secrets**

| Nome | A cosa serve | Come si rifà |
|---|---|---|
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | Web Push | Le crea `functions.yml`. Rifarle **spegne le notifiche di tutti** finché ognuno non le riattiva |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | Bot | Li imposta `functions.yml`, il secondo cambia a ogni giro |
| `MAIL_HOOK_SECRET`, `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`, `MAIL_NAME` | E-mail a nome dello studio (`posta`) | Li imposta `accesso.yml` dai segreti di GitHub: non si scrivono a mano |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google Calendar | Google Cloud › Credenziali. App OAuth **pubblicata**: in modalità test i permessi durano 7 giorni |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | IA | Cloudflare › API Tokens, solo permesso Workers AI |
| `AI_MEAL_MODEL` | Modello IA | testo, predefinito `@cf/google/gemma-4-26b-a4b-it` |
| `AI_MEAL_ENABLED` | Interruttore generale dell'IA | `false`, `mock` (risposte finte) o `true` |
| `APP_URL` | Indirizzo dell'app nei link di Telegram, push e Google | da impostare quando l'indirizzo cambia, con `/` finale |
| `YOUTUBE_API_KEY` | Facoltativo, ricette da YouTube | Google Cloud › YouTube Data API v3 |

`SUPABASE_URL` e le chiavi di servizio le mette Supabase. La chiave `publishable` in `src/config/supabase.js` è pubblica
per natura: protegge la RLS. Il gettone `x-avvisi` sta nella tabella `service_tokens` e nasce con le migrazioni.

**Impostazioni fatte a mano nei pannelli (non stanno nel codice)**

- Supabase › Authentication › URL Configuration: Site URL = indirizzo dell'app; Redirect URLs = `<indirizzo app>**`.
- Supabase › Authentication › Email: conferma e-mail, modelli e SMTP. Oggi c'è l'SMTP di prova, circa 2 e-mail l'ora.
- Google Cloud › client OAuth: redirect `https://<ref>.supabase.co/functions/v1/google`; permesso `calendar.app.created`.
- GitHub: segreti e variabili della repository. Le protezioni dei rami non valgono nelle repository private del piano gratuito: `main` si cambia solo con una PR per regola nostra.
- Telegram: i gruppi si collegano dall'app (Collegamenti › Collega › Apri Telegram), che aggiunge il bot come amministratore; in alternativa
  `/collega CODICE`. Comandi, descrizione e webhook del bot li imposta `functions.yml`; nome e foto si cambiano solo da @BotFather
  (`/setname`, `/setuserpic`). I testi del bot stanno in `supabase/functions/_shared/telegramText.js`.

## Pubblicare

1. PR in bozza, CI verde, OK del proprietario.
2. Unire. Se ci sono più PR: prima quelle con migrazioni dal numero più basso.
3. Controllare le Action: «Pubblica l'app», e se toccati database, functions, seed.
4. Aprire l'app: menu del cerchio, data della versione. Sul telefono: «Cerca aggiornamenti», oppure uscire e rientrare.

Tornare indietro: `git revert` della PR per il codice. Una migrazione applicata non si toglie: si scrive quella che corregge.

## Nuova migrazione

```bash
git fetch origin
git ls-tree --name-only origin/main supabase/migrations/ | tail -3
gh api 'repos/<owner>/<repo>/pulls?state=open&per_page=100' --jq '.[] | "\(.number) \(.head.ref)"'
```

Nome `AAAAMMGGHHMMSS_descrizione.sql`, più alto di **tutte** quelle su `main` e nelle PR aperte: `db push` rifiuta i numeri
fuori ordine o doppi. Permessi espliciti (`grant … to authenticated`): senza, l'app riceve «permission denied».

## Utenti

- Nuovo atleta o professionista: invito dall'app, non dal pannello Supabase.
- **Chi usa già l'app con un indirizzo di prova**: non un invito nuovo (nascerebbe un secondo account vuoto) ma
  Gestione › Persone › Aiuta a entrare › **Link di attivazione**. Sceglie la password e ritrova tutto. Il link vale 7 giorni e una volta sola.
- Chi ha già un indirizzo vero lo cambia da solo in «E-mail e password»: conferma dalla vecchia e dalla nuova casella, account e storico restano.
- **Nessuno** riceve le e-mail di accesso: Supabase › Edge Functions › `posta` › Logs. Intanto «Configura l'accesso» con «Salva le modifiche» e senza
  «E-mail a nome dello studio» le fa ripartire dall'SMTP di Supabase.
- Una persona non riceve le e-mail: Brevo › E-mail transazionali › Contatti bloccati, e sbloccarla. Brevo aggiunge da solo «Annulla iscrizione» anche alle
  e-mail di servizio (si toglie solo con il piano Enterprise) e chi lo tocca può non ricevere più nemmeno i recuperi della password. Intanto si entra
  con la password provvisoria dalla Gestione.
- Telefono dei codici perso: un coach, Gestione › Persone › Aiuta a entrare › «Togli il codice dal telefono». Il master, dall'SQL Editor di Supabase:
  `delete from auth.mfa_factors where user_id = (select id from public.profiles where is_master);`
- Se dopo un cambio l'app rispondesse a tutti con un errore di accesso, il controllo prima delle richieste si spegne con
  `alter role authenticator reset pgrst.db_pre_request; notify pgrst, 'reload config';`
- Eliminare davvero una persona (richiesta di cancellazione), dopo una copia di sicurezza e tutto insieme nell'SQL Editor:
  `begin; select set_config('app.delete_person', '<id>', true); delete from auth.users where id = '<id>'; commit;`
  Un coach porta via anche le schede dei suoi atleti: prima spostarli dalla Gestione. I file nello storage si tolgono a parte.
- Ruoli, disattivazioni, studi: Gestione del master.
- **Richiesta di cancellazione**: compare in Panoramica › Da sistemare. Sentire lo studio, poi scheda della persona › ELIMINA. Risposta entro 30 giorni.
- Studio nuovo: Gestione › Persone › Invita › Un coach o uno studio › «Crea uno studio nuovo». Chi accetta ne diventa titolare.
- Qualcosa non torna (accesso bloccato, atleta nello studio sbagliato, date future, account doppi): Gestione › Piattaforma › Controlli. Le correzioni passano
  dalle funzioni `master_*` e restano nel registro; non correggere i dati a mano dal pannello Supabase.
- Studio di prova: «Studio Nova» (Dott. Stefano Franchino) con gli atleti inventati. Vis Æ Vis tiene solo gli account usati da persone vere.
- Account di prova e dati finti: `supabase/seed/demo.sql`, senza password (nemmeno cifrate): si danno da Gestione › Persone › Aiuta a entrare › Password dimenticata.
  L'e-mail di accesso si cambia da lì con «Cambia e-mail»; il seed ritrova gli account spostati da `seed_email` nei metadati. Gli account usati davvero dal
  proprietario non ricevono dati finti.
- Provando sull'app online: guardare prima cosa c'è già in quella giornata e annullare solo ciò che si è creato.

## Letture utili sul database

```sql
select max(version), count(*) from supabase_migrations.schema_migrations;
select jobname, schedule, active, command from cron.job;
select id, public, file_size_limit from storage.buckets;
select tablename from pg_tables where schemaname = 'public' and not rowsecurity;  -- deve essere vuoto
select tablename from pg_publication_tables where pubname = 'supabase_realtime';
```

Per gli avvisi di sicurezza e prestazioni: Supabase › Advisors.

Conteggio dei dati, da fare prima e dopo uno spostamento o un cambio di account e confrontare (sola lettura). Con l'id di un atleta al posto
di `<id>` conta solo i suoi; togliendo `where athlete_id = %L` e il valore, conta tutto:

```sql
select c.table_name, (xpath('/row/n/text()', query_to_xml(
  format('select count(*) n from public.%I where athlete_id = %L', c.table_name, '<id>'), false, true, '')))[1]::text::int as righe
from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
where c.table_schema = 'public' and c.column_name = 'athlete_id' and t.table_type = 'BASE TABLE' order by 1;
```

## Copie di sicurezza

La copia automatica ogni 6 ore, cifrata e fuori da Supabase, è descritta in [COPIE.md](COPIE.md): attivazione, controlli e ripristino.
Il piano gratuito non ha backup automatici e i file dello storage non stanno in nessun backup del database, nemmeno con Pro.
Per una copia a mano (contiene dati di salute: cartella cifrata, mai su GitHub):

```bash
# codice, con tutti i branch
git clone --mirror https://github.com/<owner>/via-ae-vis.git && git -C via-ae-vis.git bundle create ../via-ae-vis.bundle --all

# database (serve Docker); OLD_DB_URL = stringa «Session pooler» del pannello Connect
supabase db dump --db-url "$OLD_DB_URL" -f roles.sql --role-only
supabase db dump --db-url "$OLD_DB_URL" -f schema.sql
supabase db dump --db-url "$OLD_DB_URL" -f data.sql --use-copy --data-only -x storage.buckets_vectors -x storage.vector_indexes

# file dello storage
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SECRET_KEY=<chiave segreta> node scripts/copia-storage.mjs scarica ./copia-storage
```

## Guasti già visti

| Sintomo | Causa e rimedio |
|---|---|
| Action «Invalid access token» | `SUPABASE_ACCESS_TOKEN` scaduto: rifarlo, poi rilanciare database, functions e seed |
| `db push` rifiuta la migrazione | numero fuori ordine: rinumerarla in una nuova PR |
| Errore 502 di Supabase in una Action | temporaneo: rilanciare |
| `setup-cli` in errore di limite | la versione deve restare fissa, non `latest` |
| Telefono con la versione vecchia | Dal 24/12 la versione nuova entra da sola in pochi secondi (`skipWaiting` in `vite.config.js`, momento della ricarica in `src/lib/appUpdate.js`). Se resta vecchia: menu del cerchio › «Cerca aggiornamenti», oppure eliminare i dati del sito dal browser |
| Inviti che non arrivano | limite dell'SMTP di prova: aspettare o configurare un SMTP vero |
| Progetto Supabase fermo | piano gratuito: pausa dopo 7 giorni senza uso, si riattiva dal pannello |
| Notifiche assenti su iPhone | l'app va aggiunta alla schermata Home, iOS 16.4 o successivo |
| L'IA risponde sempre con errore | quota giornaliera finita (si azzera a mezzanotte UTC) o `AI_MEAL_ENABLED` spento |
