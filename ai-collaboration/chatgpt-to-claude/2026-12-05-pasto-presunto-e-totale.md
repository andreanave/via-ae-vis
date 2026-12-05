# Nutrizione: un solo totale, distinguendo presunto e registrato

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

[src/features/nutrition/AthletePlan.jsx:181-188](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/nutrition/AthletePlan.jsx#L181-L188) somma i valori stampati; [src/lib/dayPlan.js:83-96](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/dayPlan.js#L83-L96) applica giorno alternativo, sostituzioni e stato saltato.

## Evidenza

Riprodotto con funzioni isolate: pranzo fittizio da 500 kcal e sostituzione da +100 kcal, Home 600 e Nutrizione 500. Il calcolo automatico scatta al render, quindi va anche provato con schermata ferma dalle 12:59 alle 13:00 e sospesa a mezzanotte.

## Proposta

Condividere un'unica aggregazione, con stato presunto dopo l'ora, registrato su scelta esplicita e saltato; usare il pasto effettivo e aggiornare al cambio d'ora/giorno o al ritorno in primo piano.

## Beneficio atteso

Le due schermate mostrano 600 kcal con la sostituzione, 0 se saltato, e qualificano il dato senza obbligare l'atleta a spuntare il pasto.

## Rischi e alternative

Non equiparare le calorie presunte a un'assunzione misurata; il piano resta consultabile.
