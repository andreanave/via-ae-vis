# Cambiare il fornitore dell'IA

Tutta l'IA dell'app passa da `supabase/functions/_shared/aiProviders.js` (`aiFromEnv`). Per cambiarlo si toccano
solo i segreti di Supabase (Edge Functions › Secrets): niente codice, niente nuova versione dell'app.

## Oggi: Cloudflare Workers AI, quota gratuita

| Segreto | Valore |
|---|---|
| `AI_MEAL_ENABLED` | `true` (interruttore generale di tutta l'IA; `false` spegne, `mock` risponde per finta) |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | già impostati |
| `AI_MEAL_MODEL` | facoltativo, modello leggero, predefinito Gemma 4 |
| `AI_ADVANCED_MODEL` | facoltativo, modello avanzato per le foto dei pasti, predefinito Qwen 3.8 27B; `off` per usare solo il leggero |
| `AI_TRANSCRIBE_MODEL` | facoltativo, predefinito Whisper large v3 turbo |

### Due modelli, una quota (Nave 25/12)

- **Leggero** (Gemma 4, circa 15-30 neuroni a lettura): tutto il resto dell'IA, i pasti a parole e il ritocco dopo le risposte.
- **Avanzato** (Qwen 3.8): foto dei pasti. Sul pandoro da 135 g e 535 kcal i due sono alla pari (381 e 385 kcal): conta il peso, che l'atleta conferma. A parole consumava 275-350 neuroni a pasto.
- Confronto con l'IA vera del 25/12 (pranzo di Natale, il coach ne aveva registrate 2.425): leggero 2.515 e 2.524 kcal, avanzato 2.097 e 2.037.
  Un pranzo al ristorante: 1.456 kcal entrambi. Per questo i pasti a parole restano al leggero.
- Decide l'app (`_shared/aiQuota.js`), non il modello leggero. Sopra i 6.000 neuroni usati nel giorno l'avanzato si ferma.
- Errore, attesa o risposta non valida dell'avanzato: risponde il leggero, nella stessa analisi (`_shared/mealRun.js`).
- Scartati: Gemini gratuito (vietato dai termini per app con utenti nello SEE), abbonamento ChatGPT personale (i termini di «Accedi con ChatGPT»
  vietano di usarlo per le richieste di altri), servizi a pagamento (Nave non li vuole).
- Cloudflare ritira i modelli con poco preavviso: controllare il suo changelog se l'avanzato smette di rispondere.

## Domani: un servizio a pagamento

Va bene qualunque servizio con le API in formato OpenAI (OpenAI, Gemini a pagamento, Mistral e altri) e un modello che legga le immagini.

| Segreto | Valore |
|---|---|
| `AI_PROVIDER` | `openai` |
| `AI_API_URL` | indirizzo di base del servizio, `https://…`, senza `/chat/completions` |
| `AI_API_KEY` | la chiave |
| `AI_MODEL` | il nome del modello |
| `AI_TRANSCRIBE_MODEL` | facoltativo. Se manca, l'audio resta a Cloudflare |

Se un segreto manca o è sbagliato l'IA risulta spenta: non torna da sola al fornitore di prima. Per tornare indietro basta
togliere `AI_PROVIDER`. Un servizio con un formato diverso richiede un nuovo adattatore in `aiProviders.js` con `complete` e `transcribe`.

## Prima di cambiare

1. Condizioni del servizio: niente addestramento sui dati, accordo sul trattamento (DPA), server o garanzie per l'UE.
   I riassunti contengono dati di salute.
2. Il testo del consenso (`src/features/athlete/AiConsent.jsx`) dice che i dati non vengono conservati né usati per
   l'addestramento: se col nuovo fornitore non è vero, va cambiato e il consenso richiesto di nuovo.
3. Limiti in Gestione › Piattaforma › IA: con un servizio a pagamento sono il tetto di spesa.
