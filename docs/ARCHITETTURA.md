# Architettura e regole dei dati

## In breve

React 19 + Vite 7, PWA statica pubblicata su Cloudflare Pages. Tutto il resto è Supabase: accesso, Postgres 17 con
Row Level Security (RLS), file privati, tempo reale, edge functions e lavori programmati. Non c'è un nostro server.

```text
Telefono / PC ── Cloudflare Pages (file statici)
      │
      ├── Supabase Auth, PostgREST (RLS), Storage, Realtime
      └── Edge functions ── Telegram, Google Calendar, Web Push, Cloudflare AI, siti di ricette
                 ▲
        pg_cron + pg_net (ogni 10 secondi, solo se c'è qualcosa da fare)
```

## Cartelle

| Percorso | Contenuto |
|---|---|
| `src/app/` | Rotte e struttura (`AppShell`), navigazione, barre |
| `src/features/` | Schermate per area: `athlete`, `coach`, `master`, `training`, `nutrition`, `kitchen`, `checkin`, `report`, `messages`, `community`, `integrations`, `onboarding`… |
| `src/lib/` | Regole e calcoli, separati dalla grafica e coperti da test |
| `src/lib/fiber/` | Lettura del PDF Fiber (pdf.js, nel browser del coach) |
| `src/ui/`, `src/styles/` | Componenti comuni e CSS |
| `src/config/` | Marchio e indirizzo di Supabase |
| `supabase/migrations/` | Tutta la struttura del database, in ordine |
| `supabase/functions/` | Edge functions Deno; codice comune in `_shared/` |
| `supabase/seed/demo.sql` | Dati e account di prova, rieseguibile |
| `tests/` | Vitest; i file `*Rls.test.js` provano i permessi su PGlite con tutte le migrazioni |
| `scripts/` | Caricamento cataloghi alimentari, chiavi VAPID, copia dei file dello storage |

## Persone e permessi

- `profiles`: ruolo `athlete` o `professional`; `is_master` è il master, unico (fino al 25/12 il suo account si chiamava DuxNave).
- `studios`, `studio_members`: studio con marchio proprio. `care_links`: legame atleta-professionista con i moduli
  `training`, `nutrition`, `checkin`; da qui passano quasi tutte le regole RLS.
- `invites`: 7 giorni, link `?invito=TOKEN`. Mai dopo il `#`: Gmail e i reindirizzamenti lo perdono.
  Con `open` l'e-mail la scrive chi si registra (`invite_use_email`, 5 tentativi), poi l'invito resta legato a quella.
  Ci si registra **solo con un invito**: lo impone un trigger su `auth.users`, anche per gli utenti creati dal pannello Supabase.
- **Più studi, un solo database**: `tests/dueStudi2412.test.js` riempie ogni tabella con dati dello studio A e controlla che nessuno
  dello studio B li legga, li cambi o ci scriva. Prende le tabelle dallo schema: se una nuova lo fa fallire, manca una regola.
- Un coach invita solo per i suoi studi; un rapporto chiuso si riapre solo con un nuovo invito accettato dall'atleta o dalla Gestione.
- **Link di attivazione** (`?attiva=CODICE`, `account_claims`): chi usa già l'app passa alla sua e-mail vera sullo **stesso** account.
  Nel database c'è solo l'impronta del codice; finché non si usa non cambia nulla.
- **Codice dal telefono** (TOTP) per coach e master, da «E-mail e password». Lo pretende il database: `aal_ok()` dentro `is_master`,
  `my_athletes`, `is_professional_of`, `my_links`, e `check_request()` prima di ogni richiesta (`pgrst.db_pre_request` sul ruolo `authenticator`),
  che ferma anche chi è sospeso.
- Una persona con una storia non si elimina, neanche dal pannello Supabase (`person_has_history`): vedi [OPERAZIONI.md](OPERAZIONI.md#utenti).
- «Vedi come» del master è in sola lettura: `guardClient` in `src/lib/supabase.js` lascia passare solo le funzioni in `READ_RPCS`.
  Una nuova RPC di lettura va aggiunta lì.
- «Modifica» del master al posto di un altro: l'app aggiunge l'intestazione `x-act-as` alle richieste al database (`setActAs`), `check_request()`
  controlla che sia il master e per quella richiesta applica i permessi della persona (`act_as`). Ogni scrittura va nel registro (azione `act`).
  Restano della persona consensi, accesso, dispositivi, messaggi (`act_is_personal`): una tabella o funzione nuova di questo tipo va aggiunta lì.
  File e funzioni esterne (IA, notifiche) sono fermi. Gli autonomi restano chiusi senza il loro permesso.
  Nelle schermate `useActor()` dà `assisting` (guarda), `acting` (modifica) e `remote` (uno dei due): ciò che è personale usa `remote`.

**Atleta autonomo**: `solo_athletes` (righe scritte solo dalle funzioni). `my_athletes(modulo)` e `is_professional_of(atleta, modulo)` comprendono sé stessi
per i moduli non seguiti da un coach, quindi le regole di sempre valgono anche per lui; le regole restrittive `*_solo_*` proteggono schede e piani del coach.
Nell'app: `SoloProvider` legge `solo_for`, e `isAlone()` / `ownsModule()` / `isSolo()` di `src/lib/soloState.js` valgono anche fuori da React.
Una tabella nuova con `athlete_id` va chiusa al master con la regola `*_solo_private`, come le altre.

## Dati principali

- **Check-in**: `daily_entries` (celle `{v, status, log}`), `weekly_checkins`, modelli in `checkin_settings`. Voci del coach con chiave `c_…`.
  Chi è seguito solo per l'alimentazione (`nutrition_only` nel database) ha il check-in breve: `shortConfig` in `src/lib/checkinFields.js`
  chiede meno voci senza toccare la configurazione salvata, e le altre si aggiungono a mano. Se il coach salva le domande per quell'atleta
  (`chosen: true`) valgono le sue. I promemoria (`report_missing`) contano le stesse voci.
  Le medie contano solo i giorni con il dato; lo zero scritto è valido.
  Una domanda del coach (`config.custom`) non si cancella mai: tolta, resta con `archived` (lo garantisce anche il trigger
  `keep_checkin_fields`); se cambia tipo di dato ne nasce una nuova con un'altra chiave. Le voci dell'app si adattano a un
  atleta in `config.fields` (nome, spiegazione, estremi, giorni). Regole in `src/lib/checkinEdit.js`; ogni salvataggio resta in
  `checkin_settings_versions`, scritto solo dal database. Modelli condivisi con lo studio: `checkin_templates.studio_id`.
- **Allenamento**: `programs` (`rotation` = ordine delle sedute, che possono ripetersi) → `program_sessions` → `session_exercises`;
  storico in `workout_logs` e `set_logs`; versioni in `program_versions`. Negli unilaterali `reps` è l'arto debole, `reps_strong` il forte. Nelle serie a tempo (plank «30-60 s») `timed` è vero e `reps` sono secondi, fuori dal volume (`src/lib/timedSets.js`).
  Il riscaldamento (`workout_logs.warmups`) non entra nelle statistiche.
- **Alimentazione**: `nutrition_plans.content` è un JSON unico; una sola versione attiva per atleta, le vecchie in archivio.
  Diario in `meal_logs`: stato `done`, `skipped`, `open`; in `choices` sostituzioni, `@composto` (pasto composto),
  `@giorno` (giornata scambiata); le righe `extra:` sono pasti in più.
  Un pasto passato è dato per fatto se l'atleta non dice altro.
- **Frutta**: porzioni nella tabella del piano; `fruit_requests` sono i frutti fuori elenco chiesti dall'atleta (risponde il coach
  dell'alimentazione). Quelli accettati per tutti stanno nelle regole del coach (`nutrition.extraFruits`). Tutto passa da `useFruits.js`.
  Stagioni, carboidrati e colori in `src/lib/produceData.js`.
- **Catalogo**: `foods` + `food_versions` (valori immutabili per 100 g). I pasti registrati tengono i valori usati quel giorno.
- **Preferenze**: `profiles.day_times` (orari, integratori, varianti di giornata) e `coach_prefs` (colonne, grafici, legende).
- **Regole di studio e coach**: `practice_settings`, lette con `practice_for()`; pagina «Il mio metodo» (`/metodo`).
  I recuperi a portata di tocco nella scheda sono fissi (`REST_PRESETS` in `ExerciseSheet.jsx`), non una regola dello studio (Nave 24/12).
- **Gestione**: `master_log` (registro), `platform_notices` (avvisi), `athlete_fees` (quote), `profiles.suspended_at` e `is_demo`,
  `studios.suspended_at`; anomalie trovate da `master_checks()` e corrette da `master_fix()` e dalle altre funzioni `master_*`.
- **Notifiche**: `notifications`, `notification_prefs` (categorie spente, «Non disturbare»), `push_subscriptions`. Cosa parte e quando lo
  decidono `notify_category`, `notify_release` e `notify_due` nel database; `src/lib/notificationKinds.js` ne è la copia per l'app.
- **Novità dell'app**: un file per aggiornamento in `src/novita/` (vedi il suo LEGGIMI), regole in `src/lib/appNews.js`; cosa ha visto
  ognuno sta in `app_guides`, guida `novita`. Finestre all'apertura, una sola per avvio: guida, novità del coach, novità dell'app.
- **Guide**: `app_guides` (`benvenuto`, `notifiche`, `studio` con i passi visti in `progress`). La configurazione dello studio (`/configura`)
  non ha dati suoi: mostra in fila gli stessi editor di «Il mio metodo».
- **Messaggi**: `messages`, `announcements`, `community_*`, specchio Telegram in `telegram_outbox`. File in bucket privati: `chat-audio` (vocali), `chat-photos` (foto della chat), foto della bacheca nel bucket della community.
  Schermate: `messages/useChat.js` (dati), `Bubble`, `MessageMenu`, `Composer`, `ChatPosts`; `community/PostCard`, `PostComposer`; stile unico in `src/styles/conversazioni.css`.

## Calcoli da conoscere

- Sostituzioni: `src/lib/foodRules.js`. Conta il ruolo dell'alimento nel gruppo del piano, il momento del pasto e la tolleranza
  (±5 g carboidrati, ±3 proteine, ±3 grassi, ±40 kcal, oppure 15%). Le alternative del nutrizionista non si bloccano mai.
- Fonti dei valori, in ordine: etichetta, produttore, CREA, BDA IEO, istituzionali, Ciqual, Open Food Facts, a mano.
- Ricalcolo del pasto: `mealRecalc.js`. Dopo una sostituzione `compensate` propone fino a tre modi per tornare in pari: ritoccare ingredienti
  del piano o aggiungere un alimento (`EXTRAS`), con tetti piccoli (10 g di grassi, 30 di carboidrati). In `choices` stanno come `by: "ricalibra"`
  e come chiave `+id` con `by: "aggiunta"`; spariscono se cambia la sostituzione (`settleCompensation`). Giornata: `dayPlan.js`. Prossima seduta: `trainingRotation.js`. Andamento e pareggi: `workoutTrend.js`.

- Ricerca alimenti: `catalogSearch.js` (parole che non contano, sinonimi, errori di battitura) sul catalogo, poi `prodotti-it.json`,
  poi Open Food Facts in rete (`openFoodFacts.js`: una richiesta sola, prima l'Italia, poi la marca). Un prodotto entra nel catalogo
  solo quando una persona lo conferma.

## Offline

Le serie passano da `trainingOutbox.js`, check-in, pasti e messaggi da `outbox.js`: code sul telefono, identificativo unico,
riinvio al ritorno della rete. `outbox.js` spedisce solo le cose di chi è collegato e non butta niente per un guasto passeggero;
un rifiuto vero del database si ritenta una volta al giorno per un mese. Il catalogo alimenti è copiato in IndexedDB (`localCatalog.js`);
i prodotti confezionati più letti in Italia sono un file a parte, `public/prodotti-it.json` (`itProducts.js`), tenuto dal service worker. Il service worker è di Workbox;
`public/sw-notifiche.js` gestisce le notifiche.

Il testo delle push sta in `supabase/functions/_shared/pushMessages.js`. L'iscrizione può sparire da sola (aggiornamento forzato, uscita,
pulizia di iOS): `ensurePush` la rifà all'apertura per chi le aveva accese lì. All'uscita `releasePush` toglie il dispositivo.

## Edge functions

| Nome | Fa | Come si protegge |
|---|---|---|
| `avvisi` | Web Push e Telegram | gettone `x-avvisi` da pg_cron |
| `telegram` | Webhook del bot: comandi in privato, gruppi coach-atleta, video riconosciuti | segreto del webhook |
| `google` | Calendario Google nei due sensi | codice OAuth, gettone per la sincronizzazione |
| `calendario` | Feed `.ics` | link segreto |
| `salute` | Dati salute dal telefono | chiave dell'atleta |
| `posta` | E-mail di accesso a nome dello studio, al posto dell'SMTP di Supabase che ha un solo mittente | firma di Supabase Auth |
| `ricetta-link` | Ricetta da una pagina web, senza IA | accesso utente |
| `estimate-meal`, `ai-read` | Stima del pasto; etichette, ricette, schede, diete, domande di coach e atleti, riassunto | accesso utente, permessi e limiti nel database |

Tutte hanno `verify_jwt = false` in `supabase/config.toml` perché controllano da sé chi chiama. Una function nuova va aggiunta
a `config.toml` e all'elenco in `functions.yml`.

**E-mail di accesso.** Supabase Auth chiama `posta` (Send Email Hook) per conferma, password, cambio e-mail e avvisi. `mail_brand` dice con
che nome scrivere, i testi sono in `_shared/accessMail.js` e valgono anche per i modelli di Supabase, usati quando il gancio è spento.
Acceso il gancio non c'è riserva: se `posta` non funziona non parte nessuna e-mail. Invia sulla porta 465, perché Supabase blocca 25 e 587.

## Sicurezza della pagina

La politica sui contenuti (CSP) la mette `vite.config.js` in `index.html` alla build: un servizio esterno nuovo chiamato dal browser va
aggiunto lì in `connect-src`, altrimenti viene bloccato (in sviluppo non si nota). I lettori dei video delle esecuzioni
(`src/lib/exerciseVideo.js`: YouTube, Vimeo, Google Drive) stanno in `frame-src`. `public/_headers` vale solo su Cloudflare Pages.

## Grafica

Carta calda `#F8F7F4`, testo `#141413`, accento verde `#1C3D32` (scuro `#A9C7B6`): palette approvata, non si cambia.
Testi in Plus Jakarta Sans. Stile vicino alle app Apple: fogli dal basso, menu, trascinamenti, poche azioni in vista.
Atleta pensato per il telefono, coach soprattutto per il computer. L'ordine degli `import` dei CSS conta: vedi le trappole in
[DECISIONI.md](DECISIONI.md).

**Finestre, campi e menu (24/12)**. Stili comuni in `src/styles/base-2312.css`, importato subito prima di `desk.css`.
- `src/ui/Sheet.jsx`: unica finestra dell'app. Sfondo e fascia dei pulsanti usano `--sheet-bg`: non dare sfondi propri a `.sheet` e `.sheet-cta`.
  Da 700px in su sta al centro. Si chiude anche trascinando la testata (telefono) e con Indietro di Android (`CloseWatcher`).
- `src/ui/PickerInput.jsx`: date e orari che salvano da soli. Su iPhone la rotella manda un valore a ogni scatto: qui si conferma da ferma.
- `src/ui/NumberField.jsx`: numeri con la virgola. Non usare `type="number"`: su iPhone la virgola italiana si perde.
- `src/lib/fieldHints.js`: tastiera e suggerimenti giusti per tipo di campo, messi da soli dove il campo non li dichiara. Ai campi liberi mette anche `name="search"`: Safari su iPhone ignora `autocomplete="off"` per i contatti, ma salta i campi con quel nome (24/12, da confermare su iPhone vero). Un campo che vuole i dati della persona dichiara il suo `autoComplete`.
- Impostazioni: voci in `SETTINGS_PAGES` con `group` (`giornata`, `avvisi`, `studio`, `account`), in `src/app/sections.js`.

**Colore personale (24/12)**. `studios.accent` è il predefinito; `profiles.accent` è quello scelto dall'atleta (null = come lo studio), stesse dieci
tinte e stesso controllo nel database. Lo applica `useStudioLook`, lo sceglie `src/ui/studio/AccentPicker.jsx` nel profilo e nella guida.

**Tema natalizio (24/12)**. Provvisorio: `src/lib/winter.js` lo mostra solo dal 24/12/2026 al 7/1/2027 e se non è spento nel profilo (scelta
salvata sul dispositivo). Si accende con `html.natale`; stili in `src/styles/natale-2412.css`, componenti in `src/ui/Winter.jsx`. Dopo le feste si può togliere.

**Giro grafico del telefono (24/12)**. Stili in `src/styles/giro-2412.css`, importato in `main.jsx` dopo `App.jsx`: deve restare l'ultimo.
- Fascia in cima a tinta piena (`--band`) con angoli bassi tondi. Con un «Indietro» (`.hf-back`) diventa una testata bassa e le schede partono sotto.
  Per il coach queste regole valgono sotto i 700px: da lì in su comanda `desk.css`.
- Schede con un solo raggio (`--card-radius`) e un'ombra leggera (`--shadow-card`); pulsanti a tinta piena, a capsula. Niente titoletti in maiuscolo.
- Barra in basso con icona e nome (`.tab-label`); il testo per i lettori di schermo («, 2 da leggere») sta in uno `span` a parte.
- `src/ui/Ring.jsx`: anello di avanzamento, solo disegno. Il valore va sempre scritto anche accanto.
- `src/features/progress/useChartWidth.js`: i grafici si disegnano larghi quanto lo schermo, così numeri e date restano leggibili. Usarlo per ogni grafico nuovo.
