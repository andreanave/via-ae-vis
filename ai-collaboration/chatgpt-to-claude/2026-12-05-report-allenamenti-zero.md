# Report settimanale: distinguere zero allenamenti da dato mancante

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** debug
- **Priorità:** media

## Problema osservato

[src/lib/checkinMath.js:88-98](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/checkinMath.js#L88-L98) crea il valore con soli conteggi positivi; [src/features/checkin/checkinApi.js:11-19](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/checkin/checkinApi.js#L11-L19) assorbe gli errori di lettura.

## Evidenza

Aggregazione sintetica eseguita: 0 sedute → null, voce richiesta mancante; 2 sedute completate nello stesso giorno → valore 2, 1 giorno. Nessuna prova UI.

## Proposta

Portare fino al riepilogo lo stato della fonte. Mostrare 0 su lettura riuscita e vuota, «non disponibile» e possibilità di riprovare su errore.

## Beneficio atteso

Settimana senza allenamenti confermabile; due nella stessa giornata non diventano una.

## Rischi e alternative

Non scrivere zeri artificiali nel registro. La decisione sulle sedute parziali resta separata.
