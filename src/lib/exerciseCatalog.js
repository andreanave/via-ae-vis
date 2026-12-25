// Catalogo esercizi più snello (Nave 10/12): due livelli di categorie (zona del corpo → gruppo muscolare),
// attrezzo come secondo filtro, ricerca che non si ferma ad accenti e trattini, e avviso sui doppioni.

// Zone del corpo: raggruppano i 18 gruppi muscolari di Nave (nessuno resta fuori, lo controlla un test).
export const AREAS = [
  { name: "Gambe", groups: ["Quadricipiti", "Ischiocrurali", "Glutei", "Adduttori coscia", "Abduttori coscia", "Polpacci", "Tibiali"] },
  { name: "Petto", groups: ["Pettorali"] },
  // Nave 19/12: spalle divise nei tre capi del deltoide, core solo addominali.
  { name: "Spalle", groups: ["Deltoide frontale", "Deltoide laterale", "Deltoide posteriore"] },
  { name: "Schiena", groups: ["Dorsali", "Upper-back", "Erettori spinali"] },
  { name: "Braccia", groups: ["Bicipiti", "Tricipiti", "Avambracci"] },
  { name: "Core", groups: ["Addominali"] },
];
export const NO_GROUP = "Senza gruppo";
export const areaOf = group => AREAS.find(a => a.groups.includes(group))?.name || NO_GROUP;

export const EQUIPMENT = ["Bilanciere", "Manubri", "Cavi", "Macchina", "Multipower", "Corpo libero", "Kettlebell", "Elastici", "Altro"];

// Testo confrontabile: minuscolo, senza accenti, trattini e simboli come spazi.
export const normalize = text => String(text || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/[^a-z0-9]+/g, " ").trim();

// Attrezzo dedotto dal nome, per gli esercizi salvati prima del 10/12 e come proposta nel modulo.
const GUESS = [
  ["Multipower", /\b(multipower|smith)\b/],
  ["Bilanciere", /\b(bilanciere|bilancere|barbell|ez)\b/],
  ["Manubri", /\b(manubri|manubrio|dumbbell)\b/],
  ["Kettlebell", /\bkettlebell\b/],
  ["Elastici", /\b(elastico|elastici|band)\b/],
  ["Cavi", /\b(cavo|cavi|cable|corda|maniglia)\b/],
  ["Macchina", /\b(machine|macchina|pressa|press orizzontale|leg press|leg curl|leg extension|pull down|lat|pectoral|chest press|hack|pendulum)\b/],
  ["Corpo libero", /\b(trazioni|plank|push up|piegamenti|dip|dips|ab roller|panca romana|hyperextension|crunch)\b/],
];
export const guessEquipment = name => {
  const n = normalize(name);
  return GUESS.find(([, re]) => re.test(n))?.[0] || "";
};
export const equipmentOf = ex => ex.equipment || (ex.bodyweight ? "Corpo libero" : guessEquipment(ex.name)) || "";

// Ricerca: tutte le parole devono comparire nel nome, nel gruppo, nella zona o nell'attrezzo ("panca manubri").
const haystack = ex => normalize([ex.name, ex.muscle_group, areaOf(ex.muscle_group), equipmentOf(ex)].join(" "));
export function searchExercises(list, query) {
  const words = normalize(query).split(" ").filter(Boolean);
  if (!words.length) return list;
  return list.filter(ex => { const h = haystack(ex); return words.every(w => h.includes(w)); });
}

// Archiviati (24/12): restano nelle schede dove sono già, ma non si propongono più.
export const activeOnly = list => list.filter(ex => !ex.archived_at);

// Cosa manca a un esercizio perché l'atleta lo capisca e l'app lo ritrovi.
export const missingInfo = ex => [!ex.video_url && "video", !String(ex.instructions || "").trim() && "istruzioni", !ex.muscle_group && "gruppo muscolare"].filter(Boolean);
const INFO = {
  si: ex => Boolean(ex.video_url), no: ex => !ex.video_url,
  istruzioni: ex => !String(ex.instructions || "").trim(), gruppo: ex => !ex.muscle_group,
};
export const matchesInfo = (ex, info) => !info || Boolean(INFO[info]?.(ex));

// Risposta di exercise_usage → Map id → { athletes: [{ id, name, where: ["Upper 1 · 4×6-8"] }], programs }.
export function usageMap(rows) {
  return new Map((rows || []).map(r => {
    const by = new Map();
    for (const a of r.athletes || []) {
      if (!by.has(a.athlete_id)) by.set(a.athlete_id, { id: a.athlete_id, name: a.name, where: [] });
      by.get(a.athlete_id).where.push([a.session, a.sets && `${a.sets}${a.reps ? `×${a.reps}` : " serie"}`].filter(Boolean).join(" · "));
    }
    return [r.exercise_id, { athletes: [...by.values()], programs: r.programs || 0 }];
  }));
}

// Filtri e ordinamento del catalogo: zona, gruppo, attrezzo, video ("si", "no", o cosa manca: "istruzioni", "gruppo");
// "gruppo" (sezioni), "nome" o "recenti".
export function filterExercises(list, { query = "", area = "", group = "", equipment = "", video = "" } = {}) {
  return searchExercises(list, query).filter(ex =>
    (!area || areaOf(ex.muscle_group) === area)
    && (!group || (ex.muscle_group || NO_GROUP) === group)
    && (!equipment || equipmentOf(ex) === equipment)
    && matchesInfo(ex, video));
}

const groupRank = g => { const i = AREAS.flatMap(a => a.groups).indexOf(g); return i < 0 ? 99 : i; };
export function sortExercises(list, sort = "gruppo") {
  const byName = (a, b) => a.name.localeCompare(b.name, "it");
  if (sort === "recenti") return [...list].sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")) || byName(a, b));
  if (sort === "nome") return [...list].sort(byName);
  // Per gruppo: nell'ordine delle zone, poi dei gruppi dentro la zona.
  const zone = ex => { const i = AREAS.findIndex(a => a.name === areaOf(ex.muscle_group)); return i < 0 ? 99 : i; };
  return [...list].sort((a, b) => zone(a) - zone(b) || groupRank(a.muscle_group) - groupRank(b.muscle_group) || byName(a, b));
}

// Sezioni per l'elenco ordinato per gruppo: [[gruppo, esercizi]].
export function sections(list) {
  const out = [];
  for (const ex of list) {
    const g = ex.muscle_group || NO_GROUP;
    if (out.at(-1)?.[0] === g) out.at(-1)[1].push(ex);
    else out.push([g, [ex]]);
  }
  return out;
}

// Doppioni probabili: stesse parole importanti, con le desinenze tolte ("Affondi camminati" ≈ "Affondi in camminata").
const STOP = new Set(["in", "con", "al", "alla", "allo", "ai", "agli", "alle", "a", "di", "da", "del", "della", "dei", "su", "sul", "sulla", "e", "il", "la", "le", "lo", "i", "gli", "per"]);
const stems = name => new Set(normalize(name).split(" ").filter(w => w && !STOP.has(w)).map(w => (w.length > 4 ? w.slice(0, -2) : w)));
export function similarity(a, b) {
  const A = stems(a), B = stems(b);
  if (!A.size || !B.size) return 0;
  let common = 0;
  for (const w of A) if (B.has(w)) common++;
  return common / Math.max(A.size, B.size);
}
export const similarExercises = (list, name, excludeId = null) => (normalize(name).length < 3 ? [] : list
  .filter(ex => ex.id !== excludeId && similarity(ex.name, name) >= 0.75)
  .sort((a, b) => similarity(b.name, name) - similarity(a.name, name)));

// Esercizi che potrebbero essere lo stesso scritto in modo diverso («Panca piana» e «Panca piana con manubri»): più larga di
// similarExercises, serve solo a chiedere. Due parole in comune, oppure un nome tutto contenuto nell'altro.
export function maybeSame(list, name) {
  const A = stems(name);
  if (!A.size) return [];
  return list.map(ex => {
    const B = stems(ex.name);
    const common = [...A].filter(w => B.has(w)).length;
    const score = common / Math.max(A.size, B.size, 1);
    return { ex, score, ask: common > 0 && (common === Math.min(A.size, B.size) || score >= 0.6 || (common >= 2 && score >= 0.5)) };
  }).filter(x => x.ask).sort((a, b) => b.score - a.score).slice(0, 3).map(x => x.ex);
}

// Gruppo muscolare proposto per un nome nuovo: quello dell'esercizio più vicino, se è abbastanza vicino. In dubbio niente.
export function guessGroup(name, list) {
  let best = null, top = 0;
  for (const ex of list) {
    const s = ex.muscle_group ? similarity(ex.name, name) : 0;
    if (s > top) { top = s; best = ex.muscle_group; }
  }
  return top >= 0.6 ? best : "";
}

// Coppie di doppioni nel catalogo, per l'avviso in cima.
export function duplicatePairs(list, distinct = []) {
  const pairs = [];
  // Lo stesso nome scritto in un altro modo: una parola in più («su panca», «con manubri», «presa prona») è un altro
  // esercizio, non un doppione (24/12). distinct: coppie che il coach ha già detto essere diverse.
  const skip = new Set(distinct);
  const plain = x => normalize(x.name).replace(/\b(machine|macchina)\b/g, "").trim();
  const compact = x => plain(x).replace(/ /g, "");
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const [a, b] = [list[i], list[j]];
      if ((similarity(plain(a), plain(b)) === 1 || (compact(a) && compact(a) === compact(b))) && !skip.has(pairKey(a, b))) pairs.push([a, b]);
    }
  }
  return pairs;
}
export const pairKey = (a, b) => [a.id, b.id].sort().join("|");
