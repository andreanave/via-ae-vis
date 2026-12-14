// Fornitori di IA dietro un'unica interfaccia (Nave 13/12): oggi Cloudflare Workers AI e le risposte simulate.
// Per cambiare fornitore basta aggiungerne uno qui con la stessa forma:
//   complete({ messages, maxTokens }) -> { text, tokensIn, tokensOut }
// Nessun fornitore registra il contenuto: nei log vanno solo stato HTTP e codici.

export function cloudflareProvider({ accountId, token, model, fetchImpl = fetch, timeoutMs = 45000 }) {
  return {
    name: "cloudflare",
    model,
    async complete({ messages, maxTokens = 1500 }) {
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        // Gemma 4 su Workers AI ragiona prima di rispondere e il ragionamento consuma i token della risposta
        // (collaudo 13/12: 900 token finiti prima del JSON). Lo spegniamo: qui serve solo il JSON.
        body: JSON.stringify({ messages, max_tokens: maxTokens, max_completion_tokens: maxTokens, temperature: 0.2, chat_template_kwargs: { enable_thinking: false } }),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!res.ok) {
        await res.body?.cancel();
        // 429 o 4006 = quota gratuita del giorno finita: l'app lo dice e propone la ricerca o i valori a mano.
        const err = new Error(`provider_${res.status}`);
        err.status = res.status;
        throw err;
      }
      const body = await res.json();
      const r = body?.result || {};
      const choice = r.choices?.[0] || {};
      const text = choice.message?.content ?? r.response ?? "";
      const usage = r.usage || {};
      return { text: typeof text === "string" ? stripThinking(text) : JSON.stringify(text), tokensIn: usage.prompt_tokens ?? null, tokensOut: usage.completion_tokens ?? null,
        finish: choice.finish_reason || null };
    },
  };
}

// Toglie l'eventuale ragionamento rimasto nel testo (<|channel>thought ... <channel|>, <think> ... </think>).
export function stripThinking(text) {
  return String(text ?? "")
    .replace(/<\|channel\|?>\s*thought[\s\S]*?<\|?channel\|>/gi, "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\|?turn\|?>/gi, "")
    .trim();
}

export function mockProvider(estimate) {
  return {
    name: "mock",
    model: "simulato",
    async complete({ request }) {
      return { text: JSON.stringify(estimate(request)), tokensIn: 0, tokensOut: 0 };
    },
  };
}
