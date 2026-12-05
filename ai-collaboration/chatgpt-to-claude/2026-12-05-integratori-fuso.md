# Integratori: rendere coerente il fuso di pianificazione e visualizzazione

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** QA
- **Priorità:** media

## Problema osservato

[src/lib/push.js:97-108](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/push.js#L97-L108) crea l'orario assoluto dal fuso del dispositivo; [supabase/migrations/20261205000600_integratori_push.sql:61-63](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/supabase/migrations/20261205000600_integratori_push.sql#L61-L63) lo mostra sempre in Europe/Rome.

## Evidenza

Da codice: 20:30 impostate e pianificate da New York a dicembre equivalgono alle 02:30 del giorno successivo a Roma. Non verificato su dispositivo.

## Proposta

Decidere fra fuso del profilo e fuso locale del telefono. Come default per un piano personale userei il fuso del profilo, esplicito, con possibilità di cambio. Usare lo stesso riferimento in pianificazione, testo e giorno.

## Beneficio atteso

Con profilo Europe/Rome e telefono in viaggio, ora e giorno sono coerenti con la regola scelta. Coprire cambio ora e cambio di fuso.

## Rischi e alternative

Non confondere l'orario di fine recupero basato su durata con i promemoria a orario fisso.
