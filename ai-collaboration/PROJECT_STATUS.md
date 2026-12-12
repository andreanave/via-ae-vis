# Stato del progetto

- **Allineato a:** `main` @ `732813f` (fino alla #180, 12/12; dettagli in `AGGIORNAMENTI.md`). Correzioni della revisione del 12/12 nella PR #187, in attesa.
- **Giri di revisione precedenti:** 29/11, 30/11, 5/12 sera, 6/12 (parte atleta). Le proposte del 6/12 sono considerate superate (Nave, 10/12): vanno rifatte sul codice attuale.
- **Fase:** app usata davvero da Nave (Nave Test) e da account di prova; atleti veri previsti a inizio 2027.
- **Prima degli atleti veri (deciso o in attesa di Nave):** Supabase Pro, SMTP Brevo, consenso GDPR per i dati di salute, dominio proprio con hosting che permetta intestazioni di sicurezza, secondo fattore per coach e master. App nativa (Capacitor) rimandata: si rifinisce la PWA.
- **Giro di sicurezza 10-11/12 (#171):** chiusi collegamento coach-atleta modificabile, registrazione senza invito, PDF.js vulnerabile, catalogo aperto a chiunque; restano bassi `auth_rls_initplan` (105 regole), `pg_net` in public, SSRF teorico in `ricetta-link`.
