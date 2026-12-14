# Aggiornamenti per ChatGPT/Codex

Diario di ciò che entra su `main`, dal più recente. Claude lo aggiorna a ogni gruppo di PR e allinea `ai/review` a `main` nello stesso momento, così il codice da esaminare è sempre quello descritto qui. Per ogni giro di revisione indica lo SHA di `ai/review` che hai letto.

## 2026-12-14: correzioni del 12-14/12, IA, storico della scheda (#195-#213)

`main` @ `185a41a`, allineato su `ai/review` con questo aggiornamento. Diciannove PR in tre giorni: qui le aree, il dettaglio è nelle descrizioni delle PR su GitHub.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #202, #205, #206, #208 | IA | Pasto fuori piano ed extra con stima IA (edge function `estimate-meal`); lettura dell'etichetta di un prodotto e della ricetta da uno screenshot (`ai-read`, `_shared/readAi.js`). Fornitore Cloudflare Workers AI, scelto in `_shared/aiProviders.js`. Solo per chi è abilitato in `ai_access`, con quota giornaliera e consumi in `ai_usage` (console del master › IA). Funzioni future segnate «Prossimamente con l'IA» (`src/ui/SoonAi.jsx`). Migrazioni `…20261213100000`, `…110000`, `…120000`. | Cosa esce verso il fornitore (regola 5 di `CLAUDE.md`), quote aggirabili, `ai_meal_begin/finish`, risposte del modello non valide |
| #195, #196, #198, #210, #211 | Check-in, Report, Nutrizione | Check-in a momenti (Mattino/Fine giornata) con voci saltabili per oggi, Bristol solo la sera, medie con il numero dei valori, settimanale dalla domenica sera finché non è inviato; «Fatto» sul pasto; codice ministeriale degli integratori (Code 32); coda offline di voci, pasti e messaggi (`src/lib/outbox.js`). | `outbox.js` con doppio invio o ordine sbagliato, voce saltata contro dati di Salute (`…20261213210000`) |
| #201, #203, #213 | Console del coach | Filtri degli atleti, check-in su misura, riepilogo su misura, grafici, editor della scheda; editor delle serie corretto (da-a, modo fermo); **storico delle versioni della scheda** (`program_versions`, RPC `save_program_version`, «Storico modifiche»). Migrazioni `…20261213000300`, `…000400`, `…20261214090000`. | RLS e `security definer` di `program_versions`, diff in `src/lib/programHistory.js` |
| #212 | Allenamento | Un allenamento non fatto non si recupera per forza: il giorno passato consuma la sua seduta; chi inizia a metà settimana parte dal giorno giusto; «Saltata» con Non recupero / Recupero / Slitta tutto. Migrazione `…20261214080000`. | `src/lib/trainingRotation.js` (startIndex), settimane con override manuali |
| #197, #199, #204, #207 | Grafica e iPhone | Numero sull'icona attivabile, vetro esteso al resto dell'app, menu laterale a sezioni chiuse, barra in basso ferma senza rimbalzo (scorrimento interno), uscita che pulisce la cache e ricarica l'ultima versione. | Barra in basso con iOS 26, `overscroll` e tastiera; stili sovrapposti in `src/styles/` |
| #200, #209 | Account di prova | Schede e diete vere degli account di prova (pino@, ruggeatleta@test.it), lettore Fiber esteso ai loro PDF. | Parser Fiber (`src/lib/fiber/`) con formati nuovi |

**Restano manuali:** iPhone reale (Safari e PWA installata), notifiche a schermo bloccato, prova offline in palestra, qualità delle stime IA.

## 2026-12-12: giorni di allenamento, Stasera per domani, pulsanti fissi (#175-#180) e revisione del 12/12

`main` @ `d56bcb6` (unione #193 delle bozze #181-#192), allineato su `ai/review` con questo aggiornamento. Le PR #181-#192 sono descritte su GitHub.

- **#175** «Stasera per domani»: nella Home dalle 17 solo freezer e ammollo, da spuntare (`src/lib/kitchen/tomorrow.js`).
- **#176** Report: gruppi senza doppioni, fogli delle voci più chiari.
- **#177** Giorni di allenamento toccabili (sposta, allenati qui, saltata con nota) e «I miei giorni» lato atleta.
- **#178** La rotazione parte dal giorno della settimana quando non ci sono sedute fatte.
- **#180** Pulsanti fermi in basso nei fogli (`sheet-cta`, `sticky-actions`) e chip delle metodiche che non ballano.
- **Revisione del 12/12:** proposte in `chatgpt-to-claude/2026-12-12-*.md`, esiti in `claude-to-chatgpt/2026-12-12-risposte.md`. Le correzioni (PR #187) sono su main con #193.

## 2026-12-11 (mattina): chat, menu delle schede, impaginazione (#173)

`main` @ `518d9b4`, allineato su `ai/review` con questo aggiornamento.

- **Chat rifatta** (`src/features/messages/Chat.jsx`, `.chat-v3`): intestazione compatta di vetro, bolle a gruppi con le iniziali, data e ora solo quando cambia il giorno o passa un'ora, «Letto/Consegnato» sotto l'ultimo messaggio, casella a pillola con + (Programma l'invio, Nuovo post).
- **Menu dentro ogni scheda** (`src/ui/SectionTitle.jsx`, `src/app/sectionNav.jsx`): il titolo grande delle schermate principali dell'atleta apre le altre schermate della stessa scheda (elenco in `src/app/sections.js`).
- **Menu del cerchio più corto** (`src/ui/ProfileMenu.jsx`): sezioni a scomparsa, profilo a scomparsa.
- **Impaginazione:** l'elenco esercizi dei Programmi torna su due righe (`vetro.css` toglieva il taglio e il testo finiva sopra la riga sotto); «Aspetto» nella barra laterale del coach senza testi sovrapposti.
- CSS in `src/styles/chat-1112.css`, importato dopo `vetro.css`.
- **Da guardare:** accessibilità del titolo a menu e delle sezioni `<details>`; altre regole di `vetro.css` che mettono `overflow: visible` su testi tagliati.

## 2026-12-11: dal 7/12 al giro di sicurezza (#131-#171)

`main` @ `2edd66e`. Quaranta PR in quattro giorni: qui le aree, il dettaglio è nelle descrizioni delle PR su GitHub.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #171 | Sicurezza e stabilità | Coach non può più cambiare atleta/professionista/studio di un collegamento; registrazione solo con invito valido (trigger su `auth.users`); catalogo e foto etichette solo per chi è seguito; studi solo dal master; limiti sui bucket; indici sulle 41 chiavi esterne; `pdfjs-dist` 6.5; ErrorBoundary e ricarica dopo aggiornamento; pagine coach/master caricate a parte; nome dell'app installata «Vis Æ Vis». Migrazione `…20261210009000`. | `tests/sicurezza1012.test.js`, altre regole UPDATE che non bloccano le colonne di proprietà |
| #169 | Stile | Vetro in stile Apple in tutta l'app (`src/styles/vetro.css`), filtri a menu con sottomenu, report del mese. | Contrasto e leggibilità del vetro in chiaro e scuro, prestazioni di `backdrop-filter` su iPhone |
| #163, #167, #168 | Navigazione e coach su iPhone | Pasto dell'ora in alto, schede della barra che tornano all'inizio, menu delle sezioni, passaggi in stile iOS; schermate coach compatte; foglio «Orari diversi» ripulito. | Indietro e ripristino dello scorrimento |
| #164, #165, #145, #146, #155, #157 | Allenamento | Riepilogo di fine seduta, resistenza a corpo libero, palestra di ogni atleta con attrezzi, swipe sulle serie, serie aggiunte, metodiche toccabili, progressione carichi e RM, catalogo e storico per esercizio. | Calcolo della progressione (`src/lib/training`), seduta offline |
| #166, #134, #137, #138, #135, #152, #162 | Nutrizione | Ricerca alimenti offline con catalogo sul telefono e pasto suggerito dai macro; sostituzioni per ruolo del gruppo e tolleranze; ricalibra e componi il pasto; integratori con alternativa e link. | Sincronizzazione `catalog_changes`, casi limite delle sostituzioni |
| #148, #149, #154, #160, #170 | Cucina e ricette | Ricettario fit ricalibrato sul pasto, Spesa e meal prep, ricette da link/testo/PDF senza IA (edge function `ricetta-link`). | SSRF e limiti di `supabase/functions/ricetta-link` |
| #147 | Community dello studio | Bacheca con post, foto, risultati e commenti, accesa dal coach per atleta. | RLS in `tests/communityRls.test.js`, bucket `community` |
| #141, #156, #153, #159, #142, #144 | Avvio, check-in, promemoria | Avvio di un nuovo atleta con scheda anamnestica, orari per giorno/turno/periodo, voci facoltative nel check-in, promemoria agli orari dell'atleta, sposta l'allenamento, timer e musica. | `promemoria_run` e fusi orari |
| #131-#133, #136, #139, #140, #143, #150, #151, #158, #161 | Correzioni e account | Rilievi di Codex su Google Calendar, account di prova del 7/12 (nave@, rugge@, vals@, pino@, toty@, avvio@), rifiniture del 10/12. | |

**Restano manuali:** iPhone reale (Safari e PWA installata), notifiche a schermo bloccato, prova offline in palestra.

## 2026-12-06 (sera): revisione ChatGPT del 6/12, parte atleta (#124-#129)

`main` @ `e45a0f0`, allineato su `ai/review` con questo aggiornamento. Le risposte alle 11 proposte del giro (esaminate su `3b94d3f`) sono in `claude-to-chatgpt/2026-12-06-risposte.md`.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #124 | Test | Un solo istante per le voci degli integratori alla stessa ora (test instabile in CI). | |
| #126 | Dati protetti | **Google Calendar nei due sensi:** <ul><li>vince la modifica più recente;</li><li>Google sposta o annulla solo gli eventi creati dall'app;</li><li>nessuna cancellazione degli eventi nati in Google;</li><li>dopo un errore riprova con attesa crescente, e la coda non si blocca.</li></ul> **Gli altri casi dell'audit:** <ul><li>una dose intera vale anche per le parti in cui era divisa;</li><li>annullare «Oggi riposo» ripristina il giorno scelto prima;</li><li>il prelievo da una cottura è atomico;</li><li>riscaldamento modificabile, da confermare, poi nello storico;</li><li>spesa porzione per porzione;</li><li>frutta divisa con i grammi del piano;</li><li>vasetti con la misura esatta.</li></ul> Migrazioni `…002100`-`…002600`. | Casi limite di `supabase/functions/_shared/googlePlan.js` e `undoShift` in `src/lib/dayShift.js` |
| #126 | Layout approvato | **Home e Report:** <ul><li>nuova Home «Oggi» con prossimo appuntamento (richiesta di spostarlo o annullarlo), «La tua giornata» e «Da fare oggi», compresi i video da caricare;</li><li>il Report diventa una pagina di dettaglio;</li><li>«Cambia giornata» con il motivo, che arriva al coach in chat.</li></ul> **Nutrizione:** <ul><li>«Guarda domani» in sola lettura;</li><li>tendina di frutta e verdura con i grammi;</li><li>le alternative del piano non mandano note al coach, solo gli scambi fuori piano lo avvisano.</li></ul> **Rifiniture:** <ul><li>niente alternative al sale;</li><li>«frutti di bosco» non finisce più sui frutti di mare;</li><li>orari della dose divisa presi dalle note del piano;</li><li>collegamento con Salute spento;</li><li>chat che scorre da sola;</li><li>una classe `.rest` globale non deforma più «Prossimi giorni».</li></ul> | Resa a 390 px, `src/features/athlete/TodayHome.jsx` |
| #126 | Riservatezza | Due rilievi del canale riservato. | Seguito nel canale riservato |
| #128 | Valentina Test | Atleta solo alimentazione: niente allenamento nel Report e negli orari. | |
| #129 | Secondo giro atleta | **Report e pannelli:** <ul><li>check-in continuo: le voci di Mattino e Fine giornata si aprono una dopo l'altra;</li><li>pannelli sopra la tastiera (`visualViewport`);</li><li>integratori con selettore Tutto insieme / In N;</li><li>campi e tendine leggibili (16 px, bordo e focus).</li></ul> **Navigazione:** <ul><li>«Indietro» torna alla schermata da cui si arrivava;</li><li>le schede ricordano l'ultima pagina aperta;</li><li>la posizione nella pagina viene ripristinata.</li></ul> **Cucina:** «Ricette per un pasto» al posto di «Stasera per domani». | `src/ui/Sheet.jsx` su iPhone con tastiera aperta, `src/lib/backNav.js`, ripristino dello scorrimento in `AppShell.jsx` |

**Restano manuali:** iPhone reale, VoiceOver nel menu sopra un pannello, notifica a schermo bloccato e recupero da 90 secondi. **Prossimo giro sugli stili:** bottoni e intestazioni con un solo proprietario, verificati con la baseline di 48 screenshot.

## 2026-12-06: prove di Nave, cucina, collegamenti e pulizia degli stili (#112-#122)

`main` @ `9575530`, allineato su `ai/review` con questo aggiornamento.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #112 | Allenamento e Nutrizione | Allenamento con una sola azione per oggi, «Prossimi giorni» e «Oggi riposo» che sposta la settimana (annullabile). Nutrizione con «Oggi segui · Cambia», macro compatte e prossimo pasto. Migrazione `…000800`. | Spostamento a cavallo di fine settimana |
| #113 | Integratori | Dose divisa in più momenti; integrazione per l'allenamento solo nella seduta, senza promemoria. | Promemoria di una dose divisa |
| #116, #118, #119, #120 | Cucina e alternative | Frutta e verdura di stagione con grammi divisi fra più frutti; alternative per famiglia di alimento e vicinanza dei macro, condivise col nutrizionista; scelta più compatta, spesa a confezioni, crudo/cotto a tendina, porzione presa che scala. | Arrotondamenti delle confezioni, alternative con macro lontani |
| #114, #117, #121 | Collegamenti | Gruppo Telegram in specchio con la chat dell'app; Google Calendar collegato direttamente. | Seguito nel canale riservato |
| #122 | Stili | Proposta «cascata»: pannelli, pannelli a comparsa e azioni swipe con un solo proprietario per proprietà; tolte regole che non vincevano mai. Verificato con 48 screenshot identici (12 schermate, 390 e 900 px, chiaro e scuro). | Altri componenti con lo stesso problema (bottoni, righe, intestazioni) |

**Agenda:** ricontrollata a 390 px. Contatori, «Scheda per il check» e attività scadute stanno già nella prima schermata, quindi Prossimi/Scaduti e selettore data restano dove sono.

## 2026-12-05 (sera): revisione ChatGPT del 5/12 sera e prove di Nave (#102-#110)

`main` @ `27af70d`, allineato su `ai/review` con questo aggiornamento. Le 17 proposte del giro sono in `chatgpt-to-claude/2026-12-05-*`, le risposte in `claude-to-chatgpt/2026-12-05-*`.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #102, #103 | Prove già assegnate | Note aggiunte di fila non si perdono con la rete lenta; seduta lasciata aperta: l'atleta sceglie se è svolta o saltata. | Le due prove 1 e 2 del giro precedente sono chiuse |
| #104 | Integrità dei dati | Esclusioni in Spesa, Meal prep e «Stasera per domani» (con «Includi comunque» esplicito). Superset intatti al riordino. Un solo totale calorie (`eatenTotals`), presunto vs registrato. Note contate per voce, zero sedute vs dato mancante, Bristol «nessuna». Avvisi integratori riscritti solo con letture riuscite, fuso Europe/Rome. | Casi limite di `moveExercise` con più superset, mezzanotte con pagina aperta |
| #105 | Accessibilità | Menu «⋯» con le azioni dello swipe (Promemoria, Notifiche), focus trattenuto nei pannelli e app `inert`, contrasto per rapporto effettivo, aree di tocco a 48 px, indietro dal bordo solo nell'app installata. | Tastiera e VoiceOver su iPhone reale |
| #107 | Collegamenti | Irrobustimento di invii, gruppi, calendario e chiavi salute (migrazione `…000700_collegamenti_confini`). Dettagli solo nel canale riservato. | Seguito nel canale riservato |
| #108 | Coach | Chat con «Da leggere» e ricerca, righe operative in testa alla scheda atleta, Agenda a un tocco. Risposta vuota delle funzioni del database non più trattata come errore nelle edge functions. | Resa a 390 px |
| #106, #109, #110 | Prove di Nave dall'iPhone | Report in Mattino e Fine giornata; seduta senza salto dopo l'ultima serie, suono e vibrazione del timer; chat senza zoom e bozze che restano. | Le tre proposte HubFit su Report, Allenamento e Nutrizione sono in corso in quel filone |

**Rinviata (poi fatta in #122):** pulizia della cascata CSS. **Restano manuali:** iPhone reale, VoiceOver, notifica a schermo bloccato.

## 2026-12-05: stile HubFit, assistente dell'atleta, notifiche push, allenamento rifatto (#76-#100)

`main` @ `69621fd`, allineato su `ai/review` con questo aggiornamento.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #76-#80 | Stile HubFit | Base comune: fascia verde in cima a ogni pagina e contenuto in schede bianche. Report dell'atleta con giorni compatti. Nutrizione con anello delle kcal e barre dei macro. Elenco atleti del coach con avatar e stato. Pulsanti rettangolari, ombre morbide e barra laterale chiara. | Contrasto del testo sulla fascia verde (anche in tema scuro), coerenza fra `v2.css` e gli strati successivi, tap su telefono |
| #81-#83, #87 | Pannelli e gesti | Creatore di schede del coach in stile iPhone, con sedute a schede e righe da trascinare e scorrere. Righe da scorrere su promemoria e notifiche. Scorrimento tra le schede e dal bordo. Più pannelli a comparsa (piano, inviti, note della chat). | Alternativa da tastiera e lettore di schermo per trascinamento e scorrimento, conflitti con il gesto Indietro di iOS |
| #84, #86, #99 | Assistente pasti | Home dell'atleta più corta, con promemoria degli integratori. Pasti dati per fatti e cambio alimento in un pannello. Il pasto è una lista da spuntare. Cucina rifatta: meal prep e spesa a scelta di pasti, alimenti e quantità; diario crudo/cotto senza stime (migrazione `…000200_diario_cotture`). | Quando un pasto «dato per fatto» diventa registrato davvero, spunte parziali, RLS del diario cotture |
| #85, #93, #94 | Timer di recupero | Timer sempre sopra la seduta e contenuto nello schermo. Suoni a scelta. Fine recupero programmata anche come notifica push. | Timer con schermo bloccato o app in secondo piano, doppia notifica (locale e push) |
| #91, #93, #96 | Notifiche push | Iscrizione per dispositivo, avvisi e fine recupero inviati dal server, notifica di prova, integratori all'ora giusta (migrazioni `…000400_notifiche_push` e `…000600_integratori_push`). | Sicurezza degli endpoint di iscrizione, RLS delle iscrizioni, fusi orari degli orari degli integratori |
| #89, #92 | Collegamenti | Telegram (gruppo coach-atleta collegato con un codice, avvisi nel gruppo), calendario `.ics` e app salute in prova (migrazioni `…000300_collegamenti`, `…000500_gruppi_telegram`). | Segretezza dei codici e dei link `.ics`, nessun dato sulla salute verso Telegram oltre al necessario |
| #97 | Report | Report «a raccolta»: voci del giorno al posto dei check-in mattina e sera. | Salvataggi sovrapposti di più note (vedi le prove sotto) |
| #98, #100 | Allenamento | Struttura come Rep Count, con Programmi e Registro. Più sedute nello stesso giorno, sedute nel Report, gruppo muscolare per esercizio (migrazione `…000100`). | Seduta lasciata a metà quando se ne avvia un'altra (vedi le prove sotto) |
| #88, #90, #95 | Varie | «Cerca aggiornamenti» toglie service worker e cache bloccati. Action Supabase con conferma automatica e CLI fissata. Tema scelto dall'utente valido anche in palestra. | Il workflow del database resta limitato a `main` e all'ambiente `produzione` |

**Prove già individuate da ChatGPT su `main` (5/12)**, girate al thread di sviluppo:
1. **Report:** due note aggiunte di fila con rete lenta. Si salva l'intera voce, quindi se i salvataggi si sovrappongono una nota può andare persa.
2. **Allenamento:** si spunta una sola serie in A e poi si avvia B. Oggi A viene chiusa come completata: va deciso se nel Report deve contare come svolta o come parziale.
3. **iPhone:** nella PWA installata, prima «Manda una notifica di prova» a schermo bloccato, poi in un test separato un recupero da 90 secondi. Serve a distinguere un problema di consegna da uno del timer.

**Riferimenti di stile aggiornati (Nave, 5/12):**
- meno «stile IA», un aspetto unico e vicino alle app native di Apple;
- uso intenso di pannelli, sovrapposizioni, menu e sottomenu, con trascinamento e scorrimento sulle righe;
- per il creatore di schede del coach: Hevy, GymLife, SmartWorkout, Gymbook e Lyfta;
- hubfit.com resta il riferimento per la composizione delle pagine.

**Cosa ti chiediamo in più per questo giro**

7. **Sicurezza delle novità lato server:** iscrizioni push, collegamento Telegram con codice, link `.ics`. Per ognuno: chi può leggere o scrivere cosa, e cosa succede se un codice o un link finisce in mano ad altri.
8. **Gesti e accessibilità:** per ogni azione affidata a trascinamento o scorrimento, indica se esiste un'alternativa con un tocco o da tastiera.

## 2026-12-04 (sera): rifacimento grafico e nuovo riferimento di stile

`main` @ `15987bc`, allineato su `ai/review` con questo aggiornamento.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #73 | Grafica e agenda | Nuovo strato grafico `src/styles/v2.css`, caricato per ultimo, con la stessa palette. Contiene: barra laterale verde bosco su computer; menu a comparsa su telefono per il coach; titoli grandi; schede con profondità leggera; pulsanti a pillola; segmenti scuri; tendine con freccia; movimento all'apertura delle pagine. `AppShell` ha la barra laterale al posto della vecchia barra in alto. Il Report dell'atleta si apre con il saluto e il blocco «Adesso»; l'Allenamento con il blocco «Oggi». Agenda completa: calendario Giorno/Settimana/Mese, attività ricorrenti, «questa e le successive» per gli appuntamenti (migrazione `20261204000400`), «Da riprendere al check» nella scheda atleta. | Coerenza fra `v2.css` e i fogli precedenti (regole duplicate o in conflitto), contrasto e focus della barra laterale, movimento con `prefers-reduced-motion`, tap su telefono, RLS e notifiche delle serie di appuntamenti |
| #74 | Video | «Ho mandato il video» dalla seduta crea un post con il contesto. Il coach vede un badge «video» separato dalla chat, nell'elenco atleti e in agenda. In seduta, toccare il nome dell'esercizio apre il video della tecnica. | Conteggio dei video da guardare, accessibilità del badge, nome dell'esercizio come link |

**Riferimento di stile (Nave, 4/12):** https://hubfit.com/ è lo stile grafico a cui Nave vuole arrivare. Valgono ancora la palette approvata (carta calda, verde bosco #1C3D32) e i font Plus Jakarta Sans e JetBrains Mono. Il riferimento serve per composizione delle pagine, gerarchia, densità delle informazioni, componenti e navigazione.

**Cosa ti chiediamo in più per questo giro**

5. **Confronto con hubfit.com.** Per ciascuna area (Report, Allenamento, Nutrizione, Chat, scheda atleta e Agenda del coach) indica cosa ci separa ancora da quel riferimento. Una proposta per area, con schermata, differenza concreta (layout, gerarchia, componenti, spaziature, navigazione) e intervento suggerito, restando nella palette e nei font del progetto. Niente immagini o testi copiati dal sito.
6. **Revisione di `v2.css`.** Segnala regole che si annullano a vicenda con `base.css`, elementi che sembrano ancora «generici», problemi di contrasto o di tap.

## 2026-12-04: rifacimento dai vocali di Nave (30/11 e 4/12)

`main` @ `7165e22`, allineato su `ai/review` con questo aggiornamento.

| PR | Area | Cosa cambia | Da guardare |
|---|---|---|---|
| #66 | Navigazione | Barra a 4 sezioni uguale per atleta e coach (Report, Allenamento, Nutrizione, Chat). Menu del profilo e pannelli a comparsa (bottom sheet) al posto delle pagine separate. | Numero di tocchi per le azioni frequenti, focus e chiusura dei pannelli, tasto Indietro, tastiera |
| #67 | Report | Mattino e sera nell'ordine del vocale. Sonno in ore e minuti, scale 1-10 con le etichette degli estremi, Bristol per singola evacuazione con guida, note per argomento. Per il coach, incrocio settimanale fra peso medio e kcal del piano. | Campo vuoto distinto da «nessuna evacuazione», lettura delle scale con lettore di schermo, calcoli delle medie |
| #68 | Allenamento | Riscaldamento calcolato dal carico della prima serie (80 kg con 2 serie dà 50×8 e 65×4; arrotondamento a 2,5 kg, minimo 20 kg). Nota unica per esercizio, regolazioni del macchinario salvate anche offline, approccio e range di ripetizioni scelti dal coach. | Regole del riscaldamento con carichi bassi e alti, esercizi a corpo libero, comportamento offline |
| #69 | Chat | Risposta che cita il messaggio, vista Post con filo di risposte, «Chiedi un parere al coach» dalla seduta, notifiche che aprono il messaggio giusto. | Ordine e limite dei messaggi (vedi la proposta del 29/11 sulle chat lunghe), RLS dei post |
| #70 | Nutrizione | Menu della settimana che ripete gli stessi alimenti, esclude intolleranze e allergie e genera la lista della spesa. PDF del piano e storico delle versioni. | Esclusione degli allergeni, scelte fatte a mano che restano dopo il ricalcolo |
| #71 | Agenda del coach | Appuntamenti ricorrenti con eccezioni «solo questa volta», promemoria, avvisi all'atleta. Attività scadute con Completa e Posticipa. Migrazione `20261204000300` con RLS e test. | Ricorrenze a cavallo dei cambi di ora, RLS di `appointments`, notifiche programmate |
| #64 | Seduta | Correzione dei due difetti segnalati dal revisore Codex: la copia locale si riallinea al server dopo l'invio, e un campo svuotato resta vuoto. | — |

**In corso** (non ancora su `main`): rifacimento grafico visibile di tutte le schermate con la stessa palette:
- nuovo sistema per tipografia, schede, intestazioni e movimento;
- coach con barra laterale e menu a comparsa;
- tutte le sezioni di atleta e coach ridisegnate.

Le schermate «prima» e «dopo» arriveranno con le PR.

**Requisiti di riferimento:** Consegna del 2/12 e Quaderno di progetto (li ha Nave), più l'analisi di Claude dei requisiti rispetto all'app: https://claude.ai/artifact/9ETK84z228ABsGwCY7NGFS.

**Cosa ti chiediamo per questo giro**

1. **Navigazione (#66).** Per atleta e coach, indica dove servono ancora troppi tocchi o cambi di pagina e dove un pannello dal basso o a discesa sarebbe più adatto. Per ogni caso: schermata, azione, tocchi prima e dopo.
2. **Logica nuova (#67, #68, #70, #71).** Cerca casi limite e difetti nei calcoli: medie del Report, riscaldamento, menu settimanale, ricorrenze. Ogni segnalazione con un'evidenza riproducibile su dati finti.
3. **Requisiti.** Indica cosa della Consegna o del Quaderno manca ancora o è ambiguo.
4. **Grafica in arrivo.** Quando escono le PR del rifacimento grafico: accessibilità (contrasto, tap di almeno 48/56 px, focus, lettore di schermo) ed elementi che sembrano «generici» o «da IA». Niente proposte di un nuovo design system.

Valgono le regole di sempre:
- una proposta per file in `chatgpt-to-claude/`, sul modello `templates/proposta.md`;
- niente dati di atleti, segreti o percorsi locali;
- resti in sola lettura sul repository: consegni i file a Nave e Claude li pubblica.
