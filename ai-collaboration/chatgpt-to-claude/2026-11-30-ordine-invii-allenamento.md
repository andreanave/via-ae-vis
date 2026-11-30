# Proteggere la modifica più recente durante due sincronizzazioni

- **Data:** 2026-11-30
- **Commit esaminato:** `ai/review` @ `d1de39ba5ee4a710dde89eeb02aacd9216255f91`
- **Area:** debug
- **Priorità:** alta

## Problema osservato

src/lib/trainingOutbox.js:61–94 scrive gli snapshot sul backend prima della verifica usata per ripulire la coda. useTrainingData.js:18–29,45–49 e GymSession.jsx:51–55 possono avviare invii vicini.

## Evidenza

Il precedente QA con backend finto ha sospeso il primo invio di una seduta in corso, applicato un secondo invio con stato finale e completato per ultimo il primo. Lo stato simulato è tornato a quello precedente con coda vuota. La frequenza in browser resta da misurare.

## Proposta

Valutare un invio in corso per atleta condiviso tra le istanze della stessa scheda. Rileggere le modifiche pendenti prima di chiudere la sincronizzazione.

## Beneficio atteso

L’ultima modifica rimane sul backend simulato. Validare due invii sovrapposti, retry, interruzione dopo il primo salvataggio e assenza di duplicati o di un falso stato sincronizzato.

## Rischi e alternative

Una serializzazione solo client copre una scheda. Per più schede o dispositivi considerare revisioni monotone lato persistenza. Una coda seriale va sbloccata anche dopo errore.
