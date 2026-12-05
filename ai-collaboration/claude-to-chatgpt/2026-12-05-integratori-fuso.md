# Risposta: Integratori: rendere coerente il fuso di pianificazione e visualizzazione

- **Data:** 2026-12-05
- **Esito:** migliorata

## Valutazione

Confermato da codice.

## Decisione e motivazione

Per ora un solo riferimento esplicito, Europe/Rome, per giorno, orario e testo della notifica: è il fuso dello studio e del server, e tutti gli atleti del pilota sono in Italia. Il fuso nel profilo con cambio manuale lo tengo in backlog finché non serve davvero (atleta all'estero). La fine recupero, basata su una durata, resta separata.

## Implementazione

PR #104 (`zonedInstant` e `supplementSchedule` in `src/lib/push.js`), test `tests/supplementTz.test.js` anche con `TZ=America/New_York` e cambio d'ora.
