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


// ---------------------------------------------------------------- Foto, modifica ed elimina (Nave 23/12)
// Il testo di un messaggio con foto comincia sempre con 📷: lo leggono notifiche, citazioni e gruppo Telegram.
export const PHOTO_MARK = "📷 ";
export const MAX_PHOTOS = 6;
export const photoBody = (count, caption = "") => PHOTO_MARK + (String(caption).trim() || (count > 1 ? `${count} foto` : "Foto"));
// La didascalia scritta dalla persona, senza il segno e senza il testo automatico «Foto» / «3 foto».
export const captionOf = m => {
  const body = String(m?.body || "");
  if (!m?.photo_paths?.length && !m?.localPhotos?.length) return body;
  const text = body.startsWith(PHOTO_MARK) ? body.slice(PHOTO_MARK.length) : body;
  return /^(\d+ foto|Foto)$/.test(text) ? "" : text;
};

const MINUTE = 60_000;
// Gli stessi limiti di edit_message e delete_message nel database.
const own = (m, me) => Boolean(m) && m.sender_id === me && !m.deleted_at && !m.pending && !m.checkin_comment_id && (m.kind === "chat" || m.kind === "post" || !m.kind);
export const canEditMessage = (m, me, now = Date.now()) => own(m, me) && !m.audio_path && now - new Date(m.created_at).getTime() < 15 * MINUTE;
export const canDeleteMessage = (m, me, now = Date.now()) => own(m, me) && now - new Date(m.created_at).getTime() < 24 * 60 * MINUTE;

// Un messaggio di sole emoji (da una a tre) si vede grande e senza bolla, come nelle app di messaggi.
export const onlyEmoji = text => {
  const t = String(text || "").trim();
  if (!t || /[\p{L}\p{N}#*]/u.test(t)) return false;
  const parts = [...new Intl.Segmenter("it", { granularity: "grapheme" }).segment(t)].map(s => s.segment).filter(s => s.trim());
  return parts.length > 0 && parts.length <= 3 && parts.every(p => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(p));
};

// Testo diviso in pezzi: [{ text }, { url, text }]. Si toccano solo indirizzi http(s), mai altri schemi.
const LINK_RE = /https?:\/\/[^\s<>"']+[^\s<>"'.,;:!?)\]}]/gi;
export const linkParts = text => {
  const out = [];
  let at = 0;
  const s = String(text || "");
  for (const m of s.matchAll(LINK_RE)) {
    if (m.index > at) out.push({ text: s.slice(at, m.index) });
    out.push({ url: m[0], text: m[0].replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "") });
    at = m.index + m[0].length;
  }
  if (at < s.length) out.push({ text: s.slice(at) });
  return out;
};

// Collegamento al messaggio o al video nel gruppo Telegram: solo indirizzi t.me, il resto si ignora.
export const telegramLink = context => (typeof context?.telegram === "string" && context.telegram.startsWith("https://t.me/") ? context.telegram : null);

// Commenti in fili a un livello: una risposta a una risposta sta sotto il commento di partenza.
export const commentThreads = comments => {
  const byId = new Map((comments || []).map(c => [c.id, c]));
  const rootOf = c => {
    let x = c;
    for (let i = 0; i < 50 && x.reply_to && byId.has(x.reply_to); i++) x = byId.get(x.reply_to);
    return x;
  };
  const roots = [];
  const replies = new Map();
  for (const c of byId.values()) {
    const r = rootOf(c);
    if (r === c) roots.push(c);
    else replies.set(r.id, [...(replies.get(r.id) || []), c]);
  }
  return roots.map(c => ({ comment: c, replies: replies.get(c.id) || [] }));
};
