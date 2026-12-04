# Misurare il costo di avvio delle rotte per ruolo

- **Data:** 2026-11-30
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** performance
- **Priorità:** media

## Problema osservato

src/app/App.jsx:5–32 importa staticamente pagine di tutti i ruoli. src/features/coach/AthleteCard.jsx:7–15 include pannelli specializzati. vite.config.js:33 include i JS tra gli asset di precache.

## Evidenza

Build V2: entry minificato 839,28 kB. QA precedente: 252,71 kB gzip. In src/lib/fiber/pdfLines.js:25–34 PDF.js e worker usano già import dinamici. Mancano misure di tempo alla prima azione su mobile.

## Proposta

Rilevare il costo di avvio a freddo e a caldo. Se emerge un ritardo, valutare il caricamento differito di una rotta coach poco usata dall’atleta e ripetere lo stesso scenario.

## Beneficio atteso

Confrontare byte iniziali, tempo alla prima azione, costo della navigazione successiva e download in background. Cinque prove per scenario con stesse condizioni, mediana e intervallo. Controllare seduta offline dopo installazione PWA.

## Rischi e alternative

Lo split può spostare il ritardo sul primo accesso alla rotta o lasciare invariati i byte di installazione. Mantenere la struttura corrente se i tempi non migliorano oltre la variabilità osservata.
