// Testo delle notifiche push. Titolo dell'avviso e una riga neutra: il contenuto (messaggi, note, valori) resta nell'app.
// Più avvisi della stessa chat, o della stessa bacheca, diventano una notifica sola con il conto.

const LINES = {
  message: n => (n > 1 ? `${n} messaggi da leggere` : "Nuovo messaggio"),
  community: n => (n > 1 ? `${n} novità in bacheca` : "Apri la bacheca"),
  checkin_comment: () => "Tocca per leggere",
  weekly_confirmed: () => "Tocca per rivederlo",
  meal_note: () => "Tocca per vedere la giornata",
  program_active: () => "Apri la scheda",
  appointment: () => "Tocca per i dettagli",
  reminder: () => "Tocca per aprire",
  digest: () => "Tocca per vedere chi",
  notice: () => "Tocca per leggere",
};
const GROUPED = new Set(["message", "community"]);
const page = link => String(link || "/").split("?")[0];

export const hashLink = link => `#${String(link || "/").startsWith("/") ? link || "/" : `/${link}`}`;
export const pushTag = n => (GROUPED.has(n.kind) ? `${n.kind}:${page(n.link)}` : n.id);

export function pushMessage(n) {
  const line = LINES[n.kind];
  return {
    title: n.title,
    body: line ? line(n.unread || 1) : "",
    url: hashLink(n.link),
    tag: pushTag(n),
    // Numero sull'icona: quanti avvisi restano da leggere in tutto (true = solo il pallino).
    badge: n.badge || true,
  };
}

// Della stessa conversazione parte solo l'avviso più recente (l'elenco arriva dal più vecchio al più nuovo).
export function latestPushes(due) {
  const last = new Map();
  for (const n of due || []) {
    const key = `${n.recipient}|${pushTag(n)}`;
    last.delete(key);
    last.set(key, n);
  }
  return [...last.values()];
}
