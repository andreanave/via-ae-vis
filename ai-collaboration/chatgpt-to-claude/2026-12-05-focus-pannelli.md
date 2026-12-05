# Focus nei pannelli e nei menu sovrapposti

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** alta

## Problema osservato

[src/ui/Sheet.jsx:12-39](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/ui/Sheet.jsx#L12-L39) apre, chiude con Esc e ripristina il focus, senza trattenere Tab; [src/ui/Menu.jsx:24-59](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/ui/Menu.jsx#L24-L59) ripristina il focus con Esc, non alla selezione normale.

## Evidenza

Ispezione statica; non provato con VoiceOver. Il nuovo uso intensivo dei pannelli rende più frequente il problema già segnalato il 4/12.

## Proposta

Gestire il focus del pannello più alto, rendere non interattivo lo sfondo e ripristinare il trigger o la riga vicina. Se un menu apre un pannello, portare il focus al nuovo pannello, non al trigger dietro.

## Beneficio atteso

Tab e Shift+Tab non escono; Esc chiude un livello; dopo una cancellazione il focus resta nella lista. Sequenza da provare anche con VoiceOver.

## Rischi e alternative

Testare menu montati fuori dal pannello e pannelli annidati. [Pattern WAI](https://www.w3.org/WAI/ARIA/apg/patterns/dialog-modal/).
