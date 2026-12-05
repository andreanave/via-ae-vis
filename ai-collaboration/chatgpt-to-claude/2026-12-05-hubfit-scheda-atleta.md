# Scheda atleta: rendere operative le informazioni in testa

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

Prossimo check esiste già prima dei grafici; i percorsi a Report e Chat restano distribuiti. [src/features/coach/AthleteCard.jsx:110-162](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/coach/AthleteCard.jsx#L110-L162)

## Evidenza

La [panoramica cliente HubFit](https://hubfit.com/help/articles/main/clients#the-client-overview-tab) concentra lo stato cliente in schede operative. Confronto di composizione su fonti pubbliche e codice; non una misurazione di screenshot.

## Proposta

Mantenere Prossimo check e aggiungere al massimo due righe operative: ultimo Report disponibile e Chat non letta, riusando link esistenti. Appunti privati dietro il pannello.

## Beneficio atteso

Una riga apre il dato o la conversazione corretta; nessun doppione del prossimo check.

## Rischi e alternative

Preferire componenti e palette Vis ae Vis. VoiceOver, dimensioni e resa reale da verificare su dispositivo.
