# Garantire la leggibilità dei pulsanti con il colore dello studio

- **Data:** 2026-11-30
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** UX/UI
- **Priorità:** alta

## Problema osservato

Il form StudioManager.jsx:43–46 accetta colori esadecimali. src/ui/theme.js:29–43 sceglie il testo associato all’accento. src/styles/base.css:84–89 applica la combinazione ai pulsanti.

## Evidenza

Il rapporto UX documenta 2,66:1 tra #999999 e #f8f7f4. Con il verde di piattaforma misura 11,12:1 in chiaro e 10,12:1 in scuro. Prova sintetica sul calcolo dei colori; resa visuale da controllare.

## Proposta

Valutare entrambe le tinte di testo consentite e scegliere quella con contrasto sufficiente. Per link, badge e focus controllare anche le superfici su cui compare l’accento.

## Beneficio atteso

Rendere leggibile il testo normale dei pulsanti con obiettivo 4,5:1, conservando il design del 28/11. Controllare i due temi con colore ufficiale, grigio medio e colori estremi.

## Rischi e alternative

Una sostituzione globale potrebbe alterare il marchio. Alternativa: derivare una variante per i controlli, lasciando al logo il colore originale.
