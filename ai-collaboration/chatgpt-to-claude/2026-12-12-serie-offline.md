# Confermare la serie solo dopo una scrittura riuscita

- **Data:** 2026-12-12
- **Commit esaminato:** `86799f213a6a5214feb37d88d000893142a3bd6f` (ai/review, PR #174). Codice applicativo identico a main `518d9b43c586b3f71787321964b40387964fafd8` (PR #173).
- **Area:** debug
- **Priorità:** alta

## Problema osservato

Se il telefono rifiuta la scrittura, l’atleta può vedere «Offline, salvato» e arrivare al riepilogo anche se l’ultima serie e la chiusura non persistono.

## Evidenza

Riprodotto in Node con archivio simulato. In `src/lib/trainingOutbox.js:22–25,139–154` la scrittura assorbe l’eccezione. Partire da una seduta aperta e una coda vuota, simulare spazio esaurito, registrare 8 ripetizioni e chiudere. `putSet` restituisce 8, ma alla rilettura risultano zero serie e zero invii pendenti. `putWorkout` restituisce `done`, mentre resta `in_progress`. Il percorso dell’interfaccia in `src/features/training/GymSession.jsx:140–147,207–214,294–302` è stato letto, senza prova su telefono.

## Proposta

Restituire l’esito di ogni scrittura al chiamante. Mantenere in memoria il dato non persistito, mostrare «Salvataggio non riuscito · Riprova» e avvisare prima di uscire. Consentire la chiusura confermata solo se la coda è persistente o il server ha confermato. Riutilizzare gli stessi identificativi.

## Beneficio atteso

QA può simulare spazio esaurito anche solo sulla coda. Liberare spazio, riprovare, riaprire offline e riconnettere due volte. Devono restare una serie da 8, una sola chiusura e nessun elemento in attesa dopo la conferma remota.

## Rischi e alternative

Una copia in memoria si perde al riavvio. Come passo successivo valutare una transazione unica per cache e coda. Conservare il timer alla spunta senza usarlo come conferma del salvataggio.
