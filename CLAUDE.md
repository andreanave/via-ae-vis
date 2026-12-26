# CLAUDE.md

Istruzioni per Claude (e per chiunque sviluppi) su questa repository. Rispondere e scrivere testi dell'app in italiano.

## Il prodotto

PhysioGraph (nome scelto da Nave il 26/12; la repository si chiama ancora via-ae-vis): app con cui un coach segue i propri atleti.
Atleta sul telefono (PWA), coach soprattutto da PC. Allenamento scritto nell'app e registrato anche offline,
piano alimentare importato dal PDF Fiber del nutrizionista, check-in settimanali, chat e notifiche.
Il piano di sviluppo a fasi è nel documento "Piano di sviluppo Via ae Vis" (fasi 0-6), concluso.

**Se non hai la memoria delle sessioni precedenti, leggi prima `docs/README.md`**: come ripartire, architettura, comandi,
configurazione, decisioni già prese e procedure per spostare il progetto. Chi cambia una configurazione, un segreto,
un servizio esterno o una decisione aggiorna quei documenti nella stessa pull request.

## Stack e comandi

- React 19 + Vite 7, PWA con `vite-plugin-pwa`, `HashRouter` (scelto con GitHub Pages, che non gestiva le rotte; i link già in giro lo usano).
- Supabase: accesso, Postgres con Row Level Security, storage privato, realtime, edge functions.
- Pubblicazione: Cloudflare Pages (`coaching.navelab.it` e indirizzi degli studi) a ogni push su `main` (`.github/workflows/deploy.yml`).
- Migrazioni: `supabase/migrations/`, applicate da `.github/workflows/database.yml` quando cambiano su `main`.

```bash
npm install
npm run dev     # app in locale
npm test        # vitest, comprese le regole RLS su PGlite (tests/rls.test.js)
npm run build
```

## Dove sta cosa

- `src/features/`, `src/lib/`, `supabase/`, `tests/`: logica, dati, database e test.
- `src/styles/`, `src/ui/`, `src/config/brand.js`: grafica, componenti e marchio.
  I token CSS esistenti (`--bg`, `--surface`, `--text`, `--accent`...) restano come alias:
  avvisare prima di rinominare classi o token.
- Nome, logo e icone solo in `src/config/brand.js`, `index.html`, `public/icon.svg` e `public/brand/`; regole in `docs/MARCHIO.md`.
  «Vis Æ Vis» è il marchio di uno studio, non dell'app.

## Regole di lavoro

1. Ogni modifica passa da un branch e da una pull request in bozza. Niente push diretti su `main`.
2. Database: le migrazioni si scrivono come file in `supabase/migrations/` con test RLS in `tests/`,
   e vengono applicate solo dalla GitHub Action dopo il merge.
   Il connettore Supabase si usa liberamente solo per leggere (tabelle, log, avvisi di sicurezza e prestazioni).
   Qualunque scrittura diretta sul progetto Supabase richiede l'OK esplicito del proprietario.
3. Ogni nuova tabella ha RLS attiva e un test che prova cosa può e non può vedere ciascun ruolo.
   Nelle regole si scrive `(select auth.uid())` e `(select public.is_master())`, mai la forma nuda, e per gli atleti
   seguiti `athlete_id in (select public.my_athletes('training'))`: così il controllo si fa una volta per richiesta
   e non a ogni riga (`tests/regoleVeloci2212.test.js` lo verifica).
4. Nel browser c'è solo la chiave `publishable`. Chiavi segrete, PDF personali e dati degli atleti
   non entrano mai nella repository, nei log o nelle issue.
5. Dati degli atleti, soprattutto quelli sulla salute, non vanno mai nelle richieste a servizi esterni
   (Context7, ricerca web, scanner ospitati). Per test e demo si usano dati finti.
   Unica eccezione (Nave 13/12): la stima del pasto fuori piano (`supabase/functions/estimate-meal`) manda
   al fornitore IA solo il testo e la foto del piatto, mai nome, e-mail, id, peso, anamnesi o piano, e solo
   per gli atleti abilitati in `ai_access`. Dal 13/12 (OK di Nave) anche `supabase/functions/ai-read`: foto della
   tabella nutrizionale di un prodotto e screenshot/didascalia di una ricetta, per chi è abilitato in `ai_access`.
   Dal 21/12 (Nave: IA per tutti e anche in altre funzioni) `ai-read` legge anche: ricette da testo e dall'audio di un video;
   schede di allenamento (senza nome e dati personali); domande del coach in «Chiedi ai dati», dove escono solo la domanda
   e sigle al posto dei nomi, mai i dati; riassunto della settimana, solo con il consenso dell'atleta (`ai_consents`,
   controllato dal database) e senza nome. Dal 22/12 (Nave) «Chiedi» dell'atleta: esce solo la domanda che scrive, la risposta
   la prepara l'app; niente più trascrizione dei vocali. Dal 25/12 (OK di Nave) `ai-read` legge anche le diete che il
   dispositivo non capisce da solo (foto, scritture a mano, scansioni, testi confusi): il testo parte senza nome, contatti e
   righe sulla salute, e nelle foto l'app chiede di coprire i dati personali. Nessun altro dato (anamnesi, foto del corpo) e
   nessuna altra funzione senza l'OK di Nave. Il fornitore si cambia dai segreti: `docs/ia-fornitori.md`.
6. Mobile first: tap di almeno 48px (56px nelle schermate da palestra), tema chiaro e scuro.
   Il test finale su Safari di un iPhone vero è manuale e nessuno strumento lo sostituisce.
7. Niente nuove dipendenze senza un motivo chiaro; preferire ciò che c'è già.
8. Non installare plugin, skill o connettori senza l'approvazione del proprietario.
9. Ogni modifica che chi usa l'app può notare porta con sé, nella stessa pull request, un file in `src/novita/`
   con le novità in parole semplici per atleti, coach o master: le mostra l'app dopo l'aggiornamento.
   Formato e regole di scrittura in `src/novita/LEGGIMI.md`.

## Strumenti di Claude da usare

| Bisogno | Strumento |
|---|---|
| Schema, log e avvisi del database | Connettore Supabase (solo lettura, vedi regola 2) |
| Documentazione aggiornata di React, Vite, supabase-js, Workbox, pdf.js | Context7 |
| Test nel browser, screenshot a misura di telefono, prova offline | Playwright |
| Riferimenti di schermate e flussi di app reali | Mobbin |
| Direzione visiva e nuove schermate | skill `frontend-design`, `design:design-system` |
| Revisione di schermate, testi e accessibilità | `design:design-critique`, `design:ux-copy`, `design:accessibility-review` |
| Revisione del codice prima del merge | `/code-review`, `/security-review` |
| Lettura e test del PDF Fiber | skill `pdf` |
| Piani, specifiche, documenti | Claude Docs |

Rimandati, da valutare solo se servono: WebAbility o Axe (accessibilità), Icons8 (illustrazioni),
Sentry (errori in produzione), PostHog (analytics), Expo (eventuale app nativa per HealthKit e Health Connect).
Per le icone basta una libreria open source come Lucide.
