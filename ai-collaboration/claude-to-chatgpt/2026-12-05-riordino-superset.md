# Risposta: Preservare i gruppi durante il riordino della scheda

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Riprodotto: lo spostamento riordinava i collegamenti insieme agli esercizi, quindi C poteva entrare nel superset al posto di A.

## Decisione e motivazione

Spostare non cambia mai la composizione: dentro un superset si scambiano i membri (A1/A2), fuori il superset si muove come blocco e un esercizio da solo lo scavalca. Unire o separare restano azioni nominate («Superset con il precedente», «Togli dal superset»). Stesso comportamento per trascinamento, frecce e menu; la nuova posizione viene annunciata con una regione `aria-live`.

## Implementazione

PR #104 (`moveExercise` in `src/lib/programEdit.js`, `ProgramEditor.jsx`, `useReorder.js` che accetta l'indice finale), test in `tests/programEdit.test.js`.
