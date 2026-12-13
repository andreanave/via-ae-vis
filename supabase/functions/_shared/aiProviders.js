// Fornitori di IA dietro un'unica interfaccia (Nave 13/12): oggi Cloudflare Workers AI e le risposte simulate.
// Per cambiare fornitore basta aggiungerne uno qui con la stessa forma:
//   complete({ messages, maxTokens }) -> { text, tokensIn, tokensOut }
// Nessun fornitore registra il contenuto: nei log vanno solo stato HTTP e codici.

export function cloudflareProvider({ accountId, token, model, fetchImpl = fetch, timeoutMs = 25000 }) {
  return {
    name: "cloudflare",
    model,
    async complete({ messages, maxTokens = 900 }) {
      const url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/${model}`;
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ messages, max_tokens: maxTokens, temperature: 0.2 }),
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
      const text = r.choices?.[0]?.message?.content ?? r.response ?? "";
      const usage = r.usage || {};
      return { text: typeof text === "string" ? text : JSON.stringify(text), tokensIn: usage.prompt_tokens ?? null, tokensOut: usage.completion_tokens ?? null };
    },
  };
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
