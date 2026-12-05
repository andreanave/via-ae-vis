# Nutrizione: far trovare subito il prossimo pasto

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

Macro, Cucina e pasti competono per il primo schermo. [src/features/nutrition/AthletePlan.jsx:191-224](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/nutrition/AthletePlan.jsx#L191-L224)

## Evidenza

Le [anteprime coaching HubFit](https://hubfit.com/platform/coaching) distinguono il riepilogo nutrizionale dal dettaglio pasto. Confronto di composizione su fonti pubbliche e codice; non una misurazione di screenshot.

## Proposta

Compatta le macro, porta subito sotto il pasto di oggi/prossimo, colloca Cucina dopo i pasti e conserva il PDF nel menu esistente.

## Beneficio atteso

Sempre un tap sul pasto, ma meno scorrimento. Nessun obbligo di registrazione del piano.

## Rischi e alternative

Preferire componenti e palette Vis ae Vis. VoiceOver, dimensioni e resa reale da verificare su dispositivo.
