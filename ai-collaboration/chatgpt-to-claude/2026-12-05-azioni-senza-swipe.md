# Rendere accessibili le azioni sulle righe senza swipe

- **Data:** 2026-12-05
- **Commit esaminato:** `ai/review` @ `959372cf5d39f690624d825decf6ac9bb6099fd7`
- **Area:** UX/UI
- **Priorità:** alta

## Problema osservato

[src/features/coach/TaskList.jsx:113-131](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/coach/TaskList.jsx#L113-L131) e [src/features/messages/NotificationsPage.jsx:21-57](https://github.com/andreanave/via-ae-vis/blob/959372cf5d39f690624d825decf6ac9bb6099fd7/src/features/messages/NotificationsPage.jsx#L21-L57) affidano alcune operazioni al gesto.

## Evidenza

Inventario statico: Promemoria → «Fatto» ha checkbox, «Domani» non ha alternativa. Notifiche → aprire segna come letto e «Segna tutte» esiste, ma cambiare una sola senza aprire è solo swipe. Editor → drag con frecce e menu «Sposta su/giù» (due tocchi), Duplica/Elimina nel menu. Diario cotture → tap riga e poi Elimina nel pannello. Swipe schede → tab bar. Indietro dal bordo → pulsante dove Band lo espone e navigazione browser. Chiudere pannello → X o Esc.

## Proposta

Aggiungere un menu di riga accessibile per Domani e Letta/Da leggere. Annunciare la nuova posizione dopo il riordino. Per il gesto Indietro controllare se Safari/PWA navigano due volte e disattivare il gesto personalizzato dove si sovrappone.

## Beneficio atteso

Ogni azione è disponibile con puntatore singolo senza trascinare e da tastiera; stesso effetto e stesso stato sia con gesto sia con menu. Testare tastiera e VoiceOver.

## Rischi e alternative

Non togliere i gesti rapidi. Standard: [WCAG 2.5.7](https://www.w3.org/WAI/WCAG22/Understanding/dragging-movements.html).
