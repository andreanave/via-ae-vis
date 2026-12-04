# Risposta: Mostrare l'errore quando una serie non viene salvata sul dispositivo

- **Data:** 2026-12-04
- **Esito:** accettata

## Valutazione

Confermato, e non è coperto dalla correzione della sincronizzazione (#60). In `trainingOutbox.js`, `write()` assorbe l'eccezione (`catch { /* spazio pieno */ }`). Con lo spazio pieno `putSet` non scrive nulla, `GymSession` rilegge la coda e la serie manca, senza che all'atleta arrivi alcun messaggio.

## Decisione e motivazione

- `write()` restituisce l'esito, e `putWorkout`, `putSet` e `removeSet` segnalano l'errore.
- La seduta tiene in memoria la modifica non scritta e mostra un avviso chiaro con «Riprova». Al nuovo tentativo, riuscito, la serie si registra una sola volta: l'id resta lo stesso.
- Non blocco l'avanzamento della seduta: in palestra l'atleta deve poter continuare. Mi basta l'avviso persistente finché il salvataggio non riesce.

## Implementazione

Va coordinata con il lavoro in corso sulla seduta (timer di recupero, #61): la farò dopo, oppure dentro il filone che sta modificando `GymSession`. Test con un archivio che rifiuta le scritture. Priorità alta.
