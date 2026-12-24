// Aiuti del creatore di schede (5/12): riepilogo di un esercizio in una riga,
// superset (gruppi A1, A2...) e spostamenti nell'elenco.

// Gruppi muscolari del catalogo: la lista di Nave del 6/12, in quest'ordine.
export const MUSCLE_GROUPS = ["Abduttori coscia", "Addominali", "Adduttori coscia", "Avambracci", "Bicipiti",
  "Deltoide frontale", "Deltoide laterale", "Deltoide posteriore", "Erettori spinali", "Glutei", "Dorsali", "Ischiocrurali", "Pettorali", "Polpacci", "Quadricipiti", "Tibiali", "Tricipiti", "Upper-back"];


export const restLabel = s => {
  if (s === "" || s == null) return "";
  const n = Number(s);
  if (!Number.isFinite(n)) return "";
  if (n < 60) return `${n} s`;
  const m = Math.floor(n / 60), r = n % 60;
  return r ? `${m} min ${r} s` : `${m} min`;
};

// Forma breve per le colonne strette della seduta: 45", 2', 2' 30".
export const restShort = s => {
  const n = Number(s);
  if (s === "" || s == null || !Number.isFinite(n)) return "";
  const m = Math.floor(n / 60), r = n % 60;
  return [m && `${m}'`, (r || !m) && `${r}"`].filter(Boolean).join(" ");
};
// Recupero nelle righe di riepilogo (Nave 10/12): "REC 2 min", "REC 1 min 30 s".
export const recLabel = s => (restLabel(s) ? `REC ${restLabel(s)}` : "");

// Righe di serie (6/12): lo stesso esercizio può avere più righe, ciascuna con serie, ripetizioni, RIR e TUT propri,
// es. 2 × 6-8 RIR 1 e poi 2 × 10-12 RIR 2. Si salvano nei dettagli per serie (set_details) con il numero di riga,
// così l'app dell'atleta, che legge già la prescrizione serie per serie, non cambia formato.
// Dal 10/12 la riga ha anche carico indicativo e nota (prima erano nel pannello "Imposta ogni serie", che ripeteva
// le stesse cose serie per serie): un top set e un back-off sono due righe con carico diverso.
const ROW_FIELDS = ["reps", "rir", "tempo"];
const SET_FIELDS = ["load", "note", "approach"]; // approccio della riga (Nave 13/12): un back-off diverso dalla prima riga
export function exerciseRows(ex) {
  const sets = Math.max(1, Number(ex.sets) || 1);
  const rows = [];
  for (let i = 0; i < sets; i++) {
    const d = (ex.set_details || [])[i] || {};
    // Con più righe (dettagli con «row») ogni riga tiene i suoi valori anche vuoti (Nave 19/12): prima una riga
    // svuotata mostrava le ripetizioni della prima e il da–a «si sballava» mentre si cancellava.
    const own = d.row != null;
    const v = Object.fromEntries(ROW_FIELDS.map(f => [f, own && f in d ? d[f] || "" : d[f] || ex[f] || ""]));
    const extra = { load: d.load || undefined, note: d.note || undefined, approach: d.approach || undefined };
    const key = d.row ?? [...ROW_FIELDS.map(f => v[f]), extra.load || "", extra.note || "", extra.approach || ""].join("|");
    const last = rows.at(-1);
    if (last && last.key === key) last.sets += 1;
    else rows.push({ key, sets: 1, ...v, ...extra });
  }
  return rows.map(({ key, ...r }) => r); // eslint-disable-line no-unused-vars
}

// Scrive le righe sull'esercizio: serie totali, valori generali = prima riga, dettagli per serie con la riga.
// Carico e nota: quelli della riga se la riga li porta (anche vuoti), altrimenti restano quelli scritti prima.
export function applyRows(ex, rows) {
  const clean = rows.map(r => ({ ...r, sets: Math.max(1, Number(r.sets) || 1), reps: r.reps || "", rir: r.rir || "", tempo: r.tempo || "" }));
  const total = clean.reduce((n, r) => n + r.sets, 0);
  const first = clean[0] || { reps: "", rir: "", tempo: "" };
  const details = [];
  clean.forEach((r, k) => {
    for (let j = 0; j < r.sets; j++) {
      const old = (ex.set_details || [])[details.length] || {};
      const d = clean.length > 1 ? { row: k, ...Object.fromEntries(ROW_FIELDS.map(f => [f, r[f]])) } : {};
      for (const f of SET_FIELDS) {
        const value = f in r ? r[f] : old[f];
        if (value) d[f] = value;
      }
      details.push(d);
    }
  });
  const used = details.some(d => Object.values(d).some(v => v !== "" && v != null));
  return { sets: total, reps: first.reps, rir: first.rir, tempo: first.tempo, set_details: used ? details : [] };
}

const rowText = r => [r.approach && `${r.approach}:`, `${r.sets} × ${r.reps || "—"}`, r.load && `@ ${r.load}`, r.rir && `RIR ${r.rir}`, r.tempo && `TUT ${r.tempo}`].filter(Boolean).join(" ");

// L'approccio va sempre per primo (Nave 10/12), il recupero in fondo con "REC":
// "Carico fisso · 3 × 6-8 · RIR 2 · TUT 3-1-1 · REC 2 min 30 s";
// con più righe "Carico fisso · 2 × 6-8 RIR 1 + 2 × 10-12 RIR 2 · REC 2 min 30 s"
export function exerciseSummary(ex) {
  const rows = exerciseRows(ex);
  const parts = ex.load ? [ex.load] : [];
  parts.push(rows.length > 1 ? rows.map(rowText).join(" + ") : `${Number(ex.sets) || 1} × ${ex.reps || "—"}${rows[0]?.load ? ` @ ${rows[0].load}` : ""}`);
  if (rows.length === 1 && ex.rir) parts.push(`RIR ${ex.rir}`);
  if (rows.length === 1 && ex.tempo) parts.push(`TUT ${ex.tempo}`);
  const rest = recLabel(ex.rest_seconds);
  if (rest) parts.push(rest);
  return parts.join(" · ");
}

// Le stesse informazioni divise in colonne, per la tabella del coach da computer (23/12): una voce per ogni riga di serie.
export function exerciseCells(ex) {
  const rows = exerciseRows(ex);
  const rest = restShort(ex.rest_seconds);
  return {
    method: [...new Set([ex.load, ...rows.map(r => r.approach)].filter(Boolean))].join(" · "),
    rows: rows.map(r => ({ sets: String(r.sets), reps: r.reps || "—", load: r.load || "", rir: r.rir || "", tempo: r.tempo || "" })),
    rest,
  };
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
