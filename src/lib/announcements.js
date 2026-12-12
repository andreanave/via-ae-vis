// Comunicati del coach (Nave 11/12): chi l'ha letto, a chi mandarlo.

// Ogni comunicato con i percorsi che l'hanno ricevuto, letto e non letto.
export const readCounts = (announcements, messages) => announcements.map(a => {
  const own = messages.filter(m => m.announcement_id === a.id);
  const read = own.filter(m => m.read_at).map(m => ({ linkId: m.care_link_id, at: m.read_at }));
  const unread = own.filter(m => !m.read_at).map(m => ({ linkId: m.care_link_id }));
  return { ...a, total: own.length, read, unread };
});

// «Letto da 3 su 5», «Letto da tutti», «Non ancora letto».
export function readLabel({ total, read }) {
  if (!total) return "Nessun destinatario";
  if (read.length === total) return total === 1 ? "Letto" : `Letto da tutti e ${total}`;
  if (!read.length) return "Non ancora letto";
  return `Letto da ${read.length} su ${total}`;
}

// A chi va: tutti, un gruppo o gli atleti scelti a mano. null = tutti (lo decide il database).
export function recipients(target, links, groups) {
  if (target.kind === "all") return null;
  const active = new Set(links.map(l => l.linkId));
  const ids = target.kind === "group"
    ? groups.find(g => g.id === target.id)?.links || []
    : target.ids || [];
  return [...new Set(ids)].filter(id => active.has(id));
}

// Messaggi fissati dal coach di quel percorso (non quelli che l'atleta ha fissato per sé), dal più recente.
export const pinnedByCoach = (messages, links) => {
  const coachOf = Object.fromEntries(links.map(l => [l.id, l.professional_id]));
  return messages
    .filter(m => m.pinned_at && coachOf[m.care_link_id] && m.pinned_by === coachOf[m.care_link_id])
    .sort((a, b) => b.pinned_at.localeCompare(a.pinned_at));
};

// Citazione di un dato (report o seduta) dentro un messaggio della chat: va in messages.context.
export const dataQuote = ({ label, value, source, day }) => ({
  type: "data", source: source || "report", label: String(label || "").slice(0, 200), value: String(value ?? "").slice(0, 400),
  ...(day ? { day } : {}),
});

// Peso per il riquadro accanto alla chat: ultima pesata, media degli ultimi 7 giorni e differenza con i 7 prima.
export function asideWeight(entries, today) {
  const pts = entries
    .map(e => ({ day: e.day, value: Number(e.values?.weight?.v) }))
    .filter(p => Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => a.day.localeCompare(b.day));
  const avg = list => (list.length ? Math.round((list.reduce((s, p) => s + p.value, 0) / list.length) * 10) / 10 : null);
  const cut = d => { const x = new Date(`${today}T12:00:00`); x.setDate(x.getDate() - d); return x.toISOString().slice(0, 10); };
  const last7 = pts.filter(p => p.day > cut(7)), prev7 = pts.filter(p => p.day <= cut(7) && p.day > cut(14));
  const a = avg(last7), b = avg(prev7);
  return { last: pts.at(-1) || null, avg7: a, delta: a != null && b != null ? Math.round((a - b) * 10) / 10 : null };
}
