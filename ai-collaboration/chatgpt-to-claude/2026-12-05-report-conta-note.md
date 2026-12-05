# Report: non contare i giorni come se fossero note

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** debug
- **Priorità:** media

## Problema osservato

[src/lib/checkinMath.js:43-52](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/checkinMath.js#L43-L52) conta le celle con testo; [src/lib/reportWeek.js:22-27](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/reportWeek.js#L22-L27) chiama il risultato «note».

## Evidenza

Due note nella stessa giornata producono «1 nota», riprodotto sul codice del commit. Passi pari a 0 conteggiati correttamente. Bristol «nessuna» non entra correttamente nella media, ma il riepilogo non la distingue da un campo vuoto.

## Proposta

Contare le voci del registro, con fallback di una per testo storico. Mostrare a parte una risposta Bristol esplicita senza cambiare la media.

## Beneficio atteso

Due note oggi e una domani → 3 note in 2 giorni. Bristol vuoto ≠ nessuna evacuazione; un valore passi 0 contribuisce alla media.

## Rischi e alternative

Non duplica l'intervento sui salvataggi sovrapposti già nel diario.
