// Aiuti del creatore di schede (5/12): riepilogo di un esercizio in una riga,
// superset (gruppi A1, A2...) e spostamenti nell'elenco.

export const MUSCLE_GROUPS = ["Pettorali", "Dorsali", "Deltoidi", "Bicipiti", "Tricipiti", "Avambracci", "Quadricipiti",
  "Femorali", "Glutei", "Adduttori", "Polpacci", "Addominali", "Lombari", "Cardio", "Altro"];

export const APPROACHES = ["Carico fisso", "Target set", "Back off", "Top set + back off", "Piramidale", "Rest-pause",
  "Myo-reps", "Drop set", "Cluster", "Corpo libero"];

export const REST_PRESETS = [45, 60, 90, 120, 150, 180, 240];

export const restLabel = s => {
  if (s === "" || s == null) return "";
  const n = Number(s);
  if (!Number.isFinite(n)) return "";
  if (n < 60) return `${n}s`;
  const m = Math.floor(n / 60), r = n % 60;
  return r ? `${m}:${String(r).padStart(2, "0")}` : `${m}'`;
};

// "3 × 6-8 · Carico fisso · RIR 2 · TUT 3-1-1 · 2:30"
export function exerciseSummary(ex) {
  const parts = [`${Number(ex.sets) || 1} × ${ex.reps || "—"}`];
  if (ex.load) parts.push(ex.load);
  if (ex.rir) parts.push(`RIR ${ex.rir}`);
  if (ex.tempo) parts.push(`TUT ${ex.tempo}`);
  const rest = restLabel(ex.rest_seconds);
  if (rest) parts.push(rest);
  return parts.join(" · ");
}

export const moveItem = (list, from, to) => {
  if (to < 0 || to >= list.length || from === to) return list;
  const out = [...list];
  const [x] = out.splice(from, 1);
  out.splice(to, 0, x);
  return out;
};

const letterOf = label => (/^[A-Za-z]/.test(label || "") ? label[0].toUpperCase() : "");

// Per ogni esercizio: è unito al precedente in superset? (stessa lettera iniziale nel gruppo)
export const supersetLinks = exercises => exercises.map((e, i) =>
  i > 0 && letterOf(e.group_label) !== "" && letterOf(e.group_label) === letterOf(exercises[i - 1].group_label));

// Rinomina i gruppi dopo un cambio: i superset diventano A1, A2, B1...; gli esercizi da soli restano senza sigla.
export function relabel(exercises, links) {
  const out = exercises.map(e => ({ ...e }));
  let letter = 0;
  let i = 0;
  while (i < out.length) {
    let j = i + 1;
    while (j < out.length && links[j]) j++;
    if (j - i > 1) {
      const L = String.fromCharCode(65 + (letter % 26));
      for (let k = i; k < j; k++) out[k].group_label = `${L}${k - i + 1}`;
      letter++;
    } else {
      out[i].group_label = "";
    }
    i = j;
  }
  return out;
}

// Blocchi dell'elenco: ogni superset è un blocco unico, ogni esercizio da solo è un blocco di uno. Indici nell'elenco.
export function exerciseBlocks(exercises) {
  const links = supersetLinks(exercises);
  const blocks = [];
  exercises.forEach((_, i) => (i > 0 && links[i] ? blocks[blocks.length - 1].push(i) : blocks.push([i])));
  return blocks;
}

/**
 * Sposta l'esercizio from verso la posizione to senza cambiare la composizione dei superset (revisione 5/12):
 * dentro lo stesso superset scambia l'ordine dei membri; fuori, il superset si sposta tutto insieme e un esercizio
 * da solo scavalca un superset intero invece di entrarci. Unire o separare resta un'azione esplicita (toggleSuperset).
 * Vale per trascinamento, frecce e menu "Sposta su/giù".
 */
export function moveExercise(exercises, from, to) {
  if (to < 0 || to >= exercises.length || from === to) return exercises;
  const links = supersetLinks(exercises);
  const blocks = exerciseBlocks(exercises);
  const bFrom = blocks.findIndex(b => b.includes(from));
  const bTo = blocks.findIndex(b => b.includes(to));
  if (bFrom === bTo) return relabel(moveItem(exercises, from, to), links);
  const out = [], outLinks = [];
  for (const b of moveItem(blocks, bFrom, bTo)) b.forEach((idx, k) => { out.push(exercises[idx]); outLinks.push(k > 0); });
  return relabel(out, outLinks);
}

// Dove finisce l'esercizio dopo moveExercise (per annunciarlo e per il focus).
export const movedIndex = (before, after, id) => after.findIndex(e => e.id === (before.find(x => x.id === id) || {}).id);

// Unisce (o separa) l'esercizio i al precedente.
export function toggleSuperset(exercises, i) {
  if (i <= 0 || i >= exercises.length) return exercises;
  const links = supersetLinks(exercises);
  links[i] = !links[i];
  return relabel(exercises, links);
}

// Raggruppa il catalogo per gruppo muscolare, nell'ordine di MUSCLE_GROUPS; "Senza gruppo" in fondo.
export function groupCatalog(catalog) {
  const map = new Map();
  for (const c of catalog) {
    const g = c.muscle_group || "Senza gruppo";
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(c);
  }
  const order = [...MUSCLE_GROUPS, "Senza gruppo"];
  return [...map.entries()].sort((a, b) => {
    const ia = order.indexOf(a[0]), ib = order.indexOf(b[0]);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0], "it");
  });
}
