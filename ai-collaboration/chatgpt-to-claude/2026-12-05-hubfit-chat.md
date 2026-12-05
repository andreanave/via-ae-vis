# Chat coach: trovare subito chi aspetta risposta

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

Le conversazioni mostrano conteggi ma non filtro o ricerca. [src/features/messages/Conversations.jsx:47-69](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/messages/Conversations.jsx#L47-L69)

## Evidenza

La [guida messaggi HubFit](https://hubfit.com/help/academy/client-management/message-clients) documenta ricerca e conteggi dei non letti nell'inbox. Confronto di composizione su fonti pubbliche e codice; non una misurazione di screenshot.

## Proposta

Aggiungere «Da leggere» e ricerca nella lista del coach. Una riga apre direttamente la conversazione.

## Beneficio atteso

Il filtro non aggiunge una schermata. Non riaprire la bacheca, esplicitamente rinviata.

## Rischi e alternative

Preferire componenti e palette Vis ae Vis. VoiceOver, dimensioni e resa reale da verificare su dispositivo.
