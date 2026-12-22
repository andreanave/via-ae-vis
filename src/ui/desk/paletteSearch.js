// Ricerca rapida (Ctrl+K): senza accenti né maiuscole, ogni parola scritta deve comparire da qualche parte.
// Con un atleta si può aggiungere la sezione: «giulia chat», «rossi dieta».
export const norm = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export const ATHLETE_PARTS = [
  { key: "", label: "Panoramica", words: "panoramica dashboard" },
  { key: "report", label: "Report", words: "report checkin check-in grafici peso" },
  { key: "allenamento", label: "Allenamento", words: "allenamento scheda esercizi volume", module: "training" },
  { key: "nutrizione", label: "Nutrizione", words: "nutrizione dieta piano alimentazione integratori", module: "nutrition" },
  { key: "chat", label: "Chat", words: "chat messaggi scrivi" },
  { key: "note", label: "Note", words: "note promemoria diario" },
];
const partUrl = (id, key) => `/atleti/${id}${key ? `?sezione=${key}` : ""}`;
const startsWord = (text, w) => norm(text).split(/[\s«»"'./-]+/).some(x => x.startsWith(w));

export function searchPalette(query, { people = [], pages = [] }, limit = 12) {
  const words = norm(query).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const out = [];
  for (const p of people) {
    const name = `${p.full_name || ""} ${p.nickname || ""}`;
    const mine = words.filter(w => startsWord(name, w));
    if (!mine.length) continue;
    const rest = words.filter(w => !mine.includes(w));
    // Il master apre la scheda di gestione della persona (p.to), senza le sezioni del coach.
    if (p.to) {
      if (!rest.length) out.push({ type: "person", id: p.id, person: p, label: name.trim(), to: p.to, score: startsWord((p.full_name || "").split(" ")[0], mine[0]) ? 0 : 1 });
      continue;
    }
    const parts = ATHLETE_PARTS.filter(x => !x.module || !p.modules || p.modules.includes(x.module));
    if (!rest.length) {
      // Una persona sola tra i risultati: sotto il nome compaiono anche le sue sezioni.
      out.push({ type: "person", id: p.id, person: p, label: name.trim(), to: partUrl(p.id, ""), score: startsWord((p.full_name || "").split(" ")[0], mine[0]) ? 0 : 1 });
    } else for (const x of parts) if (rest.every(w => startsWord(x.words, w))) out.push({ type: "part", id: `${p.id}.${x.key}`, person: p, label: x.label, to: partUrl(p.id, x.key), score: 0 });
  }
  const people1 = out.filter(x => x.type === "person");
  if (people1.length === 1 && !people1[0].person.to) {
    const p = people1[0].person;
    for (const x of ATHLETE_PARTS.filter(q => q.key && (!q.module || !p.modules || p.modules.includes(q.module)))) out.push({ type: "part", id: `${p.id}.${x.key}`, person: p, label: x.label, to: partUrl(p.id, x.key), score: 2 });
  }
  for (const g of pages) if (words.every(w => startsWord(`${g.label} ${g.words || ""}`, w))) out.push({ type: "page", id: g.to, page: g, label: g.label, to: g.to, score: startsWord(g.label, words[0]) ? 0 : 3 });
  return out.map((x, i) => [x, i]).sort((a, b) => a[0].score - b[0].score || a[1] - b[1]).map(x => x[0]).slice(0, limit);
}
