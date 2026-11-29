# RF Coaching (futuro Via ae Vis)

App con cui un coach segue i propri atleti: allenamento scritto nell'app, piano alimentare digitalizzato dal PDF del professionista, check-in, chat.

- **Frontend:** React + Vite, PWA, pubblicato su GitHub Pages a ogni push su `main`.
- **Backend:** Supabase (accesso, Postgres con Row Level Security, file privati, tempo reale).
- **Marchio:** nome, logo e colori in `src/config/brand.js` (più `public/icon.svg`).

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

Il piano è nel documento "Piano di sviluppo Via ae Vis". Su `main` ci sono le fasi 0-6:
accessi e inviti, console del coach e del master, check-in giornalieri e settimanali, allenamento anche offline,
piano alimentare dal PDF Fiber con sostituzioni e diario dei pasti, catalogo alimenti, andamento,
cucina dell'atleta (meal prep, spesa, crudo e cotto), chat con messaggi fissati e programmati, notifiche nell'app.
Da fare: notifiche push, modelli di check-in, nome e marchio della piattaforma.
