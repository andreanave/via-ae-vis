// «Novità dal coach» (Nave 11/12): finestra all'apertura dell'app con i cambi fatti dal coach.
// Compare solo se c'è qualcosa che l'atleta non ha ancora visto: un cambio nuovo o una nota nuova su un cambio.
import { fromDay } from "./datedNotes.js";

export const isNews = c => !c.athlete_seen_at || (Boolean(c.note) && !c.note_seen_at);

// Cambi da mostrare, dal più recente. Il cambio più vecchio di 60 giorni non è più una novità.
export function pendingNews(changes, today) {
  const limit = new Date(`${today}T12:00:00`);
  limit.setDate(limit.getDate() - 60);
  const from = limit.toISOString().slice(0, 10);
  return (changes || []).filter(c => isNews(c) && c.changed_on >= from)
    .sort((a, b) => b.changed_on.localeCompare(a.changed_on) || String(b.created_at || "").localeCompare(String(a.created_at || "")));
}

const clean = s => String(s || "").trim();
const key = s => clean(s).toLowerCase();

// Esercizi entrati e usciti tra la scheda precedente e quella nuova (per nome, senza doppioni).
export function programDiff(before, after) {
  const was = new Set((before || []).map(key));
  const now = new Set((after || []).map(key));
  const uniq = list => [...new Map((list || []).filter(n => clean(n)).map(n => [key(n), clean(n)])).values()];
  return {
    added: uniq(after).filter(n => !was.has(key(n))),
    removed: uniq(before).filter(n => !now.has(key(n))),
  };
}

// Titolo, data e collegamento di una novità.
export function newsItem(c, today) {
  const future = c.changed_on > today;
  const day = new Date(`${c.changed_on}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "long" });
  const when = future ? `Vale ${fromDay(c.changed_on)}` : c.changed_on === today ? "Oggi" : day;
  if (c.area === "nutrition") {
    return { title: "Dieta nuova", sub: clean(c.title), when, to: "/alimentazione", cta: "Apri la dieta" };
  }
  return {
    title: c.kind === "exercises" ? "Esercizi cambiati nella scheda" : "Scheda nuova",
    sub: clean(c.title), when, to: "/allenamento", cta: "Apri la scheda",
  };
}
