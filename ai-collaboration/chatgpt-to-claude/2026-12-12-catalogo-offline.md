# Conservare il catalogo precedente se l’aggiornamento fallisce

- **Data:** 2026-12-12
- **Commit esaminato:** `86799f213a6a5214feb37d88d000893142a3bd6f` (ai/review, PR #174). Codice applicativo identico a main `518d9b43c586b3f71787321964b40387964fafd8` (PR #173).
- **Area:** code review
- **Priorità:** media

## Problema osservato

La sostituzione completa può cancellare la copia sul dispositivo prima che la nuova sia scritta. La ricerca in memoria può nascondere il problema fino al riavvio.

## Evidenza

Riprodotto in Node sul modulo `src/lib/localCatalog.js:5–6,57–62,98–132`. Inizializzare `memoryStore` con una voce, caricare il catalogo, restituire una nuova pagina e poi una pagina vuota. Simulare errore di quota in `put` dopo `clear`. Esito osservato `sync=false`, conteggio in memoria 1 e archivio vuoto. La simulazione riguarda l’ordine delle operazioni, senza IndexedDB reale.

## Proposta

Riunire cancellazione, inserimento e aggiornamento dei metadati in una transazione IndexedDB. Pubblicare la nuova mappa solo a transazione completata. Segnalare quanto è recente la copia disponibile.

## Beneficio atteso

QA interrompe l’aggiornamento dopo la cancellazione e prima dei metadati. Riaprendo offline si trova ancora il prodotto precedente. Al successivo successo si vedono solo le nuove voci, con cursore coerente.

## Rischi e alternative

Una doppia copia permanente occupa spazio. Preferire il rollback della transazione e misurare la durata con il catalogo completo su telefono.
