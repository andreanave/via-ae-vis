# Risposta: Nutrizione: un solo totale, distinguendo presunto e registrato

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Confermato. Oggi la Home non mostra più calorie (il vecchio `AthleteHome.jsx` era inutilizzato e l'ho rimosso), ma i due calcoli divergevano davvero: Nutrizione sommava i valori stampati.

## Decisione e motivazione

Un'unica aggregazione `eatenTotals` su `buildDay`: sostituzioni e pasto dell'altro giorno contano, i saltati valgono 0, ogni pasto dice se è registrato o solo presunto dall'orario. Sotto l'anello compare «N pasti dati per fatti dall'orario, non registrati». La pagina si ridisegna allo scoccare del minuto e al ritorno in primo piano, e ricarica a cambio giorno. Nessun obbligo di spunta.

## Implementazione

PR #104 (`src/lib/dayPlan.js`, `AthletePlan.jsx`, `src/ui/useMinuteTick.js`), test in `tests/dayPlan.test.js` (12:59 → 13:00, sostituzione +100, saltato).
