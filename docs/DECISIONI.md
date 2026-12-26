# Decisioni, trappole e cosa manca

## Prodotto: scelte da rispettare

- La scheda di allenamento si scrive nell'app; il piano alimentare nasce fuori (Fiber) e si importa dal PDF.
- **Nessun automatismo scavalca il coach**: l'app mostra e propone, decide il coach.
- L'atleta non va appesantito: niente pagine, contatori o moduli in più se non servono davvero.
- Lo storico degli atleti non si cancella mai.
- I dati stimati si dichiarano tali; se un dato manca si chiede, non si inventa.
- Telegram e notifiche push portano solo titolo e link, mai valori di check-in o di salute.
- Video delle esecuzioni (Nave 24/12): solo link esterni scelti dal coach (YouTube, Vimeo, Drive, altri), nessun file caricato.
  Il video parte dentro l'esercizio quando il sito lo permette; il sito si contatta solo quando si apre il video.
- Catalogo esercizi (24/12): un esercizio usato in una scheda si archivia, non si elimina (`exercises.archived_at`). Unendo due
  doppioni (`merge_exercises`) le schede tengono il nome scritto, perché lo storico dei carichi va per nome. Negli elenchi c'è
  la figura del muscolo (`src/ui/MuscleFigure.jsx`), non l'anteprima di YouTube, per la regola sui video qui sopra.
- Bot Telegram (Nave 23/12): gli avvisi personali arrivano solo in privato. Nel gruppo coach-atleta il bot copia la chat (con il
  consenso dell'atleta), segnala nell'app i video dell'atleta con il link al messaggio (il file resta su Telegram) e ricorda video
  da mandare, appuntamenti (solo giorno e ora) e scheda nuova. Le foto non escono mai dal gruppo.
- La guida del primo accesso si vede una volta; chiusa con la X torna al massimo una seconda. Chi usava già l'app vede solo la parte sulle notifiche.
- Il permesso delle notifiche si chiede sempre dopo un tocco e una spiegazione, mai all'apertura.
- «Non disturbare» ritarda gli avvisi, non li cancella. Appuntamenti, promemoria, integratori e fine recupero arrivano all'ora scelta.
- La configurazione passo passo dello studio parte da ciò che c'è già e non azzera niente.
- I dati importati dal telefono non sovrascrivono quelli scritti a mano.
- Una seduta non fatta è persa: nessun recupero forzato. L'atleta può scegliere di recuperarla o far slittare tutto.
- Un allenamento fatto e non segnato si registra dopo, nel suo giorno e ai suoi orari (`exercise_notes._late`, senza timer).
  L'app chiede di ieri una volta sola; «Non l'ho fatto» toglie l'avviso e non segna niente.
- Le note dell'atleta su un esercizio si rivedono solo nei 2 allenamenti dopo; quella «fissa» resta (`machine_settings.pinned_note`).
- A fine seduta l'app dice cosa manca, ma non impedisce di chiudere.
- Il timer non deve mai fermare la musica: sessione audio sempre `transient`, mai `playback`.
- Il report settimanale è dove il coach lavora davvero: deve sostituire Excel, Word e appunti.
- Il coach non vede il riscaldamento nelle statistiche.
- Stile: palette invariata, aspetto da app Apple, niente effetto «fatto con l'IA», testi che non vanno a capo a caso,
  pulsante principale fermo in basso, sezioni dei menu chiuse all'apertura.
- L'app di base si chiama **PhysioGraph** (Nave 26/12), «I dati al coach, la strada all'atleta.», logo «Due linee, un punto» nero e grigio
  con punto rosso: `docs/MARCHIO.md`. «Vis Æ Vis» è solo il marchio di uno studio: ogni studio tiene il proprio. Niente dominio dedicato
  finché non diventa un'app da store: resta un progetto sotto NaveLab. Accesso e Gestione usano gli stessi nero e grigio.
- Il colore di uno studio si sceglie fra dieci tinte provate (`src/config/studioColors.js`), non liberamente: la stessa lista
  è nel database (`studio_accent_ok`). Mancano rosso e arancio perché si confondono con errori e avvisi. Il verde di Vis Æ Vis non cambia.

- L'app di Vis Æ Vis è la base comune (`PRACTICE_BASE` in `src/lib/practice.js`); studio e coach salvano solo le differenze.
- Le quote degli atleti si segnano a mano, senza pagamenti nell'app; gli atleti non le vedono.
- Il master gestisce la piattaforma e non allena: ha un menu suo (`/gestione`) e apre le schermate altrui con «Vedi come».
- Un solo master per tutti gli studi (Nave 26/12), non uno per studio: `physiograph.navelab.it` è vetrina e centro di controllo, e dalla
  Panoramica si apre la console di ogni studio, cioè l'app del titolare, prima in sola lettura e poi con «Modifica».
  Dal 26/12 (Nave: «se qualcuno fa casino devo poter intervenire») può anche modificare al loro posto, con «Modifica»; tutto resta nel registro.
- **Campi del report (Nave 24/12)**: il coach crea e modifica i campi di ogni atleta e le risposte già date restano sempre
  leggibili, anche dei campi tolti («Non più chieste»). Il tipo di dato delle voci dell'app è fisso.
- Un frutto fuori dall'elenco del piano si stima (stessi carboidrati di una porzione dell'elenco), si dice che non è tra la frutta
  consigliata e l'atleta può chiedere l'ok al coach: per quell'atleta o per tutti (Nave 23/12). Ogni coach può scegliere «Solo l'elenco».
- La verdura di stagione aiuta a scegliere cosa comprare: i grammi restano quelli del piano, le porzioni standard si dichiarano tali.
- Il master corregge le anomalie ma non cancella lo storico: unire due account ne chiude uno, sospendere uno studio conserva i dati.

## Idee già valutate e scartate

Calcolatore dischi, modelli di scheda condivisi, segnalazione strutturata di dolore o ferie, prenotazione delle call, coach sostituto,
obiettivi settimanali, scarico automatico, cambio esercizio deciso dall'atleta, avviso «esercizio fermo», confronto tra due schede,
stampabili, spesa condivisa, scorte integratori, «Vedi come» per il coach. Non riproporle senza un motivo nuovo.

Servizi esclusi: Garmin diretto, Spotify, Apple Wallet, glucometri; FatSecret gratuito (solo USA, cache 24 ore);
Gemini gratuito (non ammesso per utenti europei, usa i dati); server o VPS nostri; React Native, Firebase, Neon (riscrittura senza vantaggi).

## Licenze dei contenuti

- **CREA**: riproducibile citando la fonte. **Ciqual**: Licence Ouverte. **Open Food Facts**: ODbL, attribuzione.
  `public/prodotti-it.json` è un estratto di Open Food Facts: resta un file separato con fonte e licenza dentro. Si rifà ogni qualche mese
  con `scripts/prodotti_it.py`.
- **BDA IEO**: niente importazione in blocco senza autorizzazione.
- Ricettari in PDF e opuscoli: protetti. Si prende lo spunto, testi e dosi si riscrivono.

## Trappole tecniche

**CSS**
- I fogli in `src/styles/` sono a strati e vince l'ultimo importato. Un CSS importato solo da una schermata caricata a richiesta
  finisce in un file che arriva dopo e cambia la cascata: controllare i `.css` separati nella build.
- Classi generiche (`.rest`, `.check`, `.trend`, `.done`, `.moment-card`) esistono già a livello globale: usare un prefisso.
- Prima di unire o togliere regole confrontare gli stili calcolati e gli screenshot prima e dopo, chiaro e scuro.
- Griglie: `minmax(0, 1fr)`, altrimenti un contenuto largo allarga tutta la pagina.

**iPhone**
- App installata su iOS 26: altezza `min(100lvh, …)` su `html`; non allungare oltre la struttura; non correggere la barra in basso
  con `visualViewport.offsetTop`. La striscia sotto la Dynamic Island è un elemento fisso (`statusTint.js`).
- A schermo bloccato la pagina si ferma: gli avvisi garantiti sono le push dal server.

**Database**
- `upsert` di PostgREST azzera le colonne non inviate e fallisce dove l'aggiornamento è permesso solo su alcune colonne: usare `saveRow.js`.
- Le nuove tabelle non sono visibili senza `grant` esplicito ad `authenticated`.
- I lavori pg_cron che chiamano le functions leggono l'indirizzo del progetto da `service_config` (dalla PR 250): vedi [MIGRAZIONE.md](MIGRAZIONE.md).
- Regole RLS veloci: `(select auth.uid())`, `my_athletes()` e `my_links()`, non una ricerca ripetuta per ogni riga.

**Notifiche web**
- Su iPhone esistono solo nell'app aggiunta alla schermata Home, che ha una memoria separata da Safari: lì si rifà l'accesso.
- Su iPhone il tocco sulla notifica può non portare alla pagina giusta: per questo `sw-notifiche.js` usa due strade (messaggio e `navigate`).
- `freshReload` toglie il service worker e con lui l'iscrizione alle push.
- I test della CSP e delle intestazioni si fanno sulla build (`npm run build`), non con `npm run dev`.

**Test**
- PGlite: `set session authorization` non si annulla; i test con tutte le migrazioni vogliono tempi lunghi.
- Nei finti server Playwright `athlete_id=eq.` contiene anche `id=eq.`; `.single()` vuole un oggetto, non una lista.
- Il seed è rieseguibile: ogni blocco deve poter girare due volte.
- **Orari storti su iPhone** (24/12): Safari centra il testo di `date` e `time` con `display: inline-flex`. Con `display: block` il testo
  resta in alto. Su Chrome non si vede: ogni regola su questi campi va provata su un iPhone vero.

## Chat, post e commenti (24/12/2026)

- Un messaggio si modifica entro 15 minuti (resta «modificato») e si elimina entro 24 ore (resta «Messaggio eliminato»). Limiti nel database
  (`edit_message`, `delete_message`), ripetuti in `src/lib/chatTools.js` solo per mostrare o no i comandi: si cambiano insieme.
- Una copia già arrivata nel gruppo Telegram non cambia: chi modifica o elimina nell'app viene avvisato. Le foto della chat non vanno su Telegram, solo il testo.
- Foto rimpicciolite sul telefono prima dell'invio, fino a 6 per messaggio o post. Il testo di un messaggio con foto comincia con 📷.
- Bacheca: sondaggi, messa in evidenza e gestione restano del coach; gli atleti pubblicano solo se abilitati. Nessuna chat privata tra atleti.
- Un post programmato lo vede solo chi l'ha scritto finché non esce; l'avviso parte a quell'ora.
- Chat del coach (Nave 24/12): sul telefono è sempre a tutto schermo, anche aprendola dalla scheda dell'atleta (`?sezione=chat` porta a
  `/messaggi/ID`, «Indietro» riporta da dove si è venuti). Il nome in alto apre dati e sezioni della scheda (`AthleteSheet.jsx`). Le note
  dell'atleta su pasti e sedute stanno nella linguetta «Da rispondere», accanto a Chat e Post.
- Altezza della chat sul telefono (Nave 24/12): riempie lo spazio libero con flex, senza sottrarre a mano la zona sicura di iPhone.
  Nel browser sotto la casella resta un filo (c'è già la barra dell'indirizzo), nell'app installata il posto della lineetta,
  con la tastiera niente. La tastiera si riconosce anche quando Safari accorcia insieme finestra e parte visibile (`src/lib/keyboard.js`).
- Foto di chat e bacheca possono essere dati personali: mai a servizi esterni né all'IA (regola 5 di CLAUDE.md).

## Riepilogo dell'anno e immagini per le storie (Nave 24/12)

- `/anno` (Dashboard › Il tuo anno), con invito in Oggi dal 26 dicembre al 15 gennaio. Conti in `src/lib/yearRecap.js`, disegno in `src/lib/storyCard.js`.
- Esce solo ciò che premia: una pagina senza dati, o con un dato che non va bene, non c'è. Il peso compare solo se va verso
  l'obiettivo dell'anamnesi e mai nell'immagine finale. Giorno «nel piano» = aderenza da 8 a 10.
- Le immagini si disegnano sul telefono, con nome e colore dello studio: nessun dato va a servizi esterni. Condividere è sempre una scelta dell'atleta.

## IA

Cloudflare Workers AI gratuito, 10.000 neuroni al giorno, un pasto ne usa circa 11-14. Il fornitore si cambia in
`supabase/functions/_shared/aiProviders.js`. Come cambiare fornitore: [ia-fornitori.md](ia-fornitori.md). Dal 22/12 l'IA è accesa per tutti in base al ruolo
(`ai_access`, una riga a persona), limiti in `ai_config`, consumi in `ai_usage`. Riassunto della settimana solo con il
consenso dell'atleta (`ai_consents`). «Chiedi ai dati» manda solo la domanda con sigle al posto dei nomi: i numeri li calcola l'app.
Due modelli gratuiti (Nave 25/12, niente IA a pagamento): leggero per tutto, avanzato per le foto dei pasti ([ia-fornitori.md](ia-fornitori.md)).
Stima del pasto (Nave 25/12): prima le domande, tutte insieme, poi i valori una volta sola. Al massimo due chiamate: la prima analisi e, solo se
l'atleta risponde, un ritocco degli alimenti interessati (`applyRefine` in `_shared/mealAi.js`), senza rimandare le foto.
Foto con più cose (Nave 25/12): l'IA separa il piatto davanti (`main`) da ciò che è vicino (`nearby`); l'atleta spunta cosa è suo e conferma
il peso prima dei valori. Ciò che è vicino parte non scelto: un bicchiere di vino in tavola può essere di altri.

Dal 22/12 anche l'atleta ha «Chiedi» (`/chiedi`): l'IA capisce la domanda (`_shared/askMe.js`), l'app risponde con piano, catalogo e
registro (`src/lib/askMe.js`); consigli e pareri vanno al coach. La trascrizione dei vocali è stata tolta (Nave: non serve in chat).
«Chiedi» usa la stessa cornice della chat (`conversazioni.css`), sia per l'atleta sia per il coach (Nave 24/12). «Giorni da» guarda tutto lo
storico: «Mai» vuol dire che non c'è nessun check-in. Scheda da foto: gli esercizi che mancano si aggiungono alla libreria di chi è
collegato solo se scelti, e con un nome simile già presente si chiede se è lo stesso (`src/lib/programImport.js`).
Cosa può uscire dall'app è scritto nella regola 5 di CLAUDE.md. Ragionamento del modello spento,
altrimenti consuma tutti i token della risposta. Prima di usarla con atleti veri: fornitore a pagamento e accordo sui dati.

**Dieta da qualsiasi file (25/12)**: `src/lib/diet/` legge sul dispositivo Excel, Word, CSV, PDF con testo e testo incollato; il PDF di
Fiber si riconosce da solo e passa dal suo lettore. Nulla si inventa: quantità mancanti, intervalli, numeri strani, righe senza
posto e giorni della settimana incerti restano segnati nel piano (`doubt`, `unplaced`, `weekDoubt`) e si confermano prima di attivarlo.
Foto, scritture a mano, scansioni e testi che le regole non capiscono li legge l'IA (`ai-read`, tipo `diet`), accesa per tutti dal
25/12 con l'ok del proprietario (`ai_access.diet`). Dal testo escono nome, contatti e righe sulla salute; anche qui i dubbi si confermano.
Gli originali non PDF non si conservano: l'archivio accetta solo PDF.

## Atleti autonomi, senza coach né studio (Nave 25/12)

- Allenamento e dieta da subito. L'autonomo usa le stesse schermate e gli stessi dati, ma scrive scheda, dieta e domande del report solo per sé
  (`/allenamento/scheda`, `/alimentazione/piano`, `/report/domande`). L'app non crea schede né diete.
- Entra solo con un invito del master (Gestione › Inviti › «Atleta autonomo»). Per entrare: almeno 18 anni e consenso separato sui dati della salute (vedi «Privacy e inviti»).
- «Autonomo» non è un collegamento con sé stessi: è una riga in `solo_athletes`. Le aree che gestisce sono le sue meno quelle seguite da un coach,
  calcolate ogni volta: quando un coach arriva o va via non c'è niente da spostare e lo storico resta dov'è.
- Il master non legge i dati di un autonomo se la persona non lo permette (al massimo 30 giorni, dall'app 7).
- La scheda di un coach che non segue più si usa ma non si modifica: se ne fa una copia.
- Gli atleti già seguiti non vedono niente di nuovo finché `solo_config.open` è spento (interruttore in Gestione › Inviti).
- L'IA parte spenta per ogni autonomo; se il master la accende valgono i limiti di `solo_config` (5 pasti, 10 domande, 3 schede al giorno, 100 in tutto).
- L'autonomo vede PhysioGraph (`NEUTRAL_BRAND`), da qualunque indirizzo entri.
- «Elimina il mio account» c'è solo per chi è senza coach: prima i file, poi account e dati, senza ritorno.

## Privacy e inviti (Nave 26/12)

- **Titolare dei dati** è lo studio; per gli atleti autonomi NaveLab, cioè Andrea Navetta come persona (progetto personale
  senza scopo di lucro, contatto info@navelab.it, nessun indirizzo di casa). Per gli studi si usa la ragione sociale. I dati del titolare stanno in `privacy_controllers`: lo studio li scrive in
  Studio › Il mio metodo › Privacy, il master in Gestione. Finché mancano, l'informativa mostra solo il nome e il titolare
  dello studio trova una finestra a ogni apertura, che si può rimandare (Nave 26/12).
- **Età minima**: 18 anni per gli autonomi, 16 con uno studio. Dei minorenni risponde lo studio, che si accorda con i genitori: glielo dicono l'invito
  e Il mio metodo › Privacy. Il parere di un consulente, anche su chi ha 16 o 17 anni, si riprende quando l'app diventa pubblica (Nave 26/12).
- L'informativa (`src/lib/privacyNotice.js`) è approvata da Nave (26/12): il testo generico basta finché l'app è solo su invito. Se cambia nella sostanza, cambia anche `NOTICE_VERSION`.
- Ogni consenso è una riga in `privacy_consents` con titolare, versione e data: non si riscrive. Chi usava già l'app conferma una volta sola,
  mai nel mezzo di un allenamento e non quando è senza rete. Il master non può dare il consenso al posto di un altro.
- **Solo su invito**, in due modi: con l'e-mail della persona, oppure con un link che vale 7 giorni e una persona sola, dove l'e-mail la scrive chi si registra.
  Il master invita verso uno studio o come autonomo; coach e titolari solo per il proprio studio. Gli inviti per **coach** restano solo con l'e-mail
  e solo dal master: un link aperto inoltrato per sbaglio darebbe a chiunque il ruolo di coach.
- **Cancellazione**: l'atleta la chiede dalla pagina Privacy e può ripensarci; la esegue solo il master scrivendo ELIMINA (`master_delete_account`).
  Toglie account, storico e file; dalle copie di sicurezza i dati escono entro 90 giorni.

## Dominio, accesso ed e-mail (Nave 23-25/12)

- **`physiograph.navelab.it`** (Nave 26/12) prende il posto di `coaching.`: vetrina del progetto e porta d'ingresso del master, che da Gestione segue tutti
  gli studi. Per ora entrano da lì anche gli atleti autonomi, che al 26/12 sono zero. Chi ha installato l'app da quell'indirizzo salta la vetrina;
  dopo l'accesso si riguarda da `#/vetrina`. La vetrina non mostra clienti, prezzi o numeri inventati, e non fa promesse sulla salute.
- Una sola app e un solo database per tutti gli studi; l'indirizzo cambia solo il marchio mostrato, mai i permessi: chi vede cosa lo decide la RLS.
- L'indirizzo dello studio lo sceglie solo il master, perché va acceso anche su Cloudflare e cambiarlo obbliga a reinstallare l'app.
- Gli account di prova usati davvero **non si rifanno**: cambia solo l'e-mail, l'id resta e con lui tutto lo storico.
- Nelle e-mail c'è un codice (`token_hash`) e una pagina con un pulsante, non il link pronto di Supabase: quello funziona solo nel browser
  che l'ha chiesto, e su iPhone l'app installata e Safari sono separati; inoltre gli antivirus della posta lo aprono e lo consumano.
- Le e-mail di accesso arrivano **a nome dello studio** della persona, con il suo logo e colore; PhysioGraph per chi non ha uno studio e per chi
  apre uno studio nuovo (Nave 26/12). L'indirizzo resta `noreply@navelab.it`.
- Niente password in chiaro per e-mail: si manda un link per sceglierla. La password provvisoria resta solo nella Gestione, da dare a voce.

## Traguardo e cosa manca

Obiettivo approvato il 21/12/2026: App Store e Play Store a metà gennaio 2027 con circa 20 atleti veri.

**Per gli store**: Capacitor; notifiche native (APNs e Firebase) come nuovo canale di `avvisi`; «Elimina account» dentro l'app;
pagina privacy; link di invito e recupero password che aprono l'app; account di prova per i revisori; build iPhone su runner macOS.
Google, account personale nuovo: test chiuso con 12 persone per 14 giorni. Apple: distribuzione «non in elenco».

**Prima degli atleti veri**: Supabase Pro (niente pausa, backup giornalieri), SMTP vero (Brevo) con dominio verificato,
informativa e consenso esplicito per i dati di salute, accordi con i fornitori, accessi rafforzati (dettagli nel pacchetto riservato),
avviso degli errori, copia dei file dello storage, repository privata (leggere prima MIGRAZIONE.md, sezione B).

**Più avanti**: foto (ed eventualmente video degli esercizi) su Cloudflare R2, Apple Watch, Apple Salute e Health Connect.

**Uniti il 22/12/2026**: schermate atleta, console del coach per computer, gestionale del master, database più veloce,
regole e colori per ogni coach, IA estesa. Le prove ancora da fare a mano sono nel to-do del proprietario.
