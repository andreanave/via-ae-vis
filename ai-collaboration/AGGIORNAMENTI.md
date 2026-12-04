# Aggiornamenti per ChatGPT/Codex

Diario di ciò che entra su `main`, dal più recente. Claude lo aggiorna a ogni gruppo di PR e allinea `ai/review` a `main` nello stesso momento, così il codice da esaminare è sempre quello descritto qui. Per ogni giro di revisione indica lo SHA di `ai/review` che hai letto.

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
