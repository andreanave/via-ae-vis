// Storico della scheda (Nave 14/12): ogni salvataggio del coach è una fotografia (program_versions.snapshot).
// Qui si confrontano due fotografie per dire cosa è cambiato, esercizio per esercizio, e si trova la scheda
// che valeva in un certo giorno (per le statistiche: «con quale scheda ha fatto questi carichi?»).
import { WEEKDAYS } from "./checkinFields.js";
import { exerciseRows, restLabel } from "./programEdit.js";

const FIELDS = [
  ["load", "Approccio"],
  ["sets", "Serie"],
  ["reps", "Ripetizioni"],
  ["rir", "RIR"],
  ["tempo", "TUT"],
  ["rest_seconds", "Recupero", v => (v === null || v === "" || v === undefined ? "—" : restLabel(v) || "0 s")],
  ["warmup_sets", "Riscaldamento", v => (Number(v) ? `${v} serie` : "nessuno")],
  ["group_label", "Gruppo", v => v || "da solo"],
  ["bodyweight", "Corpo libero", v => (v ? "sì" : "no")],
  ["unilateral", "Unilaterale", v => (v ? "sì" : "no")],
  ["notes", "Note"],
  ["film", "Da filmare"],
  ["video_url", "Video"],
];
const shown = v => (v === null || v === undefined || v === "" ? "—" : String(v));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

// Righe di serie in una frase: «2 × 7-10 RIR 1 + Back-off carico: 1 × 12-15 RIR 0».
const rowsText = ex => exerciseRows(ex).map(r => [r.approach && `${r.approach}:`, `${r.sets} × ${r.reps || "—"}`, r.load && `@ ${r.load}`,
  r.rir && `RIR ${r.rir}`, r.tempo && `TUT ${r.tempo}`, r.note && `(${r.note})`].filter(Boolean).join(" ")).join(" + ");

// Cosa cambia in un esercizio: [{ label, from, to }].
export function exerciseChanges(before, after) {
  const out = [];
  const multi = exerciseRows(before).length > 1 || exerciseRows(after).length > 1;
  for (const [key, label, fmt = shown] of FIELDS) {
    if (multi && ["sets", "reps", "rir", "tempo"].includes(key)) continue;
    const empty = key === "warmup_sets" ? 0 : key === "unilateral" ? false : "";
    if (!same(before[key] ?? empty, after[key] ?? empty)) {
      out.push({ label, from: fmt(before[key]), to: fmt(after[key]) });
    }
  }
  // Con più righe (top set e back-off) o carichi e note serie per serie si confronta la riga intera.
  if (rowsText(before) !== rowsText(after) && (multi || !same(before.set_details || [], after.set_details || []))) {
    out.push({ label: multi ? "Righe di serie" : "Serie per serie", from: rowsText(before), to: rowsText(after) });
  }
  return out;
}

const dayNames = list => (list || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(d => WEEKDAYS[d].slice(0, 3)).join(", ") || "—";

/**
 * Differenze tra due fotografie della scheda. Restituisce { program: [...], sessions: [{ name, items: [...] }] }
 * dove ogni voce è { kind: "added" | "removed" | "replaced" | "changed" | "moved" | "renamed", ... }.
 */
export function diffSnapshots(before, after) {
  const program = [];
  if (!before) return { program, sessions: [], first: true };
  if (before.name !== after.name) program.push({ label: "Nome", from: shown(before.name), to: shown(after.name) });
  if ((before.notes || "") !== (after.notes || "")) program.push({ label: "Note della scheda", from: shown(before.notes), to: shown(after.notes) });
  if (!same([...(before.training_weekdays || [])].sort(), [...(after.training_weekdays || [])].sort())) {
    program.push({ label: "Giorni di allenamento", from: dayNames(before.training_weekdays), to: dayNames(after.training_weekdays) });
  }
  const sessionName = (snap, id) => snap.sessions.find(s => s.id === id)?.name || "?";
  const order = (snap, rot) => (rot?.length ? rot : snap.sessions.map(s => s.id)).map(id => sessionName(snap, id)).join(", ");
  if (order(before, before.rotation) !== order(after, after.rotation)) {
    program.push({ label: "Ordine delle sedute", from: order(before, before.rotation), to: order(after, after.rotation) });
  }

  const oldEx = new Map(before.sessions.flatMap(s => s.exercises.map((e, i) => [e.id, { ...e, session: s.id, index: i }])));
  const newEx = new Map(after.sessions.flatMap(s => s.exercises.map((e, i) => [e.id, { ...e, session: s.id, index: i }])));
  const sessions = [];
  for (const s of after.sessions) {
    const prev = before.sessions.find(x => x.id === s.id);
    const items = [];
    if (!prev) {
      items.push({ kind: "added", name: `Seduta nuova con ${s.exercises.length} esercizi` });
      sessions.push({ name: s.name, items });
      continue;
    }
    if (prev.name !== s.name) items.push({ kind: "renamed", from: prev.name, to: s.name });
    if ((prev.notes || "") !== (s.notes || "")) items.push({ kind: "changed", name: "Note della seduta", changes: [{ label: "Note", from: shown(prev.notes), to: shown(s.notes) }] });
    const gone = prev.exercises.filter(e => !newEx.has(e.id) || newEx.get(e.id).session !== s.id);
    const added = s.exercises.filter(e => !oldEx.has(e.id) || oldEx.get(e.id).session !== s.id);
    // Uno tolto e uno messo allo stesso posto = esercizio sostituito.
    const usedGone = new Set();
    for (const e of added) {
      const at = s.exercises.indexOf(e);
      const swap = gone.find(g => !usedGone.has(g.id) && prev.exercises.indexOf(g) === at);
      const from = oldEx.get(e.id);
      if (swap) {
        usedGone.add(swap.id);
        items.push({ kind: "replaced", from: swap.name, to: e.name, changes: exerciseChanges(swap, e).filter(c => !["Video"].includes(c.label)) });
      } else {
        items.push({ kind: "added", name: e.name, detail: from ? `da ${sessionName(before, from.session)}` : rowsText(e) });
      }
    }
    for (const g of gone) {
      if (usedGone.has(g.id)) continue;
      const to = newEx.get(g.id);
      items.push({ kind: "removed", name: g.name, detail: to ? `spostato in ${sessionName(after, to.session)}` : "" });
    }
    for (const e of s.exercises) {
      const o = oldEx.get(e.id);
      if (!o || o.session !== s.id) continue;
      const changes = exerciseChanges(o, e);
      if (o.name !== e.name) changes.unshift({ label: "Esercizio", from: o.name, to: e.name });
      if (changes.length) items.push({ kind: "changed", name: e.name, changes });
    }
    const kept = ids => ids.filter(id => prev.exercises.some(e => e.id === id) && s.exercises.some(e => e.id === id));
    if (kept(prev.exercises.map(e => e.id)).join() !== kept(s.exercises.map(e => e.id)).join()) {
      items.push({ kind: "moved", name: "Ordine degli esercizi", to: s.exercises.map(e => e.name).join(", ") });
    }
    if (items.length) sessions.push({ name: s.name, items });
  }
  for (const s of before.sessions) {
    if (!after.sessions.some(x => x.id === s.id)) sessions.push({ name: s.name, items: [{ kind: "removed", name: "Seduta tolta", detail: `${s.exercises.length} esercizi` }] });
  }
  return { program, sessions };
}

// Quante modifiche ci sono in una differenza (per il titolo della versione: «6 modifiche»).
export const changeCount = diff => diff.program.length + diff.sessions.reduce((n, s) => n + s.items.reduce((m, it) => m + (it.changes?.length || 1), 0), 0);

// Versioni dalla più vecchia, ciascuna con le differenze rispetto alla precedente.
export function withDiffs(versions) {
  const sorted = [...versions].sort((a, b) => a.saved_at.localeCompare(b.saved_at));
  return sorted.map((v, i) => {
    const diff = diffSnapshots(sorted[i - 1]?.snapshot || null, v.snapshot);
    return { ...v, diff, count: diff.first ? 0 : changeCount(diff) };
  });
}

// La scheda che valeva in un giorno (YYYY-MM-DD): l'ultima versione salvata entro la fine di quel giorno.
// Per un giorno prima della prima versione restituisce la prima (era già quella, lo storico parte dopo).
export function versionAt(versions, day) {
  const sorted = [...versions].sort((a, b) => a.saved_at.localeCompare(b.saved_at));
  const end = new Date(`${day}T23:59:59`).getTime();
  let found = sorted[0] || null;
  for (const v of sorted) if (new Date(v.saved_at).getTime() <= end) found = v;
  return found;
}
