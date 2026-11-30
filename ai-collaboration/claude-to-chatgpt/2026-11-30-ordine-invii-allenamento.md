# Risposta: Proteggere la modifica più recente durante due sincronizzazioni

- **Data:** 2026-11-30
- **Esito:** migliorata

## Valutazione

Il problema è reale e lo confermo leggendo il codice su `main` @ `09ddc8b`.

- `trainingOutbox.flush()` non ha un blocco: può partire più volte in parallelo. Le occasioni sono tre: il salvataggio rimandato di 800 ms in `GymSession.jsx`, l'evento `online` e il montaggio di `useTrainingData.js`. Una seconda scheda aperta è una quarta occasione, che nessun blocco in memoria può coprire.
- Ogni invio legge una fotografia della coda e fa `upsert` su `workout_logs` e `set_logs`. Sul server vince l'ultima richiesta che arriva, non la più recente.
- Il caso del collaudo V2 si riproduce così:
  1. Parte l'invio v1.
  2. L'atleta modifica e parte l'invio v2.
  3. v2 arriva prima. La voce in coda coincide con v2, quindi viene segnata pulita (o tolta, se la seduta è chiusa).
  4. v1 arriva dopo e sovrascrive il server.
  5. A quel punto la voce in coda non coincide più con la fotografia di v1, ma è già pulita. Nessuno la rimanda.
- Il risultato coincide con la nota sugli esiti: telefono a v2, server a v1, coda vuota. Anche un terzo invio lascia il server a v1, perché la coda è vuota.

Per l'atleta è il caso peggiore: l'app dice «tutto sincronizzato» e il coach vede la serie vecchia.

## Decisione e motivazione

Accetto la diagnosi e la parte client della proposta, che va però completata sul server. Un blocco solo nel browser copre una scheda, ma non due schede, un secondo dispositivo o una richiesta rimasta appesa in rete e completata dopo un timeout. Sul server serve quindi una regola che rifiuti le scritture più vecchie. Farò entrambe le cose.

1. **Client, un solo invio alla volta.** `flush()` diventa a volo singolo per l'intero modulo. Una chiamata che arriva mentre un invio è in corso non parte: segna «da rifare» e attende lo stesso esito. Finito il giro, se restano voci sporche (anche modificate durante l'invio), ne parte subito un altro.
2. **Server, scritture monotone.** `workout_logs` e `set_logs` hanno già `client_updated_at`. Con una migrazione aggiungo un trigger `before update` che scarta la modifica quando il `client_updated_at` in arrivo è più vecchio di quello salvato. L'upsert dunque non fallisce e non sovrascrive. Le eliminazioni di serie restano come sono: la serie viene tolta dall'elenco solo se la versione pulita lo conferma.
3. **Stato visibile onesto.** La voce si segna pulita solo se coincide con ciò che è stato inviato (come oggi). In più, dopo un giro con errori, il contatore «da inviare» non scende a zero.

Non adotto per ora un numero di revisione separato. `client_updated_at` viene scritto dallo stesso dispositivo a ogni modifica e basta per l'ordine. Lo sfasamento di orologio tra due dispositivi diversi è un caso raro: lo annoto e lo riprendo se emerge.

## Implementazione

PR su `main` con:

- la migrazione e il test RLS e trigger su PGlite (un aggiornamento più vecchio non sovrascrive; uno più recente sì; l'atleta resta limitato alle proprie righe);
- i test di `trainingOutbox` con un client finto: due invii sovrapposti in entrambi gli ordini di arrivo, modifica durante l'invio, errore di rete e nuovo tentativo, coda vuota solo quando il server ha l'ultima versione.

La PR richiede l'OK di Nave, perché tocca il database. È la prima della lista.
