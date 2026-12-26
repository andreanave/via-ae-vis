# PhysioGraph (prima Vis ae Vis e RF Coaching)

App con cui un coach segue i propri atleti: allenamento scritto nell'app, piano alimentare digitalizzato dal PDF del professionista, check-in, chat.

- **Frontend:** React + Vite, PWA, pubblicato su GitHub Pages a ogni push su `main`.
- **Backend:** Supabase (accesso, Postgres con Row Level Security, file privati, tempo reale).
- **Marchio:** nome, logo e icone in `src/config/brand.js` e `public/brand/physiograph/`, regole in [docs/MARCHIO.md](docs/MARCHIO.md).

**Riprendere o spostare il progetto?** Parti da [docs/README.md](docs/README.md): prompt, comandi, configurazione,
decisioni prese e procedure di migrazione.

## Sviluppo

```bash
npm install
npm run dev      # app in locale
npm test         # test, comprese le regole di accesso del database (PGlite)
npm run build
```

## Database

Le migrazioni sono in `supabase/migrations/`. Il workflow `database.yml` le applica al progetto Supabase
quando cambiano su `main`, dopo i test, usando i segreti `SUPABASE_ACCESS_TOKEN` e `SUPABASE_DB_PASSWORD`.
I dati finti di `supabase/seed/demo.sql` li carica `seed.yml`. I segreti stanno nell'ambiente GitHub `produzione`,
che accetta solo `main`: da altri branch migrazioni, seed e pubblicazione non partono.
Le pull request passano da `ci.yml` (test e build, senza segreti).

Nel browser c'è solo la chiave pubblica (`publishable`). Chiavi segrete, PDF personali e dati degli atleti
non vanno mai in questa repository.

## Stato

L'app è online con accessi e inviti, console del coach e del master, check-in e report, allenamento anche offline,
piano alimentare dal PDF Fiber con sostituzioni, catalogo alimenti, cucina e ricette, chat, community,
notifiche push, Telegram, Google Calendar e stima dei pasti con l'IA per gli account abilitati.
Prossimo traguardo: App Store e Play Store. Cosa manca è in [docs/DECISIONI.md](docs/DECISIONI.md#traguardo-e-cosa-manca).
