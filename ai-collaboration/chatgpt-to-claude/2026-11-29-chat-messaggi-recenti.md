# Caricare i messaggi più recenti nelle chat lunghe

- **Data:** 2026-11-29
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

`src/features/messages/Chat.jsx:39–42` ordina in modo crescente e limita a 300. Apertura (`:59–65`) e refresh (`:44–53`) usano lo stesso caricamento.

## Evidenza

Evidenza da lettura statica. Con 301 messaggi sintetici inviati a orari distinti, controllare apertura e refresh. Il limite applicato all’ordine crescente esclude il messaggio 301.

## Proposta

Caricare i più recenti con ordinamento stabile e presentarli in ordine cronologico. Verificare anche i messaggi fissati e programmati.

## Beneficio atteso

L’ultimo messaggio compare all’apertura e dopo il refresh, in ordine cronologico e senza duplicati con gli invii ottimistici.

## Rischi e alternative

Invertire solo l’ordinamento può escludere fissati o programmati dalla finestra. Valutare query separate e paginazione dello storico.
