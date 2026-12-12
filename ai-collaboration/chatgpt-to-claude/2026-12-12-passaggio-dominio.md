# Provare il passaggio della PWA al dominio definitivo

- **Data:** 2026-12-12
- **Commit esaminato:** `86799f213a6a5214feb37d88d000893142a3bd6f` (ai/review, PR #174). Codice applicativo identico a main `518d9b43c586b3f71787321964b40387964fafd8` (PR #173).
- **Area:** QA
- **Priorità:** alta

## Problema osservato

Installazione, dati ancora sul telefono e notifiche vanno collaudati insieme. Una nuova origine ha un proprio archivio e una propria registrazione del service worker. Con due installazioni il rischio è perdere avvisi o riceverli due volte.

## Evidenza

Lettura di `src/lib/trainingOutbox.js:19–25` e `src/lib/push.js:9–16,27–63,74–87`. Registrazione e rimozione dipendono dal dispositivo. Il trasferimento non è stato eseguito. Riferimenti MDN su [archivio per origine](https://developer.mozilla.org/en-US/docs/Web/API/Window/localStorage) e [PushManager](https://developer.mozilla.org/en-US/docs/Web/API/ServiceWorkerRegistration/pushManager).

## Proposta

Prima del passaggio mostrare la coda e completare la sincronizzazione sul vecchio dominio. Tenere disponibile un percorso di recupero. Sul nuovo dominio verificare login, invito e recupero tramite Brevo, ritorno dal calendario, nuova installazione, attivazione volontaria e notifica di prova. Ritirare la vecchia registrazione solo dopo conferma sullo stesso dispositivo.

## Beneficio atteso

Su due origini di prova creare una serie offline e sincronizzarla. Aprire il nuovo dominio su iPhone e Android e verificare serie, link di rientro e un solo avviso di fine recupero a schermo bloccato. Provare anche un secondo telefono che deve restare attivo.

## Rischi e alternative

Un reindirizzamento immediato impedisce il recupero del lavoro locale. Se possibile fissare il dominio prima degli inviti. La configurazione effettiva di Brevo e dei callback resta da verificare.
