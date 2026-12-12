// Reazioni rapide e ricerca nella chat (Nave 11/12).

// Le stesse del vincolo nel database (message_reactions.emoji).
export const REACTIONS = [
  { emoji: "👍", label: "Mi piace" },
  { emoji: "❤️", label: "Cuore" },
  { emoji: "💪", label: "Forza" },
  { emoji: "🔥", label: "Fuoco" },
  { emoji: "😂", label: "Risata" },
  { emoji: "🙏", label: "Grazie" },
];

// Reazioni di un messaggio raggruppate, nell'ordine dell'elenco: [{ emoji, count, mine }].
export const reactionSummary = (reactions, messageId, me) => REACTIONS
  .map(({ emoji }) => {
    const on = (reactions || []).filter(r => r.message_id === messageId && r.emoji === emoji);
    return { emoji, count: on.length, mine: on.some(r => r.profile_id === me) };
  })
  .filter(x => x.count > 0);

// Lettere accentate e maiuscole non contano: "perche" trova "perché".
const fold = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// Messaggi che contengono il testo cercato, dal più recente, con il pezzo trovato e un po' di contesto intorno.
export const searchMessages = (messages, query, around = 40) => {
  const q = fold(query).trim();
  if (q.length < 2) return [];
  return (messages || [])
    .filter(m => !m.audio_path)
    .map(m => {
      const body = String(m.body || "");
      const at = fold(body).indexOf(q);
      if (at === -1) return null;
      const start = Math.max(0, at - around);
      const end = Math.min(body.length, at + q.length + around);
      return {
        m,
        before: `${start > 0 ? "…" : ""}${body.slice(start, at)}`,
        match: body.slice(at, at + q.length),
        after: `${body.slice(at + q.length, end)}${end < body.length ? "…" : ""}`,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.m.created_at.localeCompare(a.m.created_at));
};

// Risposte salvate del coach: {nome} diventa il nome (o il soprannome) dell'atleta.
export const NAME_TAG = "{nome}";
export const fillReply = (body, name) => String(body || "").replaceAll(NAME_TAG, (name || "").trim()).replace(/ {2,}/g, " ").replace(/ ([,.!?])/g, "$1");
// Testo da mettere nel campo: se c'è già qualcosa, la risposta va in coda.
export const mergeReply = (current, text) => (String(current || "").trim() ? `${String(current).replace(/\s+$/, "")}\n${text}` : text);
// Titolo mostrato: quello scelto, altrimenti le prime parole.
export const replyTitle = r => (r.title || "").trim() || String(r.body || "").split(/\s+/).slice(0, 6).join(" ");

