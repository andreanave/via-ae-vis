# Accompagnare il focus nella conferma di fine seduta

- **Data:** 2026-11-29
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

`src/features/training/GymSession.jsx:242–249` smonta il pulsante attivatore senza trasferire il focus. La domanda e il conteggio non sono associati al dialogo. L’annullamento smonta la conferma senza ripristinare il focus.

## Evidenza

Evidenza da lettura statica. Aprire la conferma su una seduta sintetica incompleta con tastiera e lettore di schermo, poi annullare. Controllare focus e annuncio della domanda.

## Proposta

Associare la domanda alla conferma, spostare il focus iniziale su «Continua ad allenarti» e ripristinarlo sul pulsante iniziale dopo l’annullamento.

## Beneficio atteso

Verificare l’annuncio del conteggio, l’accessibilità delle azioni da tastiera e il ritorno del focus senza perdita della seduta.

## Rischi e alternative

Evitare di mettere il focus iniziale sull’azione di chiusura. Se la conferma deve bloccare il resto della pagina, valutare un dialogo modale con gestione completa del focus.
