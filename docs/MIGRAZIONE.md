# Spostare il progetto

Quattro spostamenti indipendenti. Farne **uno alla volta** e verificare prima di passare al successivo.

| Sezione | Cosa cambia | Impatto sugli utenti |
|---|---|---|
| [A](#a-altro-account-claude) | Account o progetto Claude | nessuno |
| [B](#b-altro-account-github-o-repository-privata) | Proprietario o visibilità della repository | nessuno, oppure indirizzo nuovo |
| [C](#c-altro-indirizzo-dellapp-dominio-o-cloudflare) | Dominio, GitHub Pages → Cloudflare | app da reinstallare, notifiche da riattivare |
| [D](#d-altro-progetto-supabase) | Database, accessi, file, functions | nuovo accesso per tutti, finestra di fermo |

> **Stato**: procedura scritta il 21/12/2026 su codice e documentazione ufficiale. Nessuna migrazione è stata eseguita.
> La sezione D va provata prima su un progetto vuoto. Piani e limiti dei servizi vanno ricontrollati al momento.

**Se cambia solo l'intestatario di Supabase, la sezione D non serve.** Il progetto si trasferisce a un'altra organizzazione da
Supabase › Project Settings › General › Transfer project: restano uguali indirizzo, chiavi, dati, utenti e file. Serve essere
owner dell'organizzazione di partenza e membro di quella di arrivo. La regione non cambia. Dopo il trasferimento rifare
`SUPABASE_ACCESS_TOKEN` con il nuovo account.
([guida](https://supabase.com/docs/guides/platform/project-transfer))

## Prima di qualunque spostamento

- [ ] Nessuna PR a metà e Action verdi su `main`.
- [ ] Copia di codice, database e file ([OPERAZIONI.md › Copie di sicurezza](OPERAZIONI.md#copie-di-sicurezza)), aperta e controllata.
- [ ] Proprietario con accesso a GitHub, Supabase, Google Cloud, Cloudflare e BotFather.
- [ ] Ultima migrazione su `main` uguale all'ultima applicata sul database.
- [ ] Atleti avvisati di aprire l'app con la rete, così le code offline si svuotano.

## A. Altro account Claude

Repository e servizi non cambiano. Si perdono chat, memoria, documenti e file legati al vecchio account.

1. Dal vecchio account scaricare il pacchetto riservato `guida-migrazione` e i file del progetto che servono.
2. Nel nuovo account creare il progetto, collegare GitHub e Supabase, caricare il pacchetto.
3. Incollare istruzioni e primo messaggio da [RIPARTIRE.md](RIPARTIRE.md).
4. Controllare che Claude legga il codice, apra una PR di prova in bozza e legga il database.
5. Solo dopo, scollegare il vecchio account da GitHub (Settings › Applications) e da Supabase (Account › Authorized Apps).

## B. Altro account GitHub o repository privata

### Trasferire la repository

1. Settings › General › Transfer ownership. Si portano dietro storia, PR, issue e segreti; i vecchi link della repository reindirizzano.
   **GitHub Pages non reindirizza**: l'indirizzo diventa `https://<nuovo owner>.github.io/via-ae-vis/`, quindi va fatta anche la sezione C.
   ([guida](https://docs.github.com/en/repositories/creating-and-managing-repositories/transferring-a-repository))
2. Non creare più una repository con il vecchio nome nel vecchio account: cancellerebbe i reindirizzamenti.
3. Ricontrollare a mano: segreti e variabili della repository, app GitHub di Claude installata; se è pubblica, anche i ruleset.
4. `git remote set-url origin https://github.com/<nuovo owner>/via-ae-vis.git`
5. Rilanciare a mano `deploy.yml`, poi `database.yml` (non deve trovare niente da applicare).

### Copiarla in una repository nuova

Solo se il trasferimento non è possibile: PR e issue non passano.

```bash
git clone --mirror https://github.com/<owner>/via-ae-vis.git && cd via-ae-vis.git
git push https://github.com/<nuovo owner>/via-ae-vis.git 'refs/heads/*:refs/heads/*' 'refs/tags/*:refs/tags/*'
```

Poi vanno ricreati segreti e variabili come in [OPERAZIONI.md](OPERAZIONI.md#servizi-e-segreti).
Il primo push su `main` fa partire le Action: caricare i segreti dopo aver deciso se è quello il momento.

### Renderla privata

Scelta fatta (Nave 25/12/2026): privata restando su GitHub **Free**. Rispetto a una pubblica si perde:

- l'ambiente `produzione`: i suoi segreti vengono ignorati, quindi vanno prima ricreati come segreti della repository;
- la protezione dei rami;
- GitHub Pages: il vecchio indirizzo `github.io`, con l'avviso di passaggio ai nuovi, si spegne;
- i minuti illimitati delle Action ([OPERAZIONI.md](OPERAZIONI.md#cosa-parte-da-solo)).

L'app su `navelab.it` sta su Cloudflare e non si ferma. ([ambienti](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments),
[visibilità](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/setting-repository-visibility))

Ordine sicuro:

1. Chi usa ancora il vecchio indirizzo apre quello nuovo con la rete, così ciò che è rimasto sul telefono arriva.
2. Creare gli undici segreti in Settings › Secrets and variables › Actions › **Repository secrets**, con gli stessi nomi
   ([elenco](OPERAZIONI.md#servizi-e-segreti)). GitHub non fa rileggere quelli vecchi: quelli non conservati si rifanno.
   `BACKUP_PASSWORD` deve essere **la stessa di prima**, altrimenti le copie e i file già caricati non si aprono con quella nuova.
3. Unire la PR che toglie `environment: produzione` dai workflow. Lanciare a mano «Copia di sicurezza» e controllare «Pubblica l'app».
4. Solo con le Action verdi: Settings › General › Danger Zone › Change visibility › Private.
5. Rilanciare a mano le stesse due Action, poi togliere l'ambiente `produzione` se GitHub lo mostra ancora.

Rendere privata la repository non cancella le copie già fatte da altri: segreti finiti nella storia vanno rifatti.
Tornando pubblica, GitHub rende di nuovo disponibili ambiente e protezioni di prima.

## C. Altro indirizzo dell'app (dominio o Cloudflare)

L'indirizzo è l'identità dell'app installata. Cambiandolo ognuno deve riaprire, accedere, aggiungere di nuovo l'app alla Home e
riattivare le notifiche; ciò che non era sincronizzato resta sul vecchio indirizzo. **Conviene farlo prima degli atleti veri.**

Scelta fatta (Nave 23-25/12/2026): Cloudflare Pages, dominio `navelab.it`, indirizzi a un solo livello perché il certificato gratuito
non copre `x.coaching.navelab.it`. Una sola app e un solo database: `physiograph.navelab.it` è l'indirizzo principale (fino al 26/12 era `coaching.`), `visaevis.navelab.it`
e `nova.navelab.it` mostrano il marchio dello studio già dall'accesso (`studios.address`).

**Prima**

1. OVH: sostituire i nameserver con i due indicati da Cloudflare e aspettare che il dominio risulti attivo.
2. Cloudflare: solo il token e l'id dell'account (punto 4). Il progetto Pages lo crea la prima pubblicazione, con `main` come ramo di produzione:
   dal pannello non si può scegliere. Pubblica la Action dopo i test, Cloudflare non costruisce niente.
   L'indirizzo `*.pages.dev` del progetto resta raggiungibile: non darlo a nessuno.
3. Brevo: dominio `navelab.it` verificato con i record DNS richiesti (DKIM e DMARC), mittente `noreply@navelab.it`, chiave SMTP.
   Il tracciamento dei clic non si spegne sul piano gratuito: Brevo riscrive il link del pulsante e lo fa passare da un suo sito. Scegliere
   «Tracciamento anonimo: Sì». L'indirizzo scritto per esteso sotto il pulsante è solo testo e serve se il pulsante non funziona.
4. GitHub › Settings › Secrets and variables › Actions, **variabili della repository** (non dell'ambiente): `APP_URL=https://physiograph.navelab.it`,
   `CLOUDFLARE_PAGES_PROJECT`, `STUDIO_DOMAIN=navelab.it`, `STUDIO_ADDRESSES=visaevis,nova`. Segreti della repository:
   `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_PAGES_TOKEN` (solo permesso Account › Cloudflare Pages › Edit), `SMTP_USER`, `SMTP_PASS`.
   `STUDIO_DOMAIN` va messa solo quando gli indirizzi degli studi si aprono: da quel momento gli inviti li usano.
5. Copia di sicurezza ([COPIE.md](COPIE.md)) e conteggio dei dati ([OPERAZIONI.md](OPERAZIONI.md#letture-utili-sul-database)), da rifare alla fine.

**Accendere il nuovo senza spegnere il vecchio**

6. Actions › Pubblica l'app (`deploy.yml`) › Run workflow: crea il progetto e pubblica anche lì. Poi, in Cloudflare › Workers e Pages ›
   progetto › Custom domains: `physiograph.navelab.it`, `coaching.navelab.it`, `visaevis.navelab.it`, `nova.navelab.it` (il record DNS lo aggiunge il pannello).
7. Actions › **Configura l'accesso**, prima senza spunte: dice cosa cambierebbe. Poi con «Salva le modifiche»: aggiunge gli indirizzi ammessi
   (non ne toglie), collega la posta e carica le e-mail in italiano (`supabase/functions/_shared/accessMail.js`).
   Con «E-mail a nome dello studio» accesa le manda la function `posta`: la Action la prova prima di accenderla e, se non riesce a usare
   la posta, si ferma senza cambiare niente. Per tornare al mittente unico: rilanciarla con «Salva le modifiche» e quella casella spenta.
   Da qui le e-mail partono davvero: `test.it` è un dominio di altri, l'app non manda recuperi a quegli indirizzi.
   Gli avvisi «password cambiata» ed «e-mail cambiata» li manda Supabase da solo: la Action li tiene spenti finché resta un account su `test.it`.
   Spostati tutti (link di attivazione, o Gestione › Cambia e-mail per quelli di prova), rilanciarla per accenderli.
8. Prima e-mail vera, a una casella propria: il pulsante, riscritto da Brevo, deve arrivare all'app con `token_hash`, `type` e, negli inviti, `invito`
   intatti; l'indirizzo per esteso deve essere ancora quello di `navelab.it` e funzionare copiato. Se il pulsante perde pezzi, cambiare fornitore di posta.
   Poi provare sul nuovo indirizzo: accesso, invito vero, recupero password, cambio e-mail, installazione su iPhone e Android, notifica di prova.

**Passare**

9. Account usati da persone vere: link di attivazione uno alla volta ([OPERAZIONI.md](OPERAZIONI.md#utenti)). Stesso account, quindi stesso storico.
   Comincia il proprietario con il suo e controlla i conteggi, poi gli altri.
10. **Configura l'accesso** con entrambe le spunte: il nuovo indirizzo diventa la Site URL e `APP_URL` delle functions (link di Telegram e Google Calendar).
11. Fatto il 25/12/2026, quando `deploy.yml` pubblicava anche su GitHub Pages, con la variabile `MOVED_TO=https://coaching.navelab.it/`: il vecchio indirizzo (`src/app/MovedPage.jsx`) spedisce i dati rimasti
    sul telefono, poi manda ciascuno al suo studio (`moved_address`) o a `coaching`, e da lì a `physiograph`; inviti e link di attivazione vecchi passano da soli.
12. Aggiornare i valori di riserva nel codice: `grep -rn "github.io" src supabase/functions docs README.md`.
    Anche logo e icona degli studi sono indirizzi completi nella tabella `studios`: controllare che non puntino al vecchio sito
    (per Vis Æ Vis li sposta la migrazione 20261227110000, da applicare prima di spegnere GitHub Pages).
13. Dopo qualche settimana togliere a mano il vecchio indirizzo dai Redirect URLs di Supabase.

**Da coaching a physiograph** (Nave 26/12). `physiograph.navelab.it` mostra la vetrina a chi non è entrato, l'accesso e la Gestione del master.
L'ordine conta: con `APP_URL` sul nuovo indirizzo, chi apre `coaching.` viene mandato lì, quindi deve già rispondere.

1. Cloudflare › Workers e Pages › progetto › Custom domains: aggiungere `physiograph.navelab.it` e aspettare «Active». `coaching.navelab.it` resta: serve
   ai link già mandati e a spedire i dati rimasti sul telefono.
2. GitHub, variabili della repository: `APP_URL=https://physiograph.navelab.it`. `MOVED_TO` non si usa più: il vecchio `github.io` non si aggiorna, manda a `coaching.` e da lì si arriva.
3. Pubblicare (`deploy.yml`), poi «Configura l'accesso» con entrambe le spunte: indirizzo ammesso, Site URL e link di Telegram e Google.
4. Provare: vetrina da fuori, accesso del master, recupero password, `coaching.` che porta al nuovo. Chi aveva l'app di `coaching.` la reinstalla.

Per tornare indietro basta la variabile sul vecchio indirizzo e gli stessi passi 3 e 4.

**Cache del dominio**: Cloudflare › navelab.it › Caching › Configuration › Browser Cache TTL va su «Respect Existing Headers».
Con le 4 ore di partenza Cloudflare sostituisce le durate più corte di `public/_headers` sui file `.js`: i browser tengono una copia
vecchia di `sw-notifiche.js` (le notifiche), e di `sw.js` quelli che non lo ricontrollano a ogni aggiornamento.
Controllo: `curl -I https://visaevis.navelab.it/sw.js` deve dire `cache-control: no-cache`.

**Studio nuovo**: indirizzo in Custom domains su Cloudflare, aggiunto a `STUDIO_ADDRESSES`, «Configura l'accesso», poi Gestione › Studi › «Indirizzo dello studio».
Ogni indirizzo è un'app installata a sé: cambiarlo obbliga a reinstallarla. L'app installata si chiama PhysioGraph con la sua icona;
solo da `visaevis.` ha nome e icona di Vis Æ Vis, che stanno in `src/config/brand.js` (`STUDIO`).

Ritorno indietro: variabile `APP_URL` con il vecchio indirizzo completo di cartella (`https://<utente>.github.io/<repository>/`), poi «Configura l'accesso» con entrambe le spunte. Il vecchio sito non si aggiorna più e si spegne con la repository privata (sezione B): per riaverlo servono la repository pubblica e il `deploy.yml` precedente.

## D. Altro progetto Supabase

Serve per cambiare regione o account quando il trasferimento non basta. Oggi: Postgres 17, regione `eu-west-1` (Irlanda), circa 10 MB di
dati veri; il resto dello spazio è quasi tutto il registro dei lavori pg_cron.

**La struttura si ricrea con le migrazioni, i dati arrivano dal dump.** Così trigger su `auth`, regole dello storage, bucket, tempo reale e
lavori programmati nascono dal codice, e la storia delle migrazioni è già giusta.

| Passa da solo | Va rifatto a mano |
|---|---|
| struttura, RLS, bucket, tempo reale, cron (migrazioni) | file dello storage |
| dati, utenti e password cifrate (dump) | segreti delle functions |
| edge functions (Action) | impostazioni Auth, SMTP, modelli e-mail |
| | redirect di Google, webhook di Telegram |

### D1. Preparare

1. Creare il progetto: stessa versione di Postgres (17), regione europea. Con Free sono ammessi due progetti attivi.
2. In Database › Extensions attivare `pg_cron` e `pg_net` **prima** delle migrazioni: senza, i lavori programmati non nascono.
3. Installare Supabase CLI alla versione usata nelle Action, Docker, `psql` 17.
4. In una cartella cifrata fuori dalla repository, con le stringhe «Session pooler» del pannello Connect:

```bash
export OLD_REF=<ref vecchio> NEW_REF=<ref nuovo>
export OLD_DB_URL='<stringa del vecchio>' NEW_DB_URL='<stringa del nuovo>'
```

### Dove sta l'indirizzo del progetto (dalla PR 250)

- Workflow `database.yml` e `functions.yml`: variabile GitHub `SUPABASE_PROJECT_REF`
  (Settings › Secrets and variables › Actions › Variables). Se manca, vale il progetto di origine.
- `seed.yml` (dati di prova): indirizzo di origine **scritto fisso**, la variabile non lo sposta. Ogni modifica a quel file su `main`
  lo fa partire: correggerlo solo quando si vogliono davvero ricaricare i dati di prova, oppure toglierlo.
- Lavori programmati: tabella `public.service_config`, riga `project_url`, riscritta da `database.yml` a ogni giro.
- App: `src/config/supabase.js`. CLI: `supabase/config.toml`.

Se la PR 250 non è su `main`, i lavori `avvisi-invia` e `google-sync` hanno l'indirizzo scritto dentro e serve una migrazione che li riprogrammi.

### D2. Struttura sul progetto nuovo

Dal computer, così la produzione resta sul vecchio mentre si prepara il nuovo:

```bash
supabase login
supabase link --project-ref "$NEW_REF"
supabase db push --db-url "$NEW_DB_URL"
psql "$NEW_DB_URL" -c "select cron.alter_job(jobid, active := false) from cron.job;"
```

L'ultimo comando ferma i lavori programmati finché dati e indirizzi non sono a posto. **Non** lanciare `seed.yml` sul progetto nuovo.

### D3. Dati, in una finestra in cui nessuno usa l'app

1. Fermare i lavori del progetto vecchio, per non spedire due volte: stesso comando `cron.alter_job` con `$OLD_DB_URL`.
2. Esportare. Bucket e oggetti si escludono perché i primi ci sono già e i secondi arrivano con i file:

```bash
supabase db dump --db-url "$OLD_DB_URL" -f data.sql --use-copy --data-only \
  -x storage.buckets -x storage.objects -x storage.buckets_vectors -x storage.vector_indexes
grep -E '^COPY ' data.sql | cut -d'(' -f1     # attese solo tabelle public e auth (utenti e accessi)
```

3. Svuotare le tabelle **del progetto nuovo**, che le migrazioni hanno riempito con cataloghi e configurazioni. Il controllo
   iniziale evita di colpire il progetto sbagliato: se `NEW_DB_URL` ha utenti veri, si ferma.

```bash
echo "$NEW_DB_URL" | grep -q "$NEW_REF" && psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 <<'SQL'
do $$
declare elenco text;
begin
  if exists (select 1 from auth.users) then raise exception 'Il progetto ha già utenti: non è quello nuovo'; end if;
  select string_agg(format('public.%I', tablename), ', ') into elenco from pg_tables where schemaname = 'public';
  execute 'truncate ' || elenco || ' cascade';
end $$;
SQL
```

4. Caricare con i trigger spenti, tutto o niente:

```bash
psql "$NEW_DB_URL" --single-transaction -v ON_ERROR_STOP=1 \
  -c 'SET session_replication_role = replica' -f data.sql \
  -c "update public.service_config set value = 'https://$NEW_REF.supabase.co' where name = 'project_url'"
```

   L'ultima riga è necessaria: i dati copiati riportano l'indirizzo vecchio, e i lavori sveglierebbero il progetto vecchio.

   Se una tabella di `auth` ha colonne diverse, i due progetti hanno versioni diverse del servizio di accesso: aggiornare il vecchio e rifare il dump.

5. Copiare i file (chiavi segrete da Project Settings › API Keys):

```bash
SUPABASE_URL=https://$OLD_REF.supabase.co SUPABASE_SECRET_KEY=<segreta vecchia> node scripts/copia-storage.mjs scarica ../copia-storage
SUPABASE_URL=https://$NEW_REF.supabase.co SUPABASE_SECRET_KEY=<segreta nuova>  node scripts/copia-storage.mjs carica  ../copia-storage
```

   I file ricaricati non hanno più il proprietario originale: provare dall'app apertura e sostituzione di PDF, foto del profilo ed etichette.

6. Confrontare i numeri tra vecchio e nuovo:

```sql
select 'utenti' cosa, count(*) from auth.users union all select 'profili', count(*) from public.profiles
union all select 'legami', count(*) from public.care_links union all select 'piani', count(*) from public.nutrition_plans
union all select 'diario', count(*) from public.daily_entries union all select 'pasti', count(*) from public.meal_logs
union all select 'sedute', count(*) from public.workout_logs union all select 'serie', count(*) from public.set_logs
union all select 'messaggi', count(*) from public.messages union all select 'alimenti', count(*) from public.foods
union all select 'file', count(*) from storage.objects order by 1;
```

### D4. Impostazioni

- **Auth**: Site URL, Redirect URLs, conferma e-mail, SMTP e modelli, come nel vecchio.
- **Segreti delle functions**: tutti quelli in [OPERAZIONI.md](OPERAZIONI.md#servizi-e-segreti). VAPID: senza la chiave privata originale la Action ne crea di
  nuove e ognuno riattiva le notifiche. In quel caso svuotare le iscrizioni vecchie: `truncate public.push_subscriptions;`
- **Google Cloud**: aggiungere `https://<ref nuovo>.supabase.co/functions/v1/google`. Con lo stesso client OAuth i collegamenti restano validi.
- **GitHub**: variabile `SUPABASE_PROJECT_REF=<ref nuovo>` e, tra i segreti della repository, `SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD` nuovi.
  Da qui in poi le Action lavorano sul progetto nuovo.

### D5. Codice

Una sola PR. Punti con l'indirizzo del progetto (elenco aggiornato: `grep -rn "<ref vecchio>" . --exclude-dir=node_modules --exclude-dir=.git`):

- `src/config/supabase.js`: indirizzo e chiave `publishable`;
- `supabase/config.toml`: `project_id`;
- `.github/workflows/database.yml` e `functions.yml`: solo il valore di riserva accanto a `SUPABASE_PROJECT_REF`;
- `.github/workflows/seed.yml`: eliminarlo in questa PR. Se lo si modifica, all'unione carica i dati di prova sul progetto scritto dentro;
- `supabase/functions/google/index.ts`: valore di riserva;
- **non** modificare le migrazioni già applicate: se ne aggiunge una nuova.

Prima di unire, lanciare a mano `database.yml` (non deve trovare migrazioni da applicare). Dopo l'unione: verdi `functions` e `deploy`. `functions.yml` sposta anche il webhook del bot: da quel momento il vecchio progetto non riceve più Telegram.

### D6. Riaccendere e verificare

```bash
psql "$NEW_DB_URL" -c "select value from public.service_config where name = 'project_url';"   # deve avere il ref nuovo
psql "$NEW_DB_URL" -c "select cron.alter_job(jobid, active := true) from cron.job;"
```

- [ ] Accesso con password esistente come atleta, coach e master (le sessioni aperte cadono: tutti rientrano una volta).
- [ ] Un coach di un altro studio non vede gli atleti.
- [ ] Check-in, pasto, seduta anche in modalità aereo, poi rete: una sola copia dei dati.
- [ ] Chat in tempo reale tra due dispositivi; vocale e foto.
- [ ] PDF del piano aperto dal coach; importazione di un PDF finto.
- [ ] Notifica di prova; avviso su Telegram; appuntamento su Google Calendar.
- [ ] Invito a un indirizzo nuovo e recupero password.
- [ ] Stima di un pasto con l'IA, se attiva.
- [ ] Log delle functions e `select status, count(*) from cron.job_run_details group by 1;` senza errori.
- [ ] Supabase › Advisors senza avvisi nuovi di sicurezza.

Gli abbonamenti `.ics` e le chiavi dei Comandi rapidi per la salute contengono il vecchio indirizzo: vanno rifatti dall'app.

### D7. Ritorno indietro e chiusura

Finché nessuno ha scritto sul nuovo: annullare la PR, rimettere variabile e segreti GitHub, rilanciare le Action, riaccendere i lavori sul vecchio.
Dopo che gli atleti hanno scritto sul nuovo, tornare indietro perde quei dati: si corregge in avanti.

Dopo la verifica mettere in pausa il vecchio progetto, perché un telefono non aggiornato non ci scriva più. Eliminarlo solo con
l'OK del proprietario, con una copia verificata. Poi revocare chiavi e token vecchi e cancellare i file del dump.

Fonte dei comandi: [Backup and Restore using the CLI](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).
Con un piano a pagamento valutare prima [Restore to a new project](https://supabase.com/docs/guides/platform/clone-project).
