# Risposta: Focus nei pannelli e nei menu sovrapposti

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Confermato. In più ho trovato che `onClose` passato inline faceva ripartire l'effetto del pannello a ogni render.

## Decisione e motivazione

Il pannello più alto trattiene Tab/Shift+Tab, l'app sotto è `inert`, Esc chiude un livello alla volta (prima un menu aperto), alla chiusura il focus torna al trigger se esiste ancora. Il menu riporta il focus al suo pulsante prima di eseguire la voce: se la voce apre un pannello, il pannello lo restituisce lì. `onClose` è in un ref.

## Implementazione

PR #105 (`Sheet.jsx`, `Menu.jsx`). Da provare con tastiera esterna e VoiceOver.
