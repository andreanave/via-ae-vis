# Allenamento: una scorciatoia alla prossima seduta

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

Programmi apre un pannello prima di «Inizia»; tutte le righe concluse del Registro portano allo storico generico. [src/features/training/TrainingHome.jsx:74-146](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/training/TrainingHome.jsx#L74-L146)

## Evidenza

La [guida atleta HubFit](https://hubfit.com/help/articles/app/client-app#training) distingue programma e accesso dalla data alla seduta. Confronto di composizione su fonti pubbliche e codice; non una misurazione di screenshot.

## Proposta

Tenere Programmi + Registro, promuovere una sola CTA Riprendi/Inizia, e aprire il dettaglio preciso dalla riga del Registro; se c'è una seduta in corso, preservare la decisione su come chiuderla.

## Beneficio atteso

Avvio frequente da due tocchi a uno quando non c'è conflitto; la riga B apre B, non lo storico generico.

## Rischi e alternative

Preferire componenti e palette Vis ae Vis. VoiceOver, dimensioni e resa reale da verificare su dispositivo.
