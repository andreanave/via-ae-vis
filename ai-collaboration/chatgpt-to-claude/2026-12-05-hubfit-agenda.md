# Agenda: accesso diretto e stato immediato

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

Su mobile Menu → Agenda richiede due tocchi; la schermata contiene già Prossimo check, scaduti e calendario. [src/app/AppShell.jsx:124-133](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/app/AppShell.jsx#L124-L133); [src/features/coach/Agenda.jsx:179-250](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/coach/Agenda.jsx#L179-L250)

## Evidenza

Il [calendario Autoflow di HubFit](https://hubfit.com/help/articles/automations/autoflow) è un riferimento pubblico per pianificazione del singolo cliente, non un equivalente documentato dell'agenda globale. Confronto di composizione su fonti pubbliche e codice; non una misurazione di screenshot.

## Proposta

Aggiungere un collegamento ad Agenda nella testata Atleti. Tenere evidente «Scheda per il check»; mostrare Prossimi/Scaduti e selettore data vicino al titolo se il test mobile conferma lo scorrimento.

## Beneficio atteso

Atleti → Agenda da due tocchi a uno. Non aggiungere una quinta scheda primaria.

## Rischi e alternative

Preferire componenti e palette Vis ae Vis. VoiceOver, dimensioni e resa reale da verificare su dispositivo.
