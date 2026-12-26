# Ripartire con Claude da zero

## 1. Cosa collegare

1. **Repository**: accesso in scrittura a `via-ae-vis` (app GitHub di Claude installata sulla repository).
   La vecchia `RF_Coaching` è il progetto precedente (MacroMeal): solo consultazione, non si sviluppa più lì.
2. **Supabase**: connettore collegato all'account che possiede il progetto. Si usa per leggere (regola 2 di CLAUDE.md).
3. **File riservati**: caricare il pacchetto `guida-migrazione` nei file del progetto Claude.
4. **Facoltativi**: Context7 (documentazione), Figma, Mobbin (le ricerche chiedono un piano a pagamento).
   Playwright e Chromium sono già nell'ambiente cloud di Claude Code.
5. **Skill usate**: `frontend-design`, `design:*`, `/code-review`, `/security-review`, `pdf`.

L'ambiente cloud usato finora è quello predefinito, rete aperta, senza script di avvio e senza variabili necessarie:
basta `npm install`. I segreti di produzione non servono a Claude e non vanno messi lì.

## 2. Istruzioni del progetto (da incollare nelle impostazioni del progetto Claude)

```text
Progetto PhysioGraph (repository via-ae-vis): app italiana (PWA) con cui un coach segue i propri atleti.
Rispondi sempre in italiano, con frasi semplici. Il codice sta nella repository via-ae-vis.
Prima di lavorare leggi CLAUDE.md e docs/README.md. CLAUDE.md vince su tutto il resto della repository.
Il proprietario prova e decide; Claude scrive codice, dati di prova, migrazioni e test, e verifica da sé il risultato.
Non chiedere al proprietario di eseguire SQL a mano. Se una richiesta è dubbia, chiedi; se vedi un modo migliore, proponilo.
Ogni modifica: branch, test, build, screenshot da telefono (e da PC per il coach), pull request in bozza.
L'unione su main pubblica subito l'app: serve l'OK del proprietario, salvo autorizzazione esplicita per quel lavoro.
Mai password, chiavi, dati di salute o PDF personali nella repository (anche se privata), nei log o in servizi esterni.
Non cancellare mai dati storici degli atleti.
```

## 3. Primo messaggio per una sessione nuova

```text
Riprendi lo sviluppo di PhysioGraph. Non hai la memoria delle sessioni precedenti.
1. Leggi CLAUDE.md, poi docs/README.md e tutti i documenti che elenca.
2. Leggi il pacchetto riservato guida-migrazione nei file del progetto, partendo da LEGGIMI.md.
3. Guarda le ultime 20 pull request unite e quelle aperte: le descrizioni spiegano cosa è cambiato e perché.
4. Lancia npm ci, npm test e npm run build e dimmi l'esito.
5. Con Supabase, in sola lettura, confronta l'ultima migrazione applicata con l'ultima in supabase/migrations.
6. Riassumi in dieci righe: cosa fa l'app, cosa è online, cosa è in sospeso, cosa non riesci a raggiungere.
Non modificare e non pubblicare niente finché non ti do il prossimo compito.
```

## 4. Prompt per i lavori ricorrenti

**Correzione o funzione nuova**

```text
[Descrizione, meglio con uno screenshot e il profilo: atleta, coach o amministratore.]
Trova la causa nel codice prima di correggere. Aggiungi un test. Controlla telefono 390 px e, per il coach, 1366 px,
tema chiaro e scuro. Se servono dati, usa quelli finti. Apri una PR in bozza che dica cosa cambia,
se ci sono migrazioni e cosa devo provare io. Non unire senza il mio OK.
```

**Modifica al database**

```text
Scrivi la migrazione in supabase/migrations con un numero più alto dell'ultima su main e di quelle nelle PR aperte.
RLS attiva, permessi espliciti, test in tests/ per atleta, coach, coach di un altro studio e master.
Nessuna perdita di dati. Non scrivere direttamente sul database: la applica la GitHub Action dopo l'unione.
```

**Controllo prima di pubblicare**

```text
Metti insieme le PR pronte in un ramo di prova. Controlla numeri di migrazione doppi, conflitti nei CSS e nelle
schermate condivise. Test e build completi, poi giro nel browser come atleta (390 px) e come coach (1366 px).
Dimmi cosa pubblichi, in che ordine e cosa resta da decidere. Dopo l'unione controlla che pubblicazione, database,
seed e functions siano verdi e che l'app online mostri la versione nuova.
```

**Migrazione**

```text
Devo spostare [Claude | GitHub | indirizzo dell'app | database]. Segui docs/MIGRAZIONE.md, sezione [A | B | C | D].
Prima verifica che comandi, piani e limiti dei servizi siano ancora quelli e fammi vedere il piano con il ritorno indietro.
Fai una prova su un ambiente vuoto. Fermati e chiedi l'OK prima di ogni passo che non si può annullare.
```

**Revisione esterna (ChatGPT o Codex)**

```text
Sei consulente indipendente su PhysioGraph: lettura e proposte, nessuna modifica al codice.
Leggi sul ramo ai/review AGENTS.md e ai-collaboration/ (README, AGGIORNAMENTI, SECURITY, PROJECT_STATUS).
Controlla sicurezza, coerenza, usabilità e accessibilità di quanto cambiato dall'ultimo aggiornamento.
Per ogni proposta: problema, prova (file e riga o passaggi), effetto per atleta o coach, soluzione, come verificarla.
Un file Markdown per proposta. Le vulnerabilità non corrette vanno in un file separato marcato SOLO CANALE PRIVATO:
non devono mai finire su GitHub.
```

I file ricevuti li pubblica Claude, alla lettera, in `ai-collaboration/chatgpt-to-claude/` con una PR verso `ai/review`,
e risponde in `claude-to-chatgpt/`. Le PR che allineano `main` dentro `ai/review` si uniscono con **merge commit**, mai squash.

## 5. Come si lavora

- Un filo di lavoro per argomento, un branch per filo. Più fili insieme vanno bene se toccano parti diverse.
- Se due fili toccano lo stesso file o scrivono migrazioni, si accordano prima su file e numeri.
- `main` e `ai/review` sono protetti: niente push diretti, niente force push, niente cancellazioni.
- Dopo uno squash il vecchio branch conserva la storia vecchia: ripartire da `main` con un branch nuovo.
- Claude non può leggere o scrivere i segreti GitHub, né cancellare branch remoti: lo fa il proprietario.
- Prova finale su iPhone vero: la fa sempre il proprietario.
- Il proprietario segue una lista unica di prove (`TODO-Nave.md`, nel pacchetto riservato): va aggiornata a ogni pubblicazione.
