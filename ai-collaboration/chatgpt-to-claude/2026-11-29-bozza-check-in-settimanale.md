# Conservare l’ultima modifica quando si chiude il check-in settimanale

- **Data:** 2026-11-29
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** QA
- **Priorità:** alta

## Problema osservato

`src/features/checkin/WeeklyCheckin.jsx:115–125` accoda il salvataggio con un ritardo di un secondo. Il link a `:169` fa navigare subito e lo smontaggio cancella il timer (`:49`). Una bozza precedente può far mostrare «Bozza salvata» anche con modifiche pendenti (`:176`).

## Evidenza

Evidenza da lettura statica. Con una bozza sintetica già esistente, modificare una nota, premere Chiudi entro un secondo e riaprire la settimana. Il percorso di uscita annulla il salvataggio programmato.

## Proposta

Salvare le modifiche pendenti prima di navigare e mostrare l’esito effettivo. Conservare il testo e consentire di riprovare in caso di errore.

## Beneficio atteso

L’ultima nota ricompare alla riapertura. Se il salvataggio fallisce, la nota resta disponibile e il messaggio permette di riprovare.

## Rischi e alternative

L’uscita attende il salvataggio solo in presenza di modifiche. In alternativa, chiedere conferma prima di uscire con modifiche non salvate.
