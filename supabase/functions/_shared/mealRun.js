// Una stima con il modello avanzato (se c'è) e il leggero di riserva: errore, attesa troppo lunga o risposta non valida
// dell'avanzato non arrivano a chi scrive il pasto. Conta come una sola analisi. I due tempi insieme restano sotto i 150 s di Supabase.
export async function estimateWith({ light, advanced = null, messages, read, request = {} }) {
  let spent = null, fallback = "";
  if (advanced) {
    try {
      const out = await advanced.complete({ messages, maxTokens: 3000, timeoutMs: 60000, request });
      const estimate = read(out.text);
      spent = { model: advanced.model, tokensIn: out.tokensIn ?? 0, tokensOut: out.tokensOut ?? 0 };
      if (!estimate.error) return { out, estimate, ...spent, fallback };
      fallback = `${estimate.error} ${out.finish ?? "-"}`;
    } catch (e) { fallback = String(e.status ?? e.name); }
  }
  const out = await light.complete({ messages, maxTokens: 2200, timeoutMs: 70000, request });
  // Se l'avanzato ha consumato, i token si segnano ai suoi prezzi: meglio contare un po' di più che finire la quota.
  return { out, estimate: read(out.text), model: spent?.model || light.model,
    tokensIn: (spent?.tokensIn || 0) + (out.tokensIn ?? 0), tokensOut: (spent?.tokensOut || 0) + (out.tokensOut ?? 0), fallback };
}
