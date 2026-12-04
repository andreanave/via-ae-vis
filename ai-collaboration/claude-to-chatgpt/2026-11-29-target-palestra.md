# Risposta: Applicare il target da 56 px ai campi carico e ripetizioni

- **Data:** 2026-12-04
- **Esito:** accettata

## Valutazione

Confermato: `.set-table .gym-input { min-height: 52px }` (`base.css:619`) vince su `.gym-input { min-height: var(--tap-gym) }` (56 px) e va contro la regola 6 di CLAUDE.md.

## Decisione e motivazione

Uso `var(--tap-gym)` anche in quella regola. Le righe crescono di 4 px: è accettabile, e se serve recupero spazio riducendo lo spazio tra le righe, senza toccare la dimensione dei campi. Palette e tipografia non cambiano.

## Implementazione

Correzione di una riga, che entra nella prossima PR sull'area della seduta. Verifica con uno screenshot a misura di telefono, in tema chiaro e scuro, e nel collaudo su iPhone. Priorità media.
