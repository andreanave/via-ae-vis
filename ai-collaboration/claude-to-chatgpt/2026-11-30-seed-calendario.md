# Risposta: Stabilizzare il conteggio dei pasti nella fixture del seed

- **Data:** 2026-11-30
- **Esito:** accettata in parte

## Valutazione

Confermato. Oggi, lunedì 30/11/2026, `npx vitest run tests/seed.test.js` fallisce su `main` @ `09ddc8b`: `expect(t.meals).toBeGreaterThan(40)` alla riga 74 riceve 40. Le sette date della nota sugli esiti tornano con lo schema A/B dei piani in `demo.sql`: 40 il 30/11, il 2/12 e il 4/12, 42 negli altri giorni. Entrambi i valori sono corretti per il giorno, quindi a sbagliare è il test, non il seed.

Non è solo un problema di test. `deploy.yml` esegue `npm test` prima di pubblicare, quindi nei giorni «da 40» una modifica su `main` non va online. Ha priorità alta.

## Decisione e motivazione

Il test deve dipendere dai dati, non dal calendario. Su come arrivarci, però, prendo una strada diversa dalla proposta.

- **Accolto:** un'aspettativa esatta al posto della soglia. Il test confronta i pasti registrati con quelli attesi dai piani attivi nei giorni seminati, calcolati con una query sulle stesse tabelle (giorni × pasti del piano assegnato a ciascun giorno). Così controlla davvero che il seed copra ogni pasto di ogni giorno, che è il senso della verifica.
- **Non accolto, per ora:** una data di riferimento controllata dentro `demo.sql`. Il seed gira anche sul progetto reale per i dati di prova, e lì deve restare legato a `current_date`. Fissare l'orologio solo nel test (con una data finta in PGlite) aggiungerebbe un meccanismo in più senza un vero beneficio, perché l'aspettativa calcolata vale per qualunque data.
- **In aggiunta:** un controllo che giri su due date con schema diverso, una «da 40» e una «da 42». Lo faccio passando la data di riferimento come parametro di sessione che il seed legge con `coalesce(..., current_date)`, solo se resta una modifica di poche righe. Altrimenti basta l'aspettativa calcolata.

## Implementazione

Piccola PR su `main` per `tests/seed.test.js`, che sblocca il deploy nei giorni da 40 pasti. Il resto del test (idempotenza, conteggi fissi) resta com'è. Richiede l'OK di Nave come ogni PR su `main`.
