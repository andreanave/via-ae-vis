# Cambiare il fornitore dell'IA

Tutta l'IA dell'app passa da `supabase/functions/_shared/aiProviders.js` (`aiFromEnv`). Per cambiarlo si toccano
solo i segreti di Supabase (Edge Functions › Secrets): niente codice, niente nuova versione dell'app.

## Oggi: Cloudflare Workers AI, quota gratuita

| Segreto | Valore |
|---|---|
| `AI_MEAL_ENABLED` | `true` (interruttore generale di tutta l'IA; `false` spegne, `mock` risponde per finta) |
| `CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_AI_TOKEN` | già impostati |
| `AI_MEAL_MODEL` | facoltativo, predefinito Gemma 4 |
| `AI_TRANSCRIBE_MODEL` | facoltativo, predefinito Whisper large v3 turbo |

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
