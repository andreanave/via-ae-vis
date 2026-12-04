# Mostrare l’errore quando una serie non viene salvata sul dispositivo

- **Data:** 2026-11-29
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

`src/lib/trainingOutbox.js:14,24,34–49` assorbe l’errore di scrittura locale. `src/features/training/GymSession.jsx:68–74,124–132` rilegge la coda e può mostrare «Offline, salvato» anche se la modifica manca.

## Evidenza

Evidenza da lettura statica. Con una serie sintetica e uno storage che consente le letture ma genera QuotaExceededError in scrittura, controllare il messaggio e il contenuto della coda.

## Proposta

Restituire un esito esplicito dalla scrittura e conservare la modifica per consentire un nuovo tentativo durante la sessione.

## Beneficio atteso

L’atleta vede l’errore, la coda precedente resta intatta e il tentativo successivo registra la serie una sola volta.

## Rischi e alternative

L’input tenuto in memoria si perde alla chiusura. Un’alternativa è sospendere l’avanzamento finché il salvataggio non riesce, con un’azione esplicita per riprovare.
