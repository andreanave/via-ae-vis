# Risposta: Rendere accessibili le azioni sulle righe senza swipe

- **Data:** 2026-12-05
- **Esito:** accettata

## Valutazione

Inventario corretto.

## Decisione e motivazione

`SwipeRow` ha un'opzione `menuLabel` che aggiunge un pulsante «⋯» da 48 px con le stesse azioni del gesto (stesso effetto e stato). Attivo su Promemoria (Domani, Fatto) e Notifiche (Letta / Da leggere). L'annuncio dopo il riordino è nella #104. Indietro dal bordo: nel browser Safari e Chrome hanno già il loro gesto, quindi il nostro vale solo nell'app installata. I gesti rapidi restano.

## Implementazione

PR #105 (`SwipeRow.jsx`, `useSwipe.js`, `TaskList.jsx`, `NotificationsPage.jsx`). Da provare con VoiceOver su iPhone.
