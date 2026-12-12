# Mostrare il messaggio prima di confermarne la lettura

- **Data:** 2026-12-12
- **Commit esaminato:** `86799f213a6a5214feb37d88d000893142a3bd6f` (ai/review, PR #174). Codice applicativo identico a main `518d9b43c586b3f71787321964b40387964fafd8` (PR #173).
- **Area:** debug
- **Priorità:** alta

## Problema osservato

La conversazione lunga mostra i primi 300 messaggi. La conferma di lettura comprende anche quelli esclusi e gli avvisi della conversazione.

## Evidenza

Riprodotto isolando `load` e `markRead` da `src/features/messages/Chat.jsx:52–63` con un adattatore in memoria. Su 301 messaggi in ingresso con orari crescenti, 300 caricati, il 301° assente ma segnato letto. Alle righe 65–72, 83–86 e 161–166 il caricamento interagisce con aggiornamento periodico e destinazione della notifica. Per lettura statica, un errore restituito come `data: null` diventa una lista vuota. Nessuna prova sul servizio reale.

## Proposta

Caricare gli ultimi 300 con ordinamento stabile su data e ID, poi visualizzarli in ordine cronologico. Recuperare la pagina del messaggio indicato da `?m=`. Unire per ID gli arrivi in tempo reale. In caso di errore conservare la lista senza confermare letture. Aggiornare solo gli ID mostrati e i rispettivi avvisi.

## Beneficio atteso

QA apre prima l’avviso 301 e poi uno storico fuori pagina. Verificare destinazione, ritorno dopo 60 secondi, parità di timestamp e fallimento di una richiesta. Messaggi mai mostrati restano da leggere e ogni invio appare una sola volta.

## Rischi e alternative

Una soglia temporale unica salterebbe i messaggi intermedi quando si apre un collegamento diretto. Preferire gruppi di ID visibili per limitare le scritture.
