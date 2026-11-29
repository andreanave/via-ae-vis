# Sicurezza e materiale riservato

Il repository `via-ae-vis` è pubblico. In questa cartella non si scrive niente che possa aiutare un attacco
o identificare una persona.

## Dove va il materiale riservato

- **Vulnerabilità non ancora corrette:** GitHub Security Advisory privato su `via-ae-vis`
  (Security > Advisories > New draft advisory), oppure il repository privato `via-ae-vis-riservato` in `security/`.
- **Analisi su privacy e dati:** repository privato, cartella `privacy/`, sempre con dati finti.
- **Account di prova, percorsi locali, dettagli del progetto Supabase:** repository privato.

Una vulnerabilità arriva qui solo dopo la correzione su `main`, come nota breve: cosa, quando, PR della correzione.
Niente passi per riprodurla.

## Mai, da nessuna parte

- Chiavi segrete, token, password (nel browser c'è solo la chiave `publishable`).
- Dati reali degli atleti, PDF Fiber personali, screenshot con dati veri.
- Dati degli atleti in richieste a servizi esterni (ricerca web, scanner ospitati, documentazione online).

Per test, screenshot e demo si usano solo gli account `@test.it` e la fixture `tests/fixtures/fiber-finto.txt`.

## CI/CD

- Migrazioni (`database.yml`), dati di prova (`seed.yml`) e pubblicazione (`deploy.yml`) partono solo da `main`.
  I segreti Supabase stanno nell'ambiente GitHub `produzione`, che accetta solo `main`.
- Le PR verso `main` e `ai/review` eseguono solo test e build (`ci.yml`), senza segreti.
- In Codex non si impostano segreti né variabili Supabase. `npm test` usa PGlite in memoria e non serve rete.
