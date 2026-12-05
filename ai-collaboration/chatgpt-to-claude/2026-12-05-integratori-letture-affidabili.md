# Integratori: una lettura fallita non deve cambiare i promemoria

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

[src/features/athlete/useAthleteDay.js:24-30](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/athlete/useAthleteDay.js#L24-L30) converte gli errori in piano nullo/orari vuoti; [supabase/migrations/20261205000600_integratori_push.sql:25-34](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/supabase/migrations/20261205000600_integratori_push.sql#L25-L34) sostituisce gli avvisi futuri.

## Evidenza

Rilievo statico: se la lettura del piano fallisce ma la sincronizzazione riesce, una lista vuota può cancellare gli avvisi; se falliscono gli orari, possono subentrare i default.

## Proposta

Aggiornare solo con dati autorevoli letti con successo; lista vuota solo quando l'assenza del piano è stata confermata. Mostrare stato e modo di riprovare.

## Beneficio atteso

Con un piano fittizio e due avvisi futuri, la lettura fallita non li elimina; la rimozione confermata del piano sì.

## Rischi e alternative

Usare prove isolate con simulazione del servizio, non il canale reale.
