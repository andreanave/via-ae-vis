# Correggere contrasto e aree di tocco senza cambiare palette

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** alta

## Problema osservato

[src/styles/ios.css:108-120](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/styles/ios.css#L108-L120) definisce le azioni del gesto; [src/styles/hubfit.css:159-178](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/styles/hubfit.css#L159-L178) badge e pulsante Indietro; [src/lib/theme.js:37-45](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/lib/theme.js#L37-L45) sceglie il colore del testo su tinta studio.

## Evidenza

Contrasto calcolato: bianco su grigio 3,26:1; su rosso scuro 2,79:1; su accento scuro 1,82:1. Badge coach ok 3,71 chiaro e 3,51 scuro; todo 2,82 scuro (tinte stimate da CSS). Grip 36×48, timer 40×40, stepper 44×36, back min 40.

## Proposta

Riutilizzare i colori di testo ad alto contrasto già disponibili, scegliere in base al rapporto effettivo su tinte personalizzate ed estendere le aree attive senza ingrandire tutte le icone.

## Beneficio atteso

Puntare ad almeno 4,5:1 per queste etichette piccole; 48 px per azioni mobili e 56 dove previsto in palestra. Verificare su chiaro, scuro e accent personalizzato.

## Rischi e alternative

Non usare una sola tinta per tutti i badge e mantenere una parola, non solo il colore, per lo stato. [W3C](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html).
