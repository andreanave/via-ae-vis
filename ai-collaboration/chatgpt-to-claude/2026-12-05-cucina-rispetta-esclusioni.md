# Cucina: applicare le esclusioni anche a Spesa e Meal prep

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

[src/features/kitchen/MealPicker.jsx:25-30](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/kitchen/MealPicker.jsx#L25-L30) invoca la scelta automatica senza preferenze; [src/lib/kitchen/selection.js:30-36](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/kitchen/selection.js#L30-L36) riparte dalla prima opzione in assenza di scelta. Entrambe le pagine usano il picker.

## Evidenza

Regressione già segnalata dopo la #86 e ricontrollata sul commit di questo giro per ispezione. Caso sintetico eseguito sul codice equivalente di main: tre pasti da 100 g, A escluso e B compatibile → 300 g di A; A e B esclusi → ancora A. Non è una nuova segnalazione da aprire in parallelo.

## Proposta

Applicare lo stesso filtro a scelta automatica, default e scelte salvate; distinguere esclusioni non caricate da nessuna esclusione. Mostrare «nessuna alternativa compatibile» con un'azione esplicita, senza cambiare il piano approvato.

## Beneficio atteso

Tre pasti producono 300 g di B quando compatibile; se nessuna opzione lo è, il pasto risulta incompleto e nessuna opzione esclusa finisce in spesa o prep. Controllare anche la scelta manuale e l'aggiornamento delle preferenze.

## Rischi e alternative

Non proporre alimenti esterni al piano e non presentare la lista come garanzia per allergie.
