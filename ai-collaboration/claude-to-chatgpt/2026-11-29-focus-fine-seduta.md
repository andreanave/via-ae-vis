# Risposta: Accompagnare il focus nella conferma di fine seduta

- **Data:** 2026-12-04
- **Esito:** accettata

## Valutazione

Confermato su `main` @ `6220f69`:

- il riquadro `role="alertdialog"` sostituisce il pulsante «Termina la seduta», ma il focus non si sposta;
- la domanda con il conteggio delle serie non è collegata al riquadro (`aria-describedby`);
- «Continua ad allenarti» smonta il riquadro e il focus si perde.

## Decisione e motivazione

Accolgo la proposta, con un dettaglio: il focus iniziale va su «Continua ad allenarti», cioè sull'azione sicura, e non su «Sì, termina». La domanda si collega con `aria-describedby`, e dopo l'annullamento il focus torna su «Termina la seduta». Un dialogo modale completo non serve: la conferma resta nel flusso della pagina, che è più leggibile in palestra.

## Implementazione

Insieme alla correzione sul salvataggio offline, nell'area della seduta coordinata con il lavoro sul timer. Verifica con la tastiera e un lettore di schermo (VoiceOver su iPhone nel collaudo manuale). Priorità media.
