// La giornata dell'atleta: pasti del piano, integratori, allenamento e check-in, in ordine di orario.
// Gli orari vengono dalle fasce scelte dall'atleta (profiles.day_times) oppure da orari standard.
import { dayTypeFor, formatQty, supplementsFor } from "./fiber/planDay.js";
import { mealMacros } from "./substitution.js";
import { usualTimesFor } from "./dayVariants.js";
import { mealsNamedByTime } from "./fiber/tidyPlan.js";

// [nome del pasto, orario standard, fascia]. La fascia "slot:<nome>" in day_times è l'orario indicato dall'atleta
// prima di avere il piano (scheda anamnestica, Nave 10/12): vale per tutti i pasti di quella fascia, finché
// l'atleta non sceglie l'orario del pasto. Pre e post workout seguono l'allenamento (45 minuti prima, 90 dopo).
const MEAL_DEFAULTS = [
  [/colazione/i, "07:30", "colazione"],
  [/spuntino.*(mattin|mattut|metà)|spuntino$/i, "10:30", "spuntino"],
  [/pranzo/i, "13:00", "pranzo"],
  [/(spuntino.*pomerig|merenda)/i, "16:30", "merenda"],
  [/pre.?workout|pre.?allenamento/i, -45, null],
  [/post.?workout|post.?allenamento/i, 90, null],
  [/cena/i, "20:30", "cena"],
  [/(spuntino.*ser|prima di dormire)/i, "22:30", null],
];
export const MEAL_SLOTS = ["colazione", "spuntino", "pranzo", "merenda", "cena"];
export const slotKey = slot => `slot:${slot}`;
// Ruolo di un pasto per l'orario: la prima parte del nome. "Pranzo / Cena" è un pranzo, "Cena / Pranzo" una cena
// (piani con i due pasti che si scambiano: l'atleta inverte gli orari nelle sue fasce se le va).
export const mealRole = name => String(name || "").split("/")[0].trim();
export const DEFAULT_TRAINING_TIME = "18:30";
export const CHECKIN_TIMES = { morning: "07:00", evening: "22:30", weekly: "21:00" };

const isIntra = name => /intra/i.test(name || "");
// Integratori legati all'allenamento (pre/intra/post workout): si vedono e si spuntano nella seduta,
// non come promemoria a orario, e nei giorni senza seduta non ci sono (prove iPhone 5/12 sera).
export const isWorkoutSupplement = s => /allenament|workout|intra/i.test(`${s?.moment || ""} ${s?.instructions || ""}`);

// Dose divisa in più momenti (es. creatina 3 capsule: una a colazione, una a pranzo, una a cena).
// Gli orari scelti dall'atleta stanno in day_times sotto "split:<nome>" come elenco di HH:MM.
export const splitKey = name => `split:${name}`;
// Orario scelto dall'atleta per un integratore preso tutto insieme (Nave 7/12): "supp:<nome>" in day_times.
export const suppTimeKey = name => `supp:${name}`;
export const splitTimes = (times, name) => {
  const t = times?.[splitKey(name)];
  return Array.isArray(t) && t.length > 1 ? t : null;
};
const splitDose = (dose, n) => {
  if (!dose || dose.qty == null) return dose;
  const q = Math.round((Number(dose.qty) / n) * 100) / 100;
  return { ...dose, qty: q };
};
// Orari proposti quando si divide: prima i momenti scritti nelle note del piano ("a colazione e a cena",
// "dopo l'allenamento", "prima di dormire"), poi i pasti principali della giornata (Nave 6/12).
const SPLIT_MOMENTS = [
  [/colazion|risveglio|mattin/, m => m(/colazione/i, "07:30")],
  [/spuntino|metà mattina/, m => m(/spuntino/i, "10:30")],
  [/pranzo/, m => m(/pranzo/i, "13:00")],
  [/merenda|pomerigg/, m => m(/(spuntino.*pomerig|merenda)/i, "16:30")],
  [/allenament|workout/, (m, t) => t],
  [/cena|sera\b/, m => m(/cena/i, "20:30")],
  [/dormire|notte/, () => "23:00"],
];
export const suggestSplit = (n, mealTimes, supplement = null, trainingTime = DEFAULT_TRAINING_TIME) => {
  // Pasti con nomi tipo "Spuntino / Colazione" (piani uguali tutti i giorni): conta la fascia dell'orario.
  const at = (re, d) => [...mealTimes].sort((a, b) => toMinutes(a.time) - toMinutes(b.time))
    .find(m => re.test(m.name.includes("/") ? slotOf(m.time) : m.name))?.time || d;
  const text = `${supplement?.moment || ""} ${supplement?.instructions || ""} ${supplement?.notes || ""}`.toLowerCase();
  const fromNotes = SPLIT_MOMENTS.filter(([re]) => re.test(text)).map(([, f]) => f(at, trainingTime));
  const breakfast = at(/colazione/i, "07:30"), lunch = at(/pranzo/i, "13:00"), dinner = at(/cena/i, "20:30");
  const base = n === 2 ? [breakfast, dinner] : n === 3 ? [breakfast, lunch, dinner] : [breakfast, at(/spuntino/i, "10:30"), lunch, dinner];
  const out = [...new Set(fromNotes)].slice(0, n);
  for (const t of [...base, at(/(spuntino.*pomerig|merenda)/i, "16:30"), "23:00"]) if (out.length < n && !out.includes(t)) out.push(t);
  return out.sort((a, b) => toMinutes(a) - toMinutes(b));
};

// Fascia di un orario, per i pasti che si scambiano: prima delle 16 è pranzo, dopo è cena.
const slotOf = time => ((toMinutes(time) ?? 0) < 16 * 60 ? "pranzo" : "cena");

// Orari di un giorno solo (Nave 7/12: "oggi mi alleno al mattino"): stanno in day_times sotto "day:<data>" come
// { training: "09:00", "meal:pre-workout": "08:15", ... } e valgono solo quel giorno, sopra le fasce di sempre.
// Gli integratori dell'allenamento e l'intra-workout seguono l'orario della seduta; gli altri pasti restano dove sono
// finché l'atleta non li sposta a mano.
export const dayTimesKey = iso => `day:${iso}`;
const HM = /^\d{2}:\d{2}$/;
export const isoOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
export const dayOnlyTimes = (times, iso) => {
  const d = times?.[dayTimesKey(iso)];
  return d && typeof d === "object" && !Array.isArray(d) ? Object.fromEntries(Object.entries(d).filter(([, v]) => HM.test(v))) : {};
};
// Orari di un giorno: quelli di sempre, poi le varianti del giorno (sabato, turno, periodo: dayVariants.js),
// poi quelli spostati solo per quel giorno.
export const timesForDay = (times = {}, iso) => {
  const usual = usualTimesFor(times, iso);
  const d = dayOnlyTimes(times, iso);
  return Object.keys(d).length ? { ...usual, ...d } : usual;
};
// Salva gli orari di un giorno: tiene solo quelli diversi dagli orari di sempre di quel giorno e toglie i giorni già passati.
export function withDayTimes(times = {}, iso, changes) {
  const out = Object.fromEntries(Object.entries(times).filter(([k]) => !k.startsWith("day:") || k.slice(4) >= iso));
  const usual = usualTimesFor(times, iso);
  const clean = Object.fromEntries(Object.entries(changes || {}).filter(([k, v]) => HM.test(v) && v !== usual[k]));
  if (Object.keys(clean).length) out[dayTimesKey(iso)] = clean; else delete out[dayTimesKey(iso)];
  return out;
}

// Integratori: con "auto" si danno per presi passato l'orario (come i pasti), l'avviso arriva comunque e
// l'atleta può togliere la spunta; altrimenti (predefinito) si spuntano a mano quando li prende davvero (Nave 7/12).
export const SUPP_MODE_KEY = "pref:integratori";
export const supplementsAuto = times => times?.[SUPP_MODE_KEY] === "auto";
// Pasti che di solito stanno attaccati alla seduta: si propone di spostarli con lei, senza farlo da soli.
export const isWorkoutMeal = name => /(pre|post).?(workout|allenament)/i.test(name || "");

export const toMinutes = hhmm => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(hhmm || "");
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

// Chiave dell'orario di un pasto: per nome, così "Pranzo" vale per il giorno A e per il giorno B.
export const mealTimeKey = meal => `meal:${(meal.timeName || meal.name || meal.key).trim().toLowerCase()}`;

export const mealTime = (meal, times = {}, trainingTime = DEFAULT_TRAINING_TIME) => {
  if (times[mealTimeKey(meal)]) return times[mealTimeKey(meal)];
  if (isIntra(meal.name)) return times.training || trainingTime;
  const found = MEAL_DEFAULTS.find(([re]) => re.test(mealRole(meal.timeName || meal.name)));
  if (!found) return "12:00";
  const [, def, slot] = found;
  if (slot && HM.test(times[slotKey(slot)] || "")) return times[slotKey(slot)];
  if (typeof def === "number") {
    const m = (toMinutes(times.training || "") ?? toMinutes(DEFAULT_TRAINING_TIME)) + def;
    const v = ((m % 1440) + 1440) % 1440;
    return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
  }
  return def;
};

// I pasti di un giorno con il nome che segue l'orario (pranzo e cena scambiati dall'atleta).
export const mealsAt = (meals, times, trainingTime) => mealsNamedByTime(meals || [], m => toMinutes(mealTime(m, times, trainingTime)));

// Orario di un integratore dal testo del momento ("dopo cena", "prima di dormire"...).
export const supplementTime = (supplement, mealTimes, trainingTime) => {
  const text = `${supplement.moment || ""} ${supplement.instructions || ""}`.toLowerCase();
  // Un pasto che si scambia ("Pranzo / Cena") vale per la fascia in cui l'atleta lo fa.
  const near = (re, fallback) => mealTimes.find(m => re.test(m.name.includes("/") ? slotOf(m.time) : m.name))?.time || fallback;
  if (/dormire|notte/.test(text)) return "23:00";
  if (/cena/.test(text)) return near(/cena/i, "20:30");
  if (/pranzo/.test(text)) return near(/pranzo/i, "13:00");
  if (/colazione|risveglio|mattin/.test(text)) return near(/colazione/i, "07:30");
  if (/allenamento|workout/.test(text)) return trainingTime;
  return "09:00";
};

// Testo breve di un pasto: le prime opzioni di ogni gruppo ("Pasta 160 g, Petto di pollo 150 g").
// Pasto dell'altro giorno fatto oggi al posto del proprio (es. il pranzo del giorno B in un giorno A):
// nel diario resta sotto la chiave del pasto di oggi, con choices["@giorno"] = tipo di giorno di origine.
export const OTHER_DAY = "@giorno";
// Pasto costruito dall'atleta sul target del piano (Nave 7/12): choices["@composto"] = { items: [{ name, grams, per100, ... }] }.
// Al posto dei gruppi del piano valgono quegli alimenti, e i valori sono la loro somma.
export const COMPOSED = "@composto";
export const composedOf = choices => (choices?.[COMPOSED]?.items?.length ? choices[COMPOSED] : null);
// Un alimento può avere i valori già totali (total, pasto fuori piano scritto a mano) invece che per 100 g.
const TOTAL_KEY = { kcal: "kcal", carbs_g: "carbs", protein_g: "protein", fat_g: "fat" };
export function composedMacros(composed) {
  const sum = k => (composed?.items || []).reduce((n, i) => n + (i.total ? Number(i.total[TOTAL_KEY[k]]) || 0
    : ((Number(i.per100?.[k]) || 0) * (Number(i.grams) || 0)) / 100), 0);
  return { kcal: Math.round(sum("kcal")), carbs: Math.round(sum("carbs_g")), protein: Math.round(sum("protein_g")), fat: Math.round(sum("fat_g")) };
}
// Pasti extra (Nave 13/12): righe del diario con chiave "extra:…", fuori dai pasti del piano, sempre sommati al giorno.
export const EXTRA_PREFIX = "extra:";
// Pasto deciso il giorno prima («Domani mangio altro», 19/12): sta negli orari dell'atleta finché non c'è una riga del diario.
export const aheadKey = (iso, mealKey) => `ahead:${iso}:${mealKey}`;
export const aheadChoices = (times, iso, mealKey) => {
  const planned = times?.[aheadKey(iso, mealKey)];
  return planned?.items?.length ? { [COMPOSED]: planned } : null;
};
// Il diario del giorno con dentro anche i pasti decisi prima, solo per leggerli: queste righe non si salvano.
export const withAhead = (logs = [], times, iso, meals = []) => [...logs, ...meals
  .filter(m => aheadChoices(times, iso, m.key) && !logs.some(l => l.kind === "meal" && l.item_key === m.key))
  .map(m => ({ kind: "meal", day: iso, item_key: m.key, item_name: m.name, status: "open", choices: aheadChoices(times, iso, m.key), note: "" }))];
// I piatti di un pasto composto, come si leggono: quelli con i soli valori totali non hanno i grammi.
export const composedNames = composed => (composed?.items || []).map(i => (i.grams ? `${i.name} ${i.grams} g` : i.name));
export function extraMeals(logs = []) {
  return logs.filter(l => l.kind === "meal" && String(l.item_key || "").startsWith(EXTRA_PREFIX) && l.status !== "skipped" && composedOf(l.choices))
    .map(l => ({ id: `extra:${l.item_key}`, kind: "extra", log: l, title: l.item_name || "Pasto extra",
      time: (l.choices[COMPOSED].offPlan?.time || "").match(/^\d{2}:\d{2}$/) ? l.choices[COMPOSED].offPlan.time : "",
      detail: mealSummary(null, l.choices), macros: composedMacros(composedOf(l.choices)), done: true, logged: true }));
}
export function effectiveMeal(content, meal, choices) {
  const from = choices?.[OTHER_DAY];
  if (!from || !meal) return meal;
  const day = content?.dayTypes?.find(d => d.key === from);
  return day?.meals.find(m => m.name === (meal.timeName || meal.name)) || meal;
}
// Il pasto di oggi che un pasto dell'altro giorno può sostituire: quello con lo stesso nome.
export const counterpart = (todayType, meal) => todayType?.meals.find(m => (m.timeName || m.name) === (meal?.timeName || meal?.name)) || null;

// Un solo alimento di un'opzione composta cambiato dall'atleta ("Olive verdi" → "Mandorle"):
// in choices["<gruppo>~<posizione>"] = { custom: { ...sostituto, optionKey, part } }. Vale finché resta quell'opzione.
export const partKey = (groupKey, index) => `${groupKey}~${index}`;
// «Non l'ho mangiato» (Nave 21/12): un alimento del piano tolto dal pasto è una sostituzione con 0 g
// (skipped: true, per100 = quelli dell'originale). I conti esistenti tolgono così proprio i suoi valori.
// Stesso alimento del piano in un'altra quantità (Nave 24/12): non è un alimento fuori piano.
export const sameFood = sw => Boolean(sw) && !sw.skipped && sw.by === "quantita";
// Compensazione dopo una sostituzione (Nave 25/12): "ricalibra" = un alimento del piano in un'altra quantità,
// "aggiunta" = un alimento in più, in choices["+<id>"] con 0 g di partenza. Seguono la sostituzione che le ha chieste.
export const isAdded = sw => sw?.by === "aggiunta";
export const isCompensation = sw => sw?.by === "ricalibra" || isAdded(sw);
export const swapQty = sw => sw?.replaces?.label || (sw?.replaces?.grams ? `${sw.replaces.grams} g` : "");
export const skippedLabel = sw => `Non mangiato: ${sw?.replaces?.name || sw?.name || "alimento"}`;
export const swapComponent = sw => (sw?.skipped ? { name: skippedLabel(sw), qty: null, unit: "", swap: sw } : { name: sw.name, qty: sw.grams, unit: "g", swap: sw });
export const addedSwaps = choices => Object.values(choices || {}).map(v => (v && typeof v === "object" ? v.custom : null)).filter(isAdded);
// Toglie le compensazioni: gli alimenti ritoccati tornano alla quantità del piano, con l'alternativa che si era scelta.
export function dropCompensation(choices = {}) {
  const out = {};
  for (const [key, value] of Object.entries(choices || {})) {
    const sw = value && typeof value === "object" ? value.custom : null;
    if (!isCompensation(sw)) out[key] = value;
    else if (!isAdded(sw) && !key.includes("~") && !sw.first && sw.optionKey) out[key] = sw.optionKey;
  }
  return out;
}
// Cambiando la sostituzione, la compensazione calcolata su quella di prima non vale più: l'app ne propone un'altra.
const realSwaps = choices => JSON.stringify(Object.entries(choices || {})
  .filter(([, v]) => v && typeof v === "object" && v.custom && !v.custom.skipped && !sameFood(v.custom) && !isCompensation(v.custom))
  .map(([k, v]) => [k, v.custom.foodId, v.custom.name, v.custom.grams]).sort());
export const settleCompensation = (before, after) => (realSwaps(before) === realSwaps(after) ? after : dropCompensation(after));
const customAt = (choices, key) => (choices?.[key] && typeof choices[key] === "object" ? choices[key].custom : null);
export function partSwaps(group, option, choices) {
  if (!option || option.custom || (option.components || []).length < 2) return [];
  return option.components.map((_, i) => customAt(choices, partKey(group.key, i))).filter(sw => sw && sw.optionKey === option.key);
}
// Le sostituzioni che valgono in un pasto: quelle dei gruppi e quelle dei singoli alimenti dell'opzione scelta.
export const swapsOf = (meal, choices = {}) => (meal?.groups || []).flatMap(g => {
  const own = customAt(choices, g.key);
  return own ? [own] : partSwaps(g, g.options.find(o => o.key === choices[g.key]) || g.options[0], choices);
}).concat(addedSwaps(choices));
// L'opzione con dentro i sostituti dei singoli alimenti (parts = sostituzioni usate).
export function withParts(group, option, choices) {
  const parts = partSwaps(group, option, choices);
  if (!parts.length) return option;
  return {
    ...option, parts,
    components: option.components.map((c, i) => {
      const sw = parts.find(p => p.part === i);
      return sw ? swapComponent(sw) : c;
    }),
  };
}

export const mealSummary = (meal, choices = {}) => composedOf(choices)
  ? composedNames(composedOf(choices)).join(", ")
  : [...(meal?.groups || []).map(g => {
    const sw = choices[g.key] && typeof choices[g.key] === "object" ? choices[g.key].custom : null;
    if (sw) return sw.skipped ? skippedLabel(sw) : `${sw.name} ${sw.grams} g`;
    const text = choices[g.key] && typeof choices[g.key] === "object" ? choices[g.key].text : null;
    if (text) return text;
    const option = withParts(g, g.options.find(o => o.key === choices[g.key]) || g.options[0], choices);
    return option?.components.map(c => `${c.name} ${formatQty(c)}`.trim()).join(" + ");
  }), ...addedSwaps(choices).map(sw => `${sw.name} ${sw.grams} g`)].filter(Boolean).join(", ");

/**
 * Elenco ordinato delle cose della giornata.
 * plan: piano attivo (content) o null; training: { kind, label, to, done } o null;
 * checkin: { morning, evening, weekly } con { enabled, done } ciascuno; logs: righe di meal_logs del giorno.
 */
export function buildDay({ content = null, date = new Date(), now = date, times: baseTimes = {}, training = null, checkin = null, logs = [], overrides = [] }) {
  const items = [];
  const times = timesForDay(baseTimes, isoOf(date));
  const auto = supplementsAuto(times);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  // Seduta già iniziata oggi: conta l'ora vera (Nave 8/12: "mi sono allenato alle 12 invece che alle 20").
  const trainingTime = (HM.test(training?.at || "") ? training.at : null) || times.training || DEFAULT_TRAINING_TIME;
  const dayType = content ? dayTypeFor(content, date, overrides) : null;
  const logFor = (kind, key) => logs.find(l => l.kind === kind && l.item_key === key);

  const meals = mealsAt(dayType?.meals, times, trainingTime).map(meal => ({ meal, name: meal.name, time: mealTime(meal, times, trainingTime) }));
  for (const { meal, time } of meals) {
    // L'intra-workout ha senso solo nei giorni con la seduta.
    if (isIntra(meal.name) && training && !["training", "resume", "done"].includes(training.kind)) continue;
    const log = logFor("meal", meal.key);
    const choices = log ? log.choices : aheadChoices(baseTimes, isoOf(date), meal.key);
    const eaten = effectiveMeal(content, meal, choices);
    // Con le sostituzioni dell'atleta i valori del pasto vanno ricalcolati.
    const swaps = Object.values(choices || {}).map(v => (v && typeof v === "object" ? v.custom : null)).filter(Boolean);
    const composed = composedOf(choices);
    const macros = composed ? composedMacros(composed) : swaps.length ? mealMacros(eaten.printed || {}, swaps) : eaten.printed || null;
    items.push({
      id: `meal:${meal.key}`, kind: "meal", time, title: meal.name,
      detail: (eaten !== meal ? `Dal giorno ${log.choices[OTHER_DAY]}: ` : "") + mealSummary(eaten, choices || {}), macros,
      // Il pasto si dà per fatto: passato il suo orario conta come mangiato, a meno che l'atleta lo segni saltato
      // o tolga la spunta («open», non ancora fatto: Nave 20/12). Con una riga del diario vale la riga.
      done: log ? log.status === "done" : toMinutes(time) <= nowMin, skipped: log?.status === "skipped", open: log?.status === "open",
      edited: Boolean(log && (log.note || Object.keys(log.choices || {}).length)), note: log?.note || "",
      logged: Boolean(log), // con una riga nel diario il pasto è registrato, altrimenti solo presunto dall'orario
      to: `/alimentazione/pasto/${encodeURIComponent(meal.key)}`, meal,
    });
  }

  if (content) {
    const trainingDay = !training || ["training", "resume", "done"].includes(training.kind);
    for (const s of supplementsFor(content, date, times).filter(x => x.today)) {
      const workout = isWorkoutSupplement(s);
      if (workout && !trainingDay) continue;
      const split = workout ? null : splitTimes(times, s.name);
      const parts = split ? split.map((t, i) => ({ key: `${s.name}#${i + 1}`, time: t, dose: splitDose(s.dose, split.length), part: i + 1 }))
        : [{ key: s.name, time: (!workout && /^\d{2}:\d{2}$/.test(times?.[suppTimeKey(s.name)] || "") ? times[suppTimeKey(s.name)] : null) || supplementTime(s, meals, trainingTime), dose: s.dose, part: null }];
      // Dose già presa intera e poi divisa in più momenti (o il contrario): la spunta resta (revisione 6/12).
      const whole = logFor("supplement", s.name)?.status === "done";
      const partsTaken = split ? 0 : logs.filter(l => l.kind === "supplement" && l.status === "done" && l.item_key?.startsWith(`${s.name}#`)).length;
      for (const p of parts) {
        const dose = p.dose ? formatQty(p.dose) : "";
        const ownLog = logFor("supplement", p.key);
        const own = ownLog?.status === "done";
        const byWhole = Boolean(split) && !own && whole;
        // Presi in automatico: quelli dell'allenamento da quando la seduta parte (o, senza seduta nota, dall'orario),
        // gli altri dall'orario. Una riga "skipped" vuol dire che l'atleta ha tolto la spunta.
        const reached = workout && training ? ["resume", "done"].includes(training.kind) : toMinutes(p.time) <= nowMin;
        const autoDone = auto && reached && !own && !byWhole && ownLog?.status !== "skipped";
        items.push({
          id: `supplement:${p.key}`, kind: "supplement", time: p.time,
          title: [s.name, dose].filter(Boolean).join(" "),
          name: s.name, dose, moment: s.moment || "", workout,
          part: p.part, parts: split ? split.length : 1,
          detail: [p.part ? `${p.part} di ${split.length}` : s.moment, byWhole ? "dose già presa intera" : "",
            partsTaken ? `${partsTaken === 1 ? "una parte già presa" : `${partsTaken} parti già prese`}` : "", s.instructions].filter(Boolean).join(" · "),
          done: own || byWhole || autoDone, auto: autoDone, autoMode: auto, reached,
          supplementKey: p.key,
          logKey: byWhole ? s.name : p.key, // la riga del diario da togliere se l'atleta toglie la spunta
        });
      }
    }
  }

  if (training && training.kind !== "rest") {
    items.push({ id: "training", kind: "training", time: trainingTime, title: training.label, detail: training.detail || "",
      done: training.kind === "done" || training.kind === "skipped", skipped: training.kind === "skipped", to: training.to });
  }

  if (checkin) {
    const labels = { morning: "Check-in del mattino", evening: "Check-out serale", weekly: "Check-in settimanale" };
    const links = { morning: "/checkin/morning", evening: "/checkin/evening", weekly: "/settimanale" };
    for (const k of ["morning", "evening", "weekly"]) {
      if (!checkin[k]?.enabled) continue;
      items.push({ id: `checkin:${k}`, kind: "checkin", time: times[`checkin:${k}`] || CHECKIN_TIMES[k], title: labels[k],
        detail: "", done: Boolean(checkin[k].done), to: k === "weekly" && checkin.weekly.end ? `${links.weekly}?settimana=${checkin.weekly.end}` : links[k] });
    }
  }

  return { dayType, items: items.sort((a, b) => toMinutes(a.time) - toMinutes(b.time) || a.id.localeCompare(b.id)), extras: extraMeals(logs) };
}

// Totali dei pasti dati per fatti (presunti dopo l'orario o registrati), con sostituzioni e pasto dell'altro giorno;
// i saltati valgono 0. Unico calcolo per Home e Nutrizione (revisione 5/12 sera). assumed = quanti sono solo presunti.
export function eatenTotals(items, extras = []) {
  const meals = [...items.filter(i => i.kind === "meal" && i.done && !i.skipped), ...extras];
  const sum = k => meals.reduce((n, i) => n + (Number(i.macros?.[k]) || 0), 0);
  return { kcal: sum("kcal"), carbs: sum("carbs"), protein: sum("protein"), fat: sum("fat"),
    meals: meals.length - extras.length, extras: extras.length, assumed: meals.filter(i => !i.logged).length };
}

// Cosa proporre "adesso": la prima cosa non fatta dall'ora corrente (con un'ora di tolleranza all'indietro),
// altrimenti la prima rimasta indietro. Gli integratori non vanno in primo piano.
export const pickNow = (items, now = new Date()) => {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const open = items.filter(i => !i.done && i.kind !== "supplement");
  return open.find(i => toMinutes(i.time) >= minutes - 60) || open[open.length - 1] || null;
};

// Le scelte già registrate in settimana per un'opzione con frequenza consigliata.
// logs: meal_logs della settimana (escluso il pasto in corso). Ritorna i giorni in cui è stata scelta.
// L'opzione con l'avocado al posto dell'olio ("…2.2~avocado") conta come la sua originale.
const familyKey = key => String(key).split("~")[0];
export const timesChosen = (optionKey, logs) =>
  logs.filter(l => l.status === "done" && Object.values(l.choices || {}).some(v => typeof v === "string" && familyKey(v) === familyKey(optionKey))).map(l => l.day);

// Lunedì della settimana di una data ISO.
export const weekStart = iso => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Integratori del giorno divisi per il promemoria: da prendere adesso (orario passato o entro 30 minuti),
// più tardi e già presi. "late" = minuti di ritardo.
export function supplementReminders(items, now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  const sups = items.filter(i => i.kind === "supplement" && !i.workout);
  const due = [], later = [], taken = [];
  for (const s of sups) {
    if (s.done) taken.push(s);
    else if (toMinutes(s.time) <= minutes + 30) due.push({ ...s, late: Math.max(0, minutes - toMinutes(s.time)) });
    else later.push(s);
  }
  return { due, later, taken, total: sups.length };
}
