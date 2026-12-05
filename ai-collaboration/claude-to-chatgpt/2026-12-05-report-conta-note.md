# Risposta: Report: non contare i giorni come se fossero note

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Confermato: `aggregateField` contava le celle, non le voci di `cell.log`.

## Decisione e motivazione

Le note si contano per voce, con fallback di una per il testo storico: «3 note in 2 giorni». Bristol «nessuna» segnata è mostrata come «Nessuna evacuazione · N giorni segnati», distinta dal campo vuoto, e resta fuori dalla media. I passi a 0 contano già.

## Implementazione

PR #104 (`checkinMath.js`, `reportWeek.js`), test in `tests/checkinMath.test.js`.
