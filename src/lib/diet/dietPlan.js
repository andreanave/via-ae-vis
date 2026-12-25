// Dieta letta (readDiet.js sul dispositivo, dietAi.js per le foto) → piano alimentare dell'app, stessa forma del lettore Fiber.
// Quello che non è sicuro resta segnato dentro il piano e si conferma prima di attivarlo:
//   componente.doubt = { why, seen }   quantità o nome da confermare
//   content.unplaced = [{ id, text }]  righe che non si sa dove mettere
//   content.weekDoubt = true           giorni della settimana da assegnare
// Così una bozza si può salvare a metà e finire dopo.
import { splitPairedGroups } from "../fiber/parseFiber.js";
import { tidyPlan } from "../fiber/tidyPlan.js";
import { parseFoodLine } from "./dietFood.js";

export const DIET_VERSION = "dieta-1";
const slug = s => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const WEEK_SHORT = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
const trainingOf = name => (/ripos|\brest\b|\boff\b|\b(?:no|senza|non)\b.*allenament/i.test(name) ? false : /allenament|workout|training|\bon\b/i.test(name) ? true : null);

const component = f => ({ ...f.c });
const optionOf = (key, o, first) => ({
  key, isDefault: first, components: o.foods.map(component),
  notes: [...new Set(o.foods.map(f => f.note).filter(Boolean))].map(n => n[0].toUpperCase() + n.slice(1)),
  maxPerWeek: o.foods.find(f => f.max)?.max || null,
});

/** diet → { content con dubbi }. source: "file" | "foto". */
export function dietToPlan(diet, { warnings = [] } = {}) {
  // Giorni identici (la stessa dieta ripetuta da lunedì a venerdì) diventano un tipo di giorno solo.
  const merged = [];
  const undated = diet.days.length === 7 && diet.days.every(d => !d.weekdays?.length);
  diet.days.forEach((d, i) => {
    const weekdays = undated ? [i + 1] : d.weekdays || [];
    const body = JSON.stringify([d.totals, d.meals]);
    const twin = weekdays.length && merged.find(x => x.body === body && x.weekdays.length);
    if (twin) { twin.weekdays.push(...weekdays); twin.name = ""; } else merged.push({ ...d, body, weekdays: [...weekdays] });
  });
  const dayTypes = merged.map((d, i) => {
    const key = String.fromCharCode(65 + (i % 26)) + (i >= 26 ? Math.floor(i / 26) : "");
    const used = new Set();
    return {
      key, label: d.name || d.weekdays.sort((a, b) => a - b).map(w => WEEK_SHORT[w - 1]).join(", "), training: trainingOf(d.name || ""),
      ...(merged.length === 1 ? { everyDay: true } : {}), printed: d.totals || null, mealsSum: null,
      meals: d.meals.map((m, n) => {
        let mealKey = `${key}.${slug(m.name) || "pasto"}`;
        if (used.has(mealKey)) mealKey = `${mealKey}-${n + 1}`;
        used.add(mealKey);
        return {
          key: mealKey, name: m.name, printed: m.totals || null, ...(m.notes?.length ? { notes: m.notes } : {}),
          groups: m.groups.map((g, j) => ({ key: `${mealKey}.${j + 1}`, options: g.options.map((o, k) => optionOf(`${mealKey}.${j + 1}.${k + 1}`, o, k === 0)) })),
        };
      }),
    };
  });
  const pattern = Array(7).fill(null);
  merged.forEach((d, i) => d.weekdays.forEach(w => { pattern[w - 1] ??= dayTypes[i].key; }));
  // I giorni non scritti: «Weekend» da solo accanto a un giorno senza nome vale per il resto della settimana.
  const open = dayTypes.filter((_, i) => !merged[i].weekdays.length);
  if (dayTypes.length === 1 || (open.length === 1 && pattern.some(Boolean))) for (let i = 0; i < 7; i += 1) pattern[i] ??= (open[0] || dayTypes[0]).key;
  const full = pattern.every(Boolean) && (dayTypes.length === 1 || open.length <= 1);

  const content = {
    schema: 1, parserVersion: DIET_VERSION, source: "file", athleteName: "", version: null, startDate: null,
    weekPattern: full ? pattern : [], weeklyAverage: null, dayTypes,
    supplements: diet.supplements.map(s => ({ name: s.name, product: null, brand: null, dose: s.dose, instructions: s.instructions, schedule: s.alternate ? "alternate" : "daily", moment: s.moment, raw: s.raw })),
    discounts: [], portionTables: [], notes: [...diet.notes], frequencyRules: [], warnings: [...warnings, ...(diet.warnings || [])].map(message => ({ code: "lettura", message, where: null })),
    unplaced: diet.unplaced.map((u, i) => ({ id: `r${i + 1}`, text: u.text })),
  };
  // La scelta fatta in base ai nomi si propone, ma la conferma chi carica.
  if (dayTypes.length > 1 && (!full || undated)) { content.weekDoubt = true; content.weekGuess = pattern; }
  return tidyPlan(splitPairedGroups(content));
}

// ---------------------------------------------------------------- Dubbi
const eachFood = (content, fn) => {
  for (const d of content?.dayTypes || []) for (const m of d.meals || []) for (const g of m.groups || []) for (const o of g.options || []) {
    if (!o.variantOf) o.components.forEach((c, i) => fn(c, { day: d, meal: m, group: g, option: o, index: i }));
  }
};
const sameDoubt = (a, b) => a?.doubt && b?.doubt && a.doubt.seen === b.doubt.seen && a.name === b.name;

/** Elenco dei dubbi da mostrare. Lo stesso alimento scritto uguale in più giorni si conferma una volta sola. */
export function listDoubts(content) {
  const out = [];
  eachFood(content, (c, at) => {
    if (!c.doubt) return;
    const place = `${at.day.key}|${at.meal.name}`;
    const twin = out.find(x => x.kind === "food" && sameDoubt(x.component, c));
    if (twin) { if (!twin.places.includes(place)) twin.places.push(place); return; }
    out.push({ kind: "food", id: `${at.option.key}#${at.index}`, component: c, meal: at.meal.name, day: at.day, alternative: at.group.options.indexOf(at.option) > 0, places: [place] });
  });
  for (const u of content?.unplaced || []) out.push({ kind: "line", id: `riga-${u.id}`, line: u });
  if (content?.weekDoubt) out.push({ kind: "week", id: "settimana" });
  return out;
}
export const hasDoubts = content => listDoubts(content).length > 0;

const mapComponents = (content, component_, fn) => ({
  ...content,
  dayTypes: content.dayTypes.map(d => ({
    ...d,
    meals: d.meals.map(m => ({
      ...m,
      groups: m.groups.map(g => ({
        ...g,
        options: g.options.map(o => ({ ...o, components: o.components.map(c => (sameDoubt(c, component_) ? fn(c) : c)).filter(Boolean) })).filter(o => o.components.length)
          .map((o, i) => (i === 0 && !o.isDefault ? { ...o, isDefault: true } : o)),
      })).filter(g => g.options.length),
    })),
  })),
});
/** Conferma o corregge un alimento dubbio: { name, qty, unit, free }. */
export const fixFood = (content, component_, { name, qty = null, unit = null, free = false }) => mapComponents(content, component_, c => {
  const next = { ...c, name: String(name || c.name).trim(), qty: free ? null : qty, unit: free ? null : unit };
  delete next.doubt; delete next.free;
  if (free) next.free = true;
  // Taglia letta prima («2 grandi») solo se restano pezzi.
  if (next.unit !== c.unit) delete next.size;
  next.raw = c.raw;
  return next;
});
export const dropFood = (content, component_) => mapComponents(content, component_, () => null);

/** Riga da collocare: to = "note" | "drop" | chiave di un pasto. */
export function placeLine(content, id, to) {
  const line = (content.unplaced || []).find(u => u.id === id);
  if (!line) return content;
  const next = { ...content, unplaced: content.unplaced.filter(u => u.id !== id) };
  if (to === "drop") return next;
  if (to === "note") return { ...next, notes: [...(next.notes || []), line.text] };
  const read = parseFoodLine(line.text).groups;
  if (!read.length) return { ...next, notes: [...(next.notes || []), line.text] };
  return { ...next, dayTypes: next.dayTypes.map(d => ({ ...d, meals: d.meals.map(m => {
    if (m.key !== to) return m;
    const taken = new Set(m.groups.map(g => g.key));
    let n = 1;
    const groups = read.map(g => {
      while (taken.has(`${m.key}.r${n}`)) n += 1;
      const key = `${m.key}.r${n}`;
      taken.add(key);
      return { key, options: g.options.map((o, k) => optionOf(`${key}.${k + 1}`, o, k === 0)) };
    });
    return { ...m, groups: [...m.groups, ...groups] };
  }) })) };
}
export const setWeek = (content, pattern) => {
  const next = { ...content, weekPattern: [...pattern] };
  delete next.weekDoubt; delete next.weekGuess;
  return next;
};
/** Prima di attivare: via i segni della lettura, e i limiti settimanali nella forma che usa l'atleta. */
export function cleanPlan(content) {
  if (content?.parserVersion !== DIET_VERSION) return content;
  const out = { ...content };
  delete out.unplaced; delete out.weekDoubt; delete out.weekGuess;
  return out;
}

// ---------------------------------------------------------------- Controllo di quello che ha letto l'IA
const numbersOf = t => new Set((String(t).replace(/(\d)\.(?=\d{3}(?!\d))/g, "$1").match(/\d+(?:[.,]\d+)?/g) || []).map(n => Number(n.replace(",", "."))));
/** Con il testo di partenza a disposizione: un numero che nel file non c'è diventa un dubbio, una riga con grammi non usata si chiede. */
export function checkAgainst(diet, text) {
  if (!text) return diet;
  const known = numbersOf(text);
  const used = new Set();
  const days = diet.days.map(d => ({ ...d, meals: d.meals.map(m => ({ ...m, groups: m.groups.map(g => ({ options: g.options.map(o => ({ foods: o.foods.map(f => {
    const q = f.c.qty;
    if (q === null) return f;
    used.add(q);
    const ok = known.has(q) || known.has(q / 1000) || known.has(q / 10) || q <= 4;
    return ok || f.c.doubt ? f : { ...f, c: { ...f.c, doubt: { why: "Questo numero non lo ritrovo nel file.", seen: f.c.raw } } };
  }) })) })) })) }));
  const missed = String(text).split("\n").map(l => l.trim()).filter(l => {
    const m = l.match(/(\d+(?:[.,]\d+)?)\s*(?:g|gr|grammi|ml)\b/i);
    return m && !/kcal|\btot/i.test(l) && !used.has(Number(m[1].replace(",", "."))) && !diet.supplements.some(s => s.raw.includes(m[1])) && !diet.notes.some(n => n.includes(m[1]));
  }).slice(0, 12);
  return { ...diet, days, unplaced: [...diet.unplaced, ...missed.map(t => ({ text: t }))] };
}
