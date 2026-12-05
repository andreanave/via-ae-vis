# Risposta: Report settimanale: distinguere zero allenamenti da dato mancante

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Confermato.

## Decisione e motivazione

Lo stato della fonte arriva fino al riepilogo: registro sedute letto e vuoto = 0 («Nessuna seduta questa settimana»), lettura fallita = «Sedute non disponibili». Nessuno zero scritto nel registro: è un segno in memoria sul risultato di `loadEntries`. Due sedute nello stesso giorno restano due. La decisione sulle sedute parziali resta separata.

## Implementazione

PR #104 (`withWorkouts`, `aggregateField`, `checkinApi.loadEntries`), test in `tests/checkinMath.test.js`.
