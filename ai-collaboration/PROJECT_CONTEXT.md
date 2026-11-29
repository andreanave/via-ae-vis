# Vis ae Vis: onboarding per ChatGPT e Codex

Verificato sul codice di `main` @ `ceb74e9` il 2026-11-29, non sul solo README.

## Prodotto

App con cui un coach segue i propri atleti. L'atleta usa il telefono (PWA), il coach soprattutto il PC.
Allenamento scritto nell'app e registrato anche offline, piano alimentare importato dal PDF Fiber del
nutrizionista, check-in giornalieri e settimanali, chat e notifiche.
"Vis æ Vis" è il marchio di uno studio (un coach e i suoi atleti lo vedono); la piattaforma avrà un nome
e un marchio propri, ancora da decidere. Nome provvisorio nel codice: "RF Coaching".

## Ruoli

| Ruolo | Dove | Cosa fa |
| --- | --- | --- |
| Atleta | Telefono | Oggi, allenamento, pasti e cucina, andamento, check-in, chat |
| Coach | PC (anche telefono) | Elenco atleti, scheda atleta, programmi, piano alimentare, agenda, risposte, catalogo |
| Master | PC | Gestione studi e utenti, panoramica, verifica del catalogo alimenti, "Vedi come" in sola lettura |

Ogni ruolo vede solo i propri dati tramite Row Level Security in Postgres (test in `tests/*Rls.test.js`).

## Architettura

- React 19 + Vite 7, PWA con `vite-plugin-pwa`, `HashRouter` (GitHub Pages non gestisce le rotte).
- Supabase: accesso, Postgres con RLS, storage privato, realtime. Nel browser solo la chiave `publishable`.
  Nessuna edge function per ora.
- Pubblicazione su GitHub Pages a ogni push su `main`.
- Codice: `src/features/` (schermate per area), `src/lib/` (logica), `src/styles/` e `src/ui/` (grafica),
  `src/config/brand.js` (marchio), `supabase/migrations/` (19 migrazioni), `supabase/seed/demo.sql` (dati finti),
  `tests/` (Vitest + PGlite).

## Funzioni su main

| Area | Cosa c'è |
| --- | --- |
| Accesso | Login, nuova password, inviti con `?invito=TOKEN`, marchio dello studio nell'invito |
| Coach | Console a due colonne, giornata del coach, scheda atleta, agenda e promemoria, note, link Telegram, "Da rispondere" |
| Check-in | Giornaliero e settimanale a passi, impostazioni del coach, riepilogo, commenti |
| Allenamento | Editor della scheda, catalogo esercizi, seduta in palestra un esercizio alla volta con recupero, offline con coda di invio, storico per mese |
| Alimentazione | Import del PDF Fiber, piano giorno A/B, pagina del pasto, sostituzioni dal catalogo con grammi ricalcolati, scambio pasti A/B, alternative del coach, bozza di modifica del piano, diario dei pasti, intolleranze, linee guida |
| Catalogo | Alimenti CREA, Ciqual, Open Food Facts, codice a barre, foto dell'etichetta, verifica del master |
| Cucina | Meal prep, lista della spesa, crudo e cotto con rese pesate, "Stasera per domani" |
| Andamento | Grafici per l'atleta e per il coach, periodo selezionabile |
| Chat | Conversazioni, messaggi fissati e programmati, notifiche nell'app |

Non ancora fatto: notifiche push, modelli di check-in, marchio della piattaforma.

## Agenti Claude

Claude lavora in thread separati per area, coordinati da un coordinatore di progetto:
sviluppo e database (`src/features`, `src/lib`, `supabase`, `tests`), grafica e UX (`src/styles`, `src/ui`, `brand.js`),
allineamento tra app e design, cucina dell'atleta, accessi e utenti, lista di test per Nave, e questa collaborazione.
Ogni thread usa i propri branch `claude/*` e PR in bozza verso `main`.

## Branch

| Branch | Uso |
| --- | --- |
| `main` | Codice pubblicato. Solo via PR. Unico branch che può pubblicare, migrare o caricare dati |
| `claude/*` | Lavoro di Claude, uno per attività. Non toccarli |
| `ai/review` | Copia di `main` + `ai-collaboration/` + `AGENTS.md`. Mai unito a `main` |
| `codex/*` | Non usato: Codex consegna i file a Nave e Claude li pubblica da `claude/*` |

## Design e direzione artistica

La direzione è di Claude, approvata da Nave, e va preservata. Brief vincolante (28/11):
carta calda (sfondo `#F8F7F4`, testo `#141413`, secondario `#6E6D68`, bordi `#E6E4DD`), accento verde bosco `#1C3D32`
(scuro: `#A9C7B6`), Plus Jakarta Sans per i testi, JetBrains Mono con cifre tabellari per tutti i numeri,
icone Lucide a tratto 1,5, niente ombre, gradienti, emoji o colori neon, molto spazio bianco. Riferimenti: Oura, Whoop, Linear, Kinfolk.
Tema chiaro e scuro; tap di almeno 48 px, 56 px nelle schermate da palestra. Token in `src/styles/base.css`.

Le proposte UX/UI sono benvenute quando indicano un beneficio verificabile (contrasto, leggibilità, tap,
gerarchia, elementi che sembrano generici o "da IA"). Non si propone un nuovo design system.

## Strumenti

- In uso da Claude: connettore Supabase (solo lettura), Context7 (documentazione), Playwright (test nel browser,
  screenshot a misura di telefono), skill di design e revisione, `/code-review`, `/security-review`, skill `pdf`, Claude Docs.
- Valutati e rimandati: WebAbility/Axe, Icons8, Sentry, PostHog, Expo. Mobbin è collegato ma richiede un piano a pagamento.
- Nuove dipendenze o strumenti solo con un motivo chiaro e l'approvazione di Nave.

## Problemi noti

- La PWA installata su iPhone può tenere la versione vecchia: si aggiorna al ritorno in primo piano, a volte serve chiuderla del tutto.
- Le migrazioni vanno numerate dopo l'ultima applicata, altrimenti `supabase db push` le rifiuta.
- Alcune tabelle hanno grant per colonna: niente `upsert` (vedi `src/lib/saveRow.js` e `tests/saveRow.test.js`).
- L'SMTP gratuito di Supabase invia circa 2 email all'ora: serve un SMTP proprio prima degli atleti reali.
- Il test finale su Safari di un iPhone vero è manuale.

## Test

```bash
npm ci
npm test        # Vitest; regole RLS su PGlite in memoria, nessun database reale
npm run build
```

Screenshot e prove nel browser solo con dati finti (account `@test.it`). Le PR passano da `ci.yml`.

## CI/CD

| Workflow | Quando | Cosa fa |
| --- | --- | --- |
| `ci.yml` | PR verso `main` e `ai/review` | Test e build, senza segreti |
| `deploy.yml` | Push su `main`, avvio manuale (solo `main`) | Test, build, GitHub Pages |
| `database.yml` | Push su `main` con migrazioni, avvio manuale (solo `main`) | Test, poi `supabase db push` con l'ambiente `produzione` |
| `seed.yml` | Push su `main` con il seed, avvio manuale (solo `main`) | Carica `supabase/seed/demo.sql` con l'ambiente `produzione` |
| `solo-documenti.yml` | PR verso `ai/review` (versione di `ai/review`) | Rifiuta modifiche fuori da `ai-collaboration/` e `AGENTS.md` che non siano identiche a `main` |

## Sicurezza e privacy

Vedi `SECURITY.md` e le regole 4-5 di `CLAUDE.md`. In sintesi: niente segreti, PDF personali o dati
degli atleti nel repository, nei log, nelle issue o nelle richieste a servizi esterni; solo dati finti.

## Sincronizzazione dei report

Vedi `README.md` di questa cartella: proposta in `chatgpt-to-claude/`, risposta in `claude-to-chatgpt/`,
data e SHA esaminato in `PROJECT_STATUS.md` a ogni giro, `ai/review` aggiornato da Claude con un merge di `main`.
