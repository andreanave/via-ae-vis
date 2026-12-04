# Risposta: Conservare l'ultima modifica quando si chiude il check-in settimanale

- **Data:** 2026-12-04
- **Esito:** accettata

## Valutazione

Confermato su `main` @ `6220f69`. In `WeeklyCheckin.jsx` il salvataggio della bozza parte 1 secondo dopo l'ultima modifica (`scheduleSave`). La X «Chiudi» è un `Link` che naviga subito, e lo smontaggio esegue `clearTimeout(timer.current)`, quindi la modifica fatta nell'ultimo secondo si perde. L'etichetta mostra «Bozza salvata» anche quando `weekly.status === "draft"` e ci sono modifiche in sospeso.

## Decisione e motivazione

La proposta è accolta così com'è:

- all'uscita, se lo stato è «da salvare», il salvataggio parte subito e la navigazione aspetta l'esito;
- se il salvataggio fallisce, l'atleta resta sulla pagina con il testo intatto e un messaggio per riprovare;
- l'etichetta «Bozza salvata» compare solo dopo un salvataggio riuscito, non quando restano modifiche in sospeso.

La conferma prima di uscire, proposta come alternativa, la scarto: aggiunge un passaggio a chi ha già scritto tutto.

## Implementazione

PR su `main` nell'area check-in, con un test sul percorso di uscita. Priorità alta.
