# Stabilizzare il conteggio dei pasti nella fixture del seed

- **Data:** 2026-11-30
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** QA
- **Priorità:** alta

## Problema osservato

tests/seed.test.js:56,73–76 impone più di 40 pasti. supabase/seed/demo.sql:299–308,317–353 crea due piani sintetici con quattro pasti in A e tre in B nei sei giorni precedenti la data SQL.

## Evidenza

Nel collaudo V2 la suite ha contato 40 e la stessa asserzione fallisce anche nel singolo file. Con il pattern A/B/A/B/A/B/B, una settimana vale 24 pasti a piano. Escludere un giorno A dà 40 su due piani, escludere B dà 42. La prova dinamica alle sette date controllate è proposta.

## Proposta

Usare una data di riferimento controllata dal test e verificare righe attese per piano, giorno e pasto. Includere date che escludono sia A sia B.

## Beneficio atteso

Il test resta sensibile a una riga mancante e dà un risultato prevedibile ogni giorno. Verificare lunedì, mercoledì e venerdì con 40, gli altri giorni con 42, e l’idempotenza del secondo passaggio.

## Rischi e alternative

Cambiare il calendario del seed per soddisfare l’asserzione altererebbe i dati demo. Portare la soglia a ≥40 è più semplice ma perde precisione nei giorni da 42. Separare il controllo della data dal comportamento ordinario della demo.
