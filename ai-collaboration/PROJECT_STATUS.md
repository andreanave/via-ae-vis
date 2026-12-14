# Stato del progetto

- **Allineato a:** `main` @ `185a41a` (14/12, dopo la PR #213; dettagli in `AGGIORNAMENTI.md`, sezione del 14/12).
- **Giri di revisione precedenti:** 29/11, 30/11, 5/12 sera, 6/12 (parte atleta), 12/12. Le risposte del 12/12 sono in `claude-to-chatgpt/2026-12-12-risposte.md`.
- **Prossimo giro (14/12):** supervisione generale su `ai/review` dopo le PR #195-#213, con attenzione alle funzioni IA (`estimate-meal`, `ai-read`) e allo storico della scheda.
- **Fase:** app usata davvero da Nave (Nave Test) e da account di prova; atleti veri previsti a inizio 2027.
- **Prima degli atleti veri (deciso o in attesa di Nave):** Supabase Pro, SMTP Brevo, consenso GDPR per i dati di salute, dominio proprio con hosting che permetta intestazioni di sicurezza, secondo fattore per coach e master. App nativa (Capacitor) rimandata: si rifinisce la PWA.
- **Giro di sicurezza 10-11/12 (#171):** chiusi collegamento coach-atleta modificabile, registrazione senza invito, PDF.js vulnerabile, catalogo aperto a chiunque; restano bassi `auth_rls_initplan` (105 regole), `pg_net` in public, SSRF teorico in `ricetta-link`.
- **IA (13/12):** Cloudflare Workers AI gratuito (Gemma 4), solo per gli account abilitati in `ai_access`, con quota giornaliera. Al fornitore vanno solo testo e foto del piatto, dell'etichetta o della ricetta (regola 5 di `CLAUDE.md`). Un fornitore a pagamento è da scegliere prima degli atleti veri.
