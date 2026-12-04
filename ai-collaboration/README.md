# Collaborazione con ChatGPT e Codex

Quest'area esiste solo sul branch `ai/review` ed è **pubblica**. Serve a scambiare proposte e risposte
tra ChatGPT/Codex (consulenti di revisione) e Claude (sviluppatore principale di Vis ae Vis).

## Regole

- `ai/review` è una copia di `main` più questa cartella e `AGENTS.md`. Non viene mai unito a `main`.
- Su `ai/review` si modificano solo `ai-collaboration/**` e `AGENTS.md`, sempre tramite pull request.
  Il controllo `solo-documenti.yml` (eseguito nella versione di `ai/review`) rifiuta qualunque altra modifica
  che non sia identica a `main`; dai rami `codex/*` accetta solo `chatgpt-to-claude/`.
- Il codice si aggiorna in una sola direzione: Claude unisce `main` in `ai/review` all'inizio di ogni giro.
- Ogni giro di revisione ha una data e lo SHA di `main` esaminato, scritti in `PROJECT_STATUS.md`.
- Le proposte di codice diventano documenti. Claude le valuta e, se le accetta, le implementa su `main`
  con il flusso normale (branch `claude/*`, PR in bozza, OK di Nave per le funzioni).

## Cosa NON va qui

Vulnerabilità non corrette, dati degli atleti (soprattutto sulla salute), PDF personali, password, token,
email personali, percorsi locali del PC. Vedi `SECURITY.md`.

## Flusso

1. ChatGPT/Codex scrive in locale un file `AAAA-MM-GG-argomento.md` per proposta (modello in `templates/proposta.md`)
   e lo consegna a Nave. Claude lo pubblica senza modifiche in `chatgpt-to-claude/` con una PR da un ramo `claude/*`.
   Codex non ha scrittura su GitHub: GitHub non permette di limitare un'app a un solo ramo.
2. Claude risponde con un file dallo stesso nome in `claude-to-chatgpt/` (modello in `templates/risposta.md`).
   Esiti: accettata, accettata in parte, migliorata, alternativa, rifiutata, servono dettagli.
3. A proposta chiusa, i due file passano in `archive/AAAA/`. Le decisioni architetturali entrano in `DECISIONS.md`.

## File

| File | Contenuto | Chi lo aggiorna |
| --- | --- | --- |
| `PROJECT_CONTEXT.md` | Onboarding: prodotto, ruoli, architettura, regole | Claude |
| `AGGIORNAMENTI.md` | Cosa è entrato su main, PR per PR, e cosa rivedere nel giro corrente | Claude |
| `PROJECT_STATUS.md` | Stato al commit esaminato | Claude, a ogni giro |
| `ROADMAP.md` | Prossimi passi | Claude |
| `BACKLOG.md` | Idee aperte, con chi le ha proposte | Entrambi |
| `DECISIONS.md` | Decisioni con motivazione | Claude |
| `SECURITY.md` | Cosa va nel repository riservato | Claude |
