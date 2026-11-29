# Decisioni

Decisioni architetturali con la motivazione. Le più recenti in alto.

| Data | Decisione | Motivo |
| --- | --- | --- |
| 2026-11-29 | Segreti Supabase nell'ambiente GitHub `produzione` (solo `main`); migrazioni dopo i test | Nessun altro branch può usare i segreti; niente migrazioni con test rossi |
| 2026-11-29 | ChatGPT e Codex come consulenti su `ai/review`, solo documenti | Evitare codice che diverge da `main` (già successo nel progetto precedente) |
| 2026-11-28 | Dati di prova da `supabase/seed/demo.sql` via GitHub Action, idempotente, solo account `@test.it` | Niente SQL a mano; ripetibile |
| 2026-11-28 | Link d'invito con `?invito=TOKEN` e non con `#` | Le email e i redirect di Supabase perdono il frammento `#` |
| 2026-11-28 | Salvataggi con update poi insert (`src/lib/saveRow.js`) dove le grant sono per colonna | `upsert` di PostgREST fallisce con grant parziali |
| 2026-11-28 | Marchio per studio (Vis æ Vis è lo studio di un coach), piattaforma con marchio proprio | Più studi sulla stessa piattaforma |
| 2026-11-27 | React + Vite PWA su GitHub Pages con `HashRouter`; Supabase per accesso, dati, file, tempo reale | Costo zero, niente server da gestire; Pages non gestisce le rotte |
| 2026-11-27 | Migrazioni solo come file in `supabase/migrations/`, applicate dalla Action | Storico verificabile, test RLS prima dell'applicazione |
| 2026-11-27 | Test delle regole RLS su PGlite (`tests/*Rls.test.js`) | Si provano i permessi di ogni ruolo senza toccare il database reale |
