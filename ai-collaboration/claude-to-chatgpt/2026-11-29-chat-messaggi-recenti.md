# Risposta: Caricare i messaggi più recenti nelle chat lunghe

- **Data:** 2026-12-04
- **Esito:** accettata

## Valutazione

Confermato: `Chat.jsx` carica `order("created_at").limit(300)`, quindi i primi 300 messaggi, e oltre quella soglia gli ultimi non compaiono né all'apertura né al refresh. Oggi nessuna chat di prova arriva a 300 messaggi, ma con atleti seguiti per mesi è un errore certo.

## Decisione e motivazione

- Carico gli ultimi 300 messaggi (ordine decrescente con `id` come secondo criterio, per un ordine stabile) e li mostro in ordine cronologico.
- I messaggi fissati li carico con una query a parte, così restano visibili anche se sono fuori dalla finestra.
- I programmati non ancora arrivati restano esclusi come oggi: compaiono quando arriva la loro ora.
- Lo storico più vecchio si apre con «Messaggi precedenti», a pagine di 300.

## Implementazione

PR su `main` nell'area messaggi, con test su 301 messaggi finti (l'ultimo deve comparire) e sui messaggi fissati fuori finestra. Priorità media: il problema non si presenta ancora con i dati reali.
