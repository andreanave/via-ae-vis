// Riepilogo di fine anno (Nave 14/12, modello Rep Count): allenamenti, chili, esercizi, migliori alzate, giorni,
// orario preferito, e anche dieta, diario e peso. Qui solo i conti e i testi delle pagine, senza React né disegno.
// Una pagina esce solo se ha qualcosa da premiare: chi non ha un dato, o un dato che non va bene, non la vede.
import { addDays } from "./checkinMath.js";
import { weeksInARow } from "./monthReport.js";
import { setVolume } from "./timedSets.js";
import { isExtraKey, offPlanOf } from "./offPlan.js";

const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
const DAYS = ["di domenica", "di lunedì", "di martedì", "di mercoledì", "di giovedì", "di venerdì", "di sabato"];
export const fmtInt = n => Math.round(n).toLocaleString("it-IT", { useGrouping: "always" });
const fmtKg = n => n.toLocaleString("it-IT", { maximumFractionDigits: 2, useGrouping: "always" });
const plural = (n, one, many) => `${fmtInt(n)} ${n === 1 ? one : many}`;
export const hoursText = min => (min < 60 ? `${min} min` : `${fmtInt(Math.floor(min / 60))} h${min % 60 ? ` ${min % 60} min` : ""}`);
// "l'8 dicembre", "il 7 dicembre"; con from "dall'8", "dal 7".
const dayName = (iso, from = false) => {
  const d = Number(iso.slice(8)), elided = d === 8 || d === 11;
  return `${from ? (elided ? "dall'" : "dal ") : elided ? "l'" : "il "}${d === 1 ? "1°" : d} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
};

// Anno da mostrare: a gennaio quello appena finito, poi quello in corso.
export const recapYearFor = today => (today.slice(5, 7) === "01" ? Number(today.slice(0, 4)) - 1 : Number(today.slice(0, 4)));
// Invito nella schermata Oggi: dal 26 dicembre al 15 gennaio. Fuori da questi giorni null.
export const bannerYear = today => {
  const md = today.slice(5), y = Number(today.slice(0, 4));
  return md >= "12-26" ? y : md <= "01-15" ? y - 1 : null;
};

// Striscia più lunga di giorni consecutivi.
export function longestRun(days) {
  let best = 0, run = 0, prev = null;
  for (const d of [...new Set(days)].sort()) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run); prev = d;
  }
  return best;
}
function longestWeeks(workouts) {
  return Math.max(0, ...workouts.map(w => weeksInARow(workouts, w.performed_on)));
}

const num = (e, key) => {
  const v = e.values?.[key]?.v;
  return v === "" || v === null || v === undefined || Array.isArray(v) || !Number.isFinite(Number(v)) ? null : Number(v);
};
const mean = l => l.reduce((a, b) => a + b, 0) / l.length;
const top = map => [...map.entries()].sort((a, b) => b[1] - a[1])[0];
const HIGH = 8; // aderenza da 8 a 10 = giorno rispettato

export function yearRecap({ year, workouts = [], sets = [], entries = [], meals = [], goal = "" }) {
  const inYear = d => String(d || "").startsWith(String(year));
  const done = workouts.filter(w => w.status === "done" && inYear(w.performed_on)).sort((a, b) => a.performed_on.localeCompare(b.performed_on));
  const dayOf = new Map(done.map(w => [w.id, w.performed_on]));
  const work = sets.filter(s => dayOf.has(s.workout_id) && s.done_at && !s.deleted && (s.kind || "work") === "work");
  const minutes = done.reduce((t, w) => t + (w.started_at && w.finished_at ? Math.max(0, Math.round((new Date(w.finished_at) - new Date(w.started_at)) / 60000)) : 0), 0);

  const monthly = Array.from({ length: 12 }, () => ({ workouts: 0, volume: 0 }));
  const monthOf = d => monthly[Number(d.slice(5, 7)) - 1];
  for (const w of done) monthOf(w.performed_on).workouts++;
  const byName = new Map();
  for (const s of work) {
    const day = dayOf.get(s.workout_id);
    monthOf(day).volume += setVolume(s);
    const name = (s.exercise_name || "").trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, { name, sets: 0, ids: new Set(), best: null, first: null });
    const x = byName.get(key);
    x.sets++; x.ids.add(s.workout_id);
    const load = Number(s.load) || 0, reps = Number(s.reps) || 0;
    if (!load) continue;
    if (!x.best || load > x.best.load || (load === x.best.load && reps > x.best.reps)) x.best = { load, reps, ...(s.timed && { timed: true }) };
    if (!x.first || day < x.first.day || (day === x.first.day && load > x.first.load)) x.first = { day, load };
  }
  const exercises = [...byName.values()].map(x => ({ name: x.name, sets: x.sets, workouts: x.ids.size, best: x.best,
    gain: x.best && x.ids.size > 1 ? Math.round((x.best.load - x.first.load) * 100) / 100 : 0 }));

  // Orario: l'ora d'inizio delle sedute, in fasce e ora per ora.
  const hours = Array(24).fill(0), week = new Map();
  for (const w of done) {
    if (w.started_at) hours[new Date(w.started_at).getHours()]++;
    const d = new Date(`${w.performed_on}T12:00:00`).getDay();
    week.set(d, (week.get(d) || 0) + 1);
  }

  // Diario: giorni con almeno una voce compilata.
  const mine = entries.filter(e => inYear(e.day)).sort((a, b) => a.day.localeCompare(b.day));
  const filled = [...new Set(mine.filter(e => Object.values(e.values || {}).some(c => c && c.v !== undefined && c.v !== null && c.v !== "")).map(e => e.day))];
  const values = key => mine.map(e => ({ day: e.day, v: num(e, key) })).filter(x => x.v !== null);
  const sleep = values("sleep_hours").map(x => x.v);
  const adherence = new Map(values("diet_adherence").map(x => [x.day, x.v]));
  const good = [...adherence].filter(([, v]) => v >= HIGH).map(([d]) => d);
  const logged = meals.filter(m => inYear(m.day) && m.kind === "meal" && m.item_key !== "giornata");
  const offPlan = logged.filter(m => isExtraKey(m.item_key) || offPlanOf(m.choices)).length;

  // Peso: media delle prime tre e delle ultime tre pesate, a distanza di almeno quattro settimane.
  const weights = values("weight");
  const span = weights.length >= 6 && weights.at(-1).day >= addDays(weights[0].day, 28);
  const from = span ? mean(weights.slice(0, 3).map(x => x.v)) : null, to = span ? mean(weights.slice(-3).map(x => x.v)) : null;

  return {
    year, goal,
    trainedDays: [...new Set(done.map(w => w.performed_on))],
    filled,
    firstDay: [done[0]?.performed_on, mine[0]?.day].filter(Boolean).sort()[0] || null,
    training: { count: done.length, minutes, sets: work.length, volume: Math.round(work.reduce((t, s) => t + setVolume(s), 0)), weeks: longestWeeks(done), monthly },
    exercises, hours, weekday: top(week) || null,
    food: { answered: adherence.size, good: good.length, run: longestRun(good), done: logged.filter(m => m.status === "done" && !isExtraKey(m.item_key)).length, offPlan },
    diary: { days: filled.length, run: longestRun(filled), steps: values("steps").reduce((t, x) => t + x.v, 0), sleep: sleep.length >= 7 ? mean(sleep) : null },
    weight: span ? { from, to, diff: Math.round((to - from) * 10) / 10, points: weights } : null,
  };
}

// La pagina del peso c'è solo se è una buona notizia rispetto all'obiettivo scritto nell'anamnesi.
export function weightNews(weight, goal) {
  if (!weight) return null;
  const { diff } = weight;
  // Le risposte del questionario le può riscrivere il coach: guardo le parole, non la frase esatta.
  if (/perdere|dimagr|grass/i.test(goal)) return diff <= -0.5 ? "Verso il tuo obiettivo: perdere grasso." : null;
  if (/massa/i.test(goal)) return diff >= 0.5 ? "Verso il tuo obiettivo: aumentare la massa muscolare." : null;
  return Math.abs(diff) < 0.5 ? "Peso stabile, dall'inizio alla fine." : null;
}

const BANDS = [[5, 10, "La mattina"], [10, 14, "A metà giornata"], [14, 18, "Il pomeriggio"], [18, 24, "La sera"], [0, 5, "La notte"]];

// Linea del peso leggibile: al massimo 24 punti, ognuno la media di pesate vicine.
const smooth = list => {
  const n = Math.min(24, Math.ceil(list.length / 3));
  return Array.from({ length: n }, (_, i) => mean(list.slice(Math.floor((i * list.length) / n), Math.floor(((i + 1) * list.length) / n))));
};

// Le pagine da sfogliare, in ordine. Ogni pagina è fatta di testi e, se serve, di un disegno (viz).
export function recapPages(r, { name = "" } = {}) {
  const t = r.training, pages = [];
  const add = p => pages.push(p);
  const trained = t.count > 0;
  if (!trained && !r.filled.length && !r.food.done) return pages;

  add({ id: "copertina", viz: { type: "year", days: trained ? r.trainedDays : r.filled, center: String(r.year) },
    title: name ? `Il tuo anno, ${name}` : "Il tuo anno",
    note: `Ogni tacca è un giorno. Quelle lunghe sono ${trained ? "i tuoi allenamenti" : "i giorni di diario"}${r.firstDay && r.firstDay.slice(5) > "01-31" ? `, ${dayName(r.firstDay, true)} in poi` : ""}.` });

  if (trained) {
    add({ id: "allenamenti", kicker: "Hai fatto", hero: fmtInt(t.count), unit: t.count === 1 ? "allenamento" : "allenamenti",
      facts: [t.minutes > 0 && [hoursText(t.minutes), "di allenamento"], t.sets > 0 && [fmtInt(t.sets), "serie fatte"], t.weeks > 1 && [fmtInt(t.weeks), "settimane di fila"]].filter(Boolean) });
    if (t.volume > 0) {
      const active = t.monthly.map((m, i) => ({ label: MONTHS[i].slice(0, 3), value: m.volume })).filter((_, i) => t.monthly[i].workouts > 0);
      add({ id: "chili", kicker: "Hai sollevato", hero: fmtInt(t.volume), unit: "chili",
        note: t.volume >= 2000 ? `Come ${fmtInt(t.volume / 1000)} utilitarie, una sopra l'altra.` : null,
        viz: active.length > 1 ? { type: "bars", bars: active } : null });
    }
    const best = t.monthly.map((m, i) => ({ i, n: m.workouts })).sort((a, b) => b.n - a.n)[0];
    const months = t.monthly.map((m, i) => ({ i, on: m.workouts > 0 })).filter(m => m.on).map(m => m.i);
    add({ id: "giorni", kicker: "I tuoi giorni", viz: { type: "months", year: r.year, from: months[0], to: months.at(-1), names: MONTHS, days: r.trainedDays },
      note: months.length > 1 ? `Il mese più pieno è stato ${MONTHS[best.i]}, con ${plural(best.n, "allenamento", "allenamenti")}.` : `${plural(r.trainedDays.length, "giorno", "giorni")} di allenamento a ${MONTHS[months[0]]}.` });
    const most = [...r.exercises].sort((a, b) => b.workouts - a.workouts || b.sets - a.sets).slice(0, 5);
    if (most.length > 1) add({ id: "esercizi", kicker: "Gli esercizi che hai fatto di più",
      list: most.map(x => ({ label: x.name, value: fmtInt(x.sets), sub: `serie, in ${plural(x.workouts, "seduta", "sedute")}`, share: x.sets / Math.max(...most.map(y => y.sets)) })) });
    const lifts = r.exercises.filter(x => x.best).sort((a, b) => b.best.load - a.best.load).slice(0, 5);
    if (lifts.length) add({ id: "alzate", kicker: "Le tue migliori alzate",
      list: lifts.map(x => ({ label: x.name, value: `${fmtKg(x.best.load)} kg`, sub: [x.best.reps ? `per ${x.best.timed ? plural(x.best.reps, "secondo", "secondi") : plural(x.best.reps, "ripetizione", "ripetizioni")}` : "", x.gain > 0 ? `${fmtKg(x.gain)} kg in più dell'inizio` : ""].filter(Boolean).join(", ") })) });
    const timed = r.hours.reduce((a, b) => a + b, 0);
    if (timed >= 5) {
      const band = BANDS.map(([a, b, label]) => [label, r.hours.slice(a, b).reduce((x, y) => x + y, 0)]).sort((a, b) => b[1] - a[1])[0];
      add({ id: "orario", kicker: "Il tuo momento", words: band[0], viz: { type: "hours", hours: r.hours },
        note: `${plural(band[1], "allenamento", "allenamenti")} su ${fmtInt(timed)}${r.weekday && r.weekday[1] > 1 ? `, soprattutto ${DAYS[r.weekday[0]]}` : ""}.` });
    }
  }

  const f = r.food;
  if (f.answered >= 5 && f.good >= 3) {
    const share = Math.round((f.good / f.answered) * 100);
    add({ id: "dieta", kicker: "Hai seguito il piano per", hero: fmtInt(f.good), unit: "giorni",
      note: "Giorni con aderenza da 8 a 10.",
      facts: [share >= 60 && [`${share}%`, "dei giorni segnati"], f.run > 1 && [fmtInt(f.run), "giorni di fila"],
        f.answered >= 14 && f.done > 0 && f.offPlan === 0 ? ["0", "pasti fuori piano"] : f.done > 0 && [fmtInt(f.done), f.done === 1 ? "pasto segnato" : "pasti segnati"]].filter(Boolean) });
  } else if (f.done >= 20) {
    add({ id: "dieta", kicker: "A tavola hai segnato", hero: fmtInt(f.done), unit: "pasti", facts: [] });
  }

  const news = weightNews(r.weight, r.goal);
  if (news) {
    const w = r.weight, one = n => n.toLocaleString("it-IT", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const stable = Math.abs(w.diff) < 0.5;
    add({ id: "peso", private: true, kicker: "Il tuo peso", hero: stable ? one(w.to) : `${w.diff > 0 ? "+" : "−"}${one(Math.abs(w.diff))}`, unit: "chili",
      note: stable ? news : `Da ${one(w.from)} a ${one(w.to)} kg. ${news}`, viz: { type: "line", points: smooth(w.points.map(p => p.v)) } });
  }

  const d = r.diary;
  if (d.days >= 5) add({ id: "diario", kicker: "Hai compilato il diario per", hero: fmtInt(d.days), unit: "giorni",
    facts: [d.run > 1 && [fmtInt(d.run), "giorni di fila"], d.steps > 0 && [fmtInt(d.steps), "passi segnati"], d.sleep && [hoursText(Math.round(d.sleep * 4) * 15), "di sonno a notte"]].filter(Boolean) });

  // Chiusura: tutto in un'immagine sola, senza il peso (è quella che si condivide di più).
  const grid = [trained && [fmtInt(t.count), t.count === 1 ? "allenamento" : "allenamenti"], t.volume > 0 && [fmtInt(t.volume), "kg sollevati"], t.minutes > 0 && [hoursText(t.minutes), "di allenamento"],
    t.sets > 0 && [fmtInt(t.sets), "serie"], f.good >= 3 && f.answered >= 5 && [fmtInt(f.good), "giorni nel piano"], d.days >= 5 && [fmtInt(d.days), "giorni di diario"]].filter(Boolean);
  if (grid.length > 1) add({ id: "insieme", kicker: `Il mio ${r.year}`, facts: grid, viz: { type: "year", days: trained ? r.trainedDays : r.filled, center: "" }, summary: true });
  return pages;
}

// La stessa pagina a parole, per chi usa VoiceOver o TalkBack.
export const pageText = p => [p.title, p.kicker, p.words, [p.hero, p.unit].filter(Boolean).join(" "), ...(p.facts || []).map(f => f.join(" ")),
  ...(p.list || []).map(x => `${x.label}: ${x.value}${x.sub ? ` ${x.sub}` : ""}`), p.note]
  .filter(Boolean).map(s => String(s).replace(/[.,]$/, "")).join(". ");
