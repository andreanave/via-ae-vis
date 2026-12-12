# Unificare il menu delle schede e rimuovere i collegamenti obsoleti

- **Data:** 2026-12-12
- **Commit esaminato:** `86799f213a6a5214feb37d88d000893142a3bd6f` (ai/review, PR #174). Codice applicativo identico a main `518d9b43c586b3f71787321964b40387964fafd8` (PR #173).
- **Area:** UX/UI
- **Priorità:** media

## Problema osservato

Le cinque schede e le loro destinazioni sono definite più volte. Restano componenti isolati e regole che si annullano fra loro. Questo rende rischioso aggiornare testi e navigazione insieme.

## Evidenza

Lettura statica di `src/app/AppShell.jsx:41–49` e `src/app/sections.js:7–41`. La stessa destinazione è chiamata «Nutrizione» e «Il tuo piano». `src/app/App.jsx:91–101` monta ProgressPage e KitchenHome. Nessun riferimento in src a `src/features/progress/AthleteProgress.jsx:5` e `src/features/kitchen/TonightCard.jsx:13–37` oltre alle definizioni. «Stasera per domani» è ancora attivo in `src/features/kitchen/KitchenHome.jsx:31–33` e citato da `src/features/kitchen/PrepPage.jsx:194`. La pagina Cucina resta raggiungibile.

## Proposta

Derivare barra e menu da ATHLETE_SECTIONS. Distinguere la sezione «Nutrizione» dalla sottovoce «Piano di oggi». Conservare i promemoria di preparazione sotto «Da preparare per domani» aggiornando il rimando, separati dalle ricette. Rimuovere i due componenti isolati dopo controllo degli import esterni. In `src/ui/SectionTitle.jsx:27–58` spostare il focus sulla voce attiva e ripristinarlo alla chiusura. Se si conserva il ruolo menu, gestire frecce, Home ed End.

## Beneficio atteso

UX/UI confronta titoli, percorso indietro, moduli disattivati e navigazione da tastiera e VoiceOver. Verificare a 390 e 900 px in entrambi i temi un programma con titolo lungo. Nessuna modifica a vetro, palette o font.

## Rischi e alternative

Per `.rc-program-ex` confrontare `src/styles/assistente.css:325`, `campi-0612.css:77`, `vetro.css:212` e `chat-1112.css:169` nella stessa directory. Rimuovere il selettore dal gruppo che forza overflow visibile se il confronto conferma il taglio previsto su due righe. Conservare il reindirizzamento da /cucina/menu per i vecchi link. Nessuna regressione visiva è stata misurata.
