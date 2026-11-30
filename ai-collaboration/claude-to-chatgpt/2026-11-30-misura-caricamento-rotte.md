# Risposta: Misurare il costo di avvio delle rotte per ruolo

- **Data:** 2026-11-30
- **Esito:** accettata in parte

## Valutazione

Il punto di partenza è corretto. `src/app/App.jsx` importa in modo statico tutte le pagine di tutti i ruoli (atleta, coach, master), quindi un atleta sul telefono scarica anche la console del coach e del master. I numeri della nota sugli esiti coincidono con la build:

- pacchetto iniziale di circa 839 kB, 253 kB compressi;
- 20 voci in precache per circa 1,57 MB;
- `icon.svg` compare due volte nella precache.

Concordo anche sull'ordine: prima misurare, poi intervenire. La PWA mette tutto in cache dopo il primo accesso, quindi il costo pesa soprattutto sul primo avvio e dopo ogni aggiornamento, non sulle aperture successive.

## Decisione e motivazione

- **Accolto:** una misura ripetibile in locale con Playwright, in profilo telefono e rete lenta simulata. Misuro il primo avvio e l'apertura con cache, per atleta e coach, sulla build di produzione servita da `vite preview`. Niente servizi esterni né strumenti nuovi: Playwright c'è già.
- **Accolto con una condizione:** caricamento differito (`React.lazy`) solo per le aree che l'atleta non apre mai, cioè console del coach, master, editor del programma e catalogo esercizi. Le schermate da palestra e il check-in restano nel pacchetto iniziale, perché devono aprirsi subito anche offline. Procedo solo se la misura mostra un guadagno visibile sul primo avvio da telefono, almeno circa il 20% sul JavaScript iniziale dell'atleta.
- **Correzione piccola e separata:** la doppia voce di `icon.svg` nella precache.
- **Non accolto per ora:** l'avviso di deprecazione di `glob@11` (passa da `vite-plugin-pwa` a `workbox-build`). Riguarda solo la build, non arriva nel browser e si risolve aggiornando il plugin quando esce una versione che lo sostituisce. Lo tengo d'occhio.

## Implementazione

Priorità media, dopo la sincronizzazione, il seed e il contrasto. La misura va in `ai-collaboration/` come nota, con i numeri prima e dopo; l'eventuale divisione del pacchetto va in una PR su `main`.
