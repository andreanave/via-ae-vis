# Report: mostrare subito la prima voce da completare

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

[src/features/report/ReportHome.jsx:167-210](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/report/ReportHome.jsx#L167-L210) mostra data selezionata e righe omogenee; il settimanale viene dopo.

## Evidenza

La [dashboard atleta HubFit](https://hubfit.com/help/articles/app/client-app#dashboard) porta in primo piano le cose da fare e consente di espandere quelle concluse. Confronto di composizione su fonti pubbliche e codice; non una misurazione di screenshot.

## Proposta

Mostrare «Mancano N» e un richiamo alla prima voce incompleta che apre il pannello esistente. Conservare cronologia e lista del giorno.

## Beneficio atteso

Un tocco alla prima voce anche se fuori schermo; nessun invio obbligatorio del Report.

## Rischi e alternative

Preferire componenti e palette Vis ae Vis. VoiceOver, dimensioni e resa reale da verificare su dispositivo.
