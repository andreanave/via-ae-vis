// «Chiedi» dell'atleta (Nave 22/12), la parte che risponde: prende la richiesta capita dall'IA (_shared/askMe.js) e
// prepara la risposta con piano, diario, scheda e registro. Sola lettura, nessuna rete: i dati arrivano già letti.
// Una risposta è { how, text?, rows?: [{ label, value?, sub?, to?, head?, total?, share? }], links?: [{ to, label }], coach? }.
import { repsUnit } from "./timedSets.js";
import { METRICS } from "../../supabase/functions/_shared/askQuery.js";
import { formatValue, periodText } from "./askData.js";
import { addDays } from "./checkinMath.js";
import { buildDay, composedOf, eatenTotals, effectiveMeal, mealSummary } from "./dayPlan.js";
import { exerciseHistory, exerciseList } from "./exerciseHistory.js";
import { formatQty } from "./fiber/planDay.js";
import { mainOptions, ownComponents } from "./fiber/tidyPlan.js";
import { formatDay } from "./format.js";
import { groupTitle } from "./mealChecklist.js";
import { fold, searchPlan } from "./planSearch.js";
import { exerciseSummary } from "./programEdit.js";
import { swapGrams } from "./substitution.js";
import { planForDay, previousNote, trainingOn, upcomingDays } from "./trainingRotation.js";

const SMALL = new Set(["di", "al", "allo", "alla", "con", "il", "la", "lo", "le", "gli", "in", "da", "del", "della", "e", "un", "una"]);
// Parole senza l'ultima lettera, così «mela» trova «mele» e «uovo» trova «uova», ma non «melanzane».
const stem = w => (w.length > 3 ? w.slice(0, -1) : w);
const wordsOf = text => fold(text).split(/[^a-z0-9]+/).filter(w => w && !SMALL.has(w));
export const nameMatches = (name, query) => {
  const words = wordsOf(query), have = wordsOf(name);
  return words.length > 0 && words.every(q => have.some(w => stem(w) === stem(q) || (q.length >= 5 && w.startsWith(stem(q)))));
};

const n0 = v => Math.round(v || 0).toLocaleString("it-IT");
const kg = v => `${Number(v).toLocaleString("it-IT", { maximumFractionDigits: 2 })} kg`;
export const macroText = m => (m ? `${n0(m.kcal)} kcal · C ${n0(m.carbs)} · P ${n0(m.protein)} · G ${n0(m.fat)}` : "");
export const dayName = (day, today) => (day === today ? "oggi" : day === addDays(today, 1) ? "domani" : day === addDays(today, -1) ? "ieri" : formatDay(day));
const cap = s => s && s[0].toUpperCase() + s.slice(1);
/** Righe sotto un titoletto, solo se ce ne sono. */
export const titled = (label, rows) => (rows.length ? [{ label, head: true }, ...rows] : []);
// Un alimento solo: nome a sinistra e quantità a destra, come nelle altre righe. Più alimenti insieme restano in una frase.
const optionLabel = o => (o.components.length === 1 ? { label: o.components[0].name, value: formatQty(o.components[0]) } : { label: o.components.map(c => `${c.name} ${formatQty(c)}`.trim()).join(" + ") });
const NO_PLAN = { text: "Non hai ancora un piano alimentare attivo." };
const NO_PROGRAM = { text: "Non hai ancora una scheda di allenamento attiva." };

/** La giornata chiesta, con le stesse regole di Oggi. ctx: { plan, times, training, today, now }, logs del giorno. */
export function dayFor(ctx, day, logs = []) {
  const { training, today } = ctx;
  const now = day === today ? ctx.now || new Date() : new Date(`${day}T${day < today ? "23:59" : "00:00"}:00`);
  const p = training?.program ? (day <= today
    ? planForDay({ day, program: training.program, sessions: training.program.sessions, logs: training.workouts, overrides: training.overrides || [] })
    : { kind: trainingOn(day, training) ? "training" : "rest" }) : null;
  return buildDay({ content: ctx.plan?.content || null, date: new Date(`${day}T12:00:00`), now, times: ctx.times || {}, logs,
    training: p ? { kind: p.kind, label: "Allenamento" } : null, overrides: training?.overrides || [] });
}

const mealRows = (content, item, log) => {
  const meal = effectiveMeal(content, item.meal, log?.choices);
  if (item.skipped) return [{ label: "Segnato come saltato" }];
  // Pasto cambiato dall'atleta: si legge quello che ha registrato, in una riga.
  if (composedOf(log?.choices) || Object.values(log?.choices || {}).some(v => v && typeof v === "object")) return [{ label: mealSummary(meal, log.choices) }];
  return meal.groups.map(g => {
    const chosen = g.options.find(o => o.key === log?.choices?.[g.key]) || g.options[0];
    const words = o => o.components.map(c => `${c.name} ${formatQty(c)}`.trim()).join(" + ");
    const others = mainOptions(g).filter(o => o.key !== (chosen.variantOf || chosen.key));
    return { ...optionLabel(chosen), sub: others.length ? `oppure ${others.slice(0, 3).map(words).join(", ")}${others.length > 3 ? ` e altre ${others.length - 3}` : ""}` : "" };
  });
};

export function answerMeal(q, ctx, logs, tomorrowLogs = []) {
  const content = ctx.plan?.content;
  if (!content) return NO_PLAN;
  const d = dayFor(ctx, q.day, logs);
  const meals = d.items.filter(i => i.kind === "meal");
  const when = dayName(q.day, ctx.today);
  if (!q.meal) {
    return { how: `Pasti di ${when}`, rows: [...meals, ...d.extras].map(m => ({ label: m.title, value: m.time, sub: [m.skipped ? "Saltato" : m.detail, macroText(m.macros)].filter(Boolean).join(" · "), to: q.day === ctx.today ? m.to : null })),
      links: [{ to: "/alimentazione", label: "Il tuo piano" }] };
  }
  let found;
  if (/^(next|prossim)/i.test(q.meal)) {
    const next = meals.find(m => !m.done && !m.skipped);
    if (!next && q.day === ctx.today) return { ...answerMeal({ day: addDays(q.day, 1), meal: "next" }, ctx, tomorrowLogs), text: "Per oggi i pasti sono finiti. Il prossimo è domani." };
    found = next ? [next] : [];
  } else {
    found = meals.filter(m => nameMatches(m.title, q.meal));
    if (!found.length && /merend|spuntin/i.test(q.meal)) found = meals.filter(m => /merend|spuntin/i.test(m.title));
  }
  if (!found.length) return { how: `Pasti di ${when}`, text: `Non trovo «${q.meal}» tra i pasti di ${when}. Ci sono: ${meals.map(m => m.title).join(", ") || "nessuno"}.` };
  return { how: found.map(m => `${m.title} di ${when}, ${m.time}`).join(" · "),
    rows: found.flatMap(m => [...(found.length > 1 ? [{ label: m.title, value: m.time, head: true }] : []),
      ...mealRows(content, m, logs.find(l => l.kind === "meal" && l.item_key === m.meal.key)), ...(m.macros ? [{ label: "Totale", value: macroText(m.macros), total: true }] : [])]),
    links: q.day === ctx.today ? found.slice(0, 1).map(m => ({ to: m.to, label: `Apri ${m.title.toLowerCase()}` })) : [{ to: "/alimentazione", label: "Il tuo piano" }] };
}

const TOTALS = [["kcal", "Calorie", "kcal"], ["carbs", "Carboidrati", "g"], ["protein", "Proteine", "g"], ["fat", "Grassi", "g"]];
export function answerTotals(q, ctx, logs) {
  if (!ctx.plan?.content) return NO_PLAN;
  const d = dayFor(ctx, q.day, logs);
  const printed = d.items.filter(i => i.kind === "meal").map(i => i.meal.printed || {});
  const planned = k => printed.reduce((s, p) => s + (Number(p[k]) || 0), 0);
  const when = dayName(q.day, ctx.today);
  const links = [{ to: "/alimentazione", label: "Il tuo piano" }];
  if (q.day > ctx.today) return { how: `Valori del piano, ${when}`, rows: TOTALS.map(([k, label, u]) => ({ label, value: `${n0(planned(k))} ${u}` })), links };
  const e = eatenTotals(d.items, d.extras);
  return { how: `Mangiato ${when} e valori del piano`,
    rows: TOTALS.map(([k, label, u]) => {
      const left = Math.round(planned(k)) - Math.round(e[k]);
      return { label, value: `${n0(e[k])} su ${n0(planned(k))} ${u}`, share: planned(k) ? e[k] / planned(k) : 0, sub: q.day === ctx.today ? (left > 0 ? `ne restano ${n0(left)}` : left < 0 ? `${n0(-left)} oltre il piano` : "completo") : "" };
    }),
    text: e.assumed ? "I pasti di cui è passato l'orario contano come fatti anche se non li hai segnati." : "", links };
}

export function answerSupplements(q, ctx, logs) {
  if (!ctx.plan?.content) return NO_PLAN;
  const list = dayFor(ctx, q.day, logs).items.filter(i => i.kind === "supplement");
  const when = dayName(q.day, ctx.today);
  if (!list.length) return { how: `Integratori di ${when}`, text: `Il piano non prevede integratori per ${when}.` };
  return { how: `Integratori di ${when}`, rows: list.map(i => ({ label: i.title, value: i.time, sub: [i.detail, q.day === ctx.today && i.done ? "già preso" : ""].filter(Boolean).join(" · ") })) };
}

// Cosa manca oggi: day è la giornata già pronta di Oggi (useAthleteDay), check-in compresi.
export function answerTodo(day, checkin) {
  const open = (day?.items || []).filter(i => !i.done && !i.skipped);
  const late = checkin?.yesterdayEvening?.enabled && !checkin.yesterdayEvening.done;
  const rows = [...(late ? [{ label: "Fine giornata di ieri", sub: "Non ancora inviata", to: "/report" }] : []),
    ...open.map(i => ({ label: i.title, value: i.time, sub: i.kind === "meal" ? i.detail : i.kind === "supplement" ? i.moment : "", to: i.to || null }))];
  return rows.length ? { how: "Da fare oggi", rows } : { how: "Da fare oggi", text: "Per oggi hai fatto tutto." };
}

// ---------------------------------------------------------------- Allenamento
const sessionRows = s => (s.exercises || []).map(e => ({ label: e.name, sub: exerciseSummary(e) }));
/** groups: Map id esercizio → gruppo muscolare, per «quando alleno i dorsali?». */
export function answerTraining(q, ctx, groups = new Map()) {
  const t = ctx.training, program = t?.program;
  if (!program?.sessions?.length) return NO_PROGRAM;
  const base = { program, sessions: program.sessions, logs: t.workouts || [], overrides: t.overrides || [] };
  const links = [{ to: "/allenamento", label: "Allenamento" }];
  const show = (s, day, text = "") => ({ how: `${s.name || "Seduta"} · ${dayName(day, ctx.today)}`, text, rows: sessionRows(s), links });
  const next = upcomingDays({ from: ctx.today, days: 21, ...base }).filter(d => d.kind === "training" && d.session);
  if (q.muscle) {
    const has = s => (s.exercises || []).filter(e => groups.get(e.exercise_id) === q.muscle);
    const days = next.filter(d => (!q.day || d.day >= q.day) && has(d.session).length).slice(0, 3);
    return days.length ? { how: `${q.muscle}: prossime sedute`, rows: days.map(d => ({ label: `${cap(dayName(d.day, ctx.today))} · ${d.session.name}`, sub: has(d.session).map(e => e.name).join(", ") })), links }
      : { how: q.muscle, text: `Nella tua scheda non trovo esercizi per ${q.muscle.toLowerCase()}.`, links };
  }
  const day = q.day;
  const after = next.find(d => d.day > (day || ctx.today));
  const then = after ? ` La prossima è ${after.session.name}, ${dayName(after.day, ctx.today)}.` : "";
  if (!day) return next.length ? show(next[0].session, next[0].day) : { text: "Non trovo sedute nei prossimi giorni.", links };
  if (day > ctx.today) {
    const d = next.find(x => x.day === day);
    return d ? show(d.session, day) : { how: cap(dayName(day, ctx.today)), text: `Riposo.${then}`, links };
  }
  const p = planForDay({ day, ...base });
  if (day === ctx.today && (p.kind === "training" || p.kind === "resume") && p.session) return show(p.session, day, p.kind === "resume" ? "Seduta in corso." : "");
  if (p.kind === "done") {
    return { how: cap(dayName(day, ctx.today)), text: `Hai fatto ${p.workouts.map(w => w.session_name).join(" e ")}.${day === ctx.today ? then : ""}`,
      links: [{ to: `/allenamento/registro/${p.workout.id}`, label: "Apri la seduta" }] };
  }
  const nothing = day === ctx.today ? (p.kind === "skipped" ? "Seduta saltata." : "Riposo.") : p.kind === "skipped" ? "Seduta saltata." : "Nessuna seduta registrata.";
  return { how: cap(dayName(day, ctx.today)), text: nothing + (day === ctx.today ? then : ""), links };
}

const setText = s => [s.load ? kg(s.load) : "", s.reps ? `× ${repsUnit(s)}` : ""].filter(Boolean).join(" ");
// Serie uguali di fila insieme: «24 kg × 8, 22 kg × 10 (2 serie)».
const setsText = sets => sets.map(setText).reduce((out, t) => {
  if (out.at(-1)?.t === t) out.at(-1).n += 1; else out.push({ t, n: 1 });
  return out;
}, []).map(({ t, n }) => (n > 1 ? `${t} (${n} serie)` : t)).join(", ");
export function answerExercise(q, ctx) {
  const t = ctx.training || {};
  const workouts = t.workouts || [], sets = t.sets || [];
  const planned = (t.program?.sessions || []).flatMap(s => s.exercises.map(e => ({ ...e, session: s.name })));
  const names = [];
  // Prima gli esercizi fatti di recente, poi quelli in scheda non ancora fatti.
  for (const n of [...exerciseList(workouts, sets).map(e => e.name), ...planned.map(e => e.name)]) {
    if (nameMatches(n, q.exercise) && !names.some(x => fold(x) === fold(n))) names.push(n);
  }
  const links = [{ to: "/allenamento/storico?vista=esercizi", label: "I miei esercizi" }];
  if (!names.length) return { how: q.exercise, text: "Non trovo questo esercizio nella scheda né nelle tue sedute.", links };
  const name = names.find(n => fold(n) === fold(q.exercise)) || names[0];
  const h = exerciseHistory(workouts, sets, name);
  const last = h.sessions.at(-1), { load, e1rm } = h.records;
  const now = planned.find(e => fold(e.name) === fold(name));
  const note = previousNote({ exercise: now || { id: null, name }, workouts, sets });
  const rows = [
    last && { label: "Ultima volta", value: formatDay(last.day), sub: setsText(last.sets) },
    load?.top.load ? { label: "Carico più alto", value: setText(load.top), sub: formatDay(load.day) } : null,
    e1rm ? { label: "Massimale stimato", value: kg(e1rm.e1rm), sub: formatDay(e1rm.day) } : null,
    now && { label: `In scheda (${now.session})`, sub: exerciseSummary(now) },
    note && { label: `La tua nota del ${formatDay(note.day)}`, sub: note.text },
  ].filter(Boolean);
  const others = names.filter(n => n !== name);
  return { how: name, rows, links,
    text: [last ? "" : "Non l'hai ancora registrato.", workouts.length >= 60 ? "Conta le ultime 60 sedute." : "",
      others.length ? `Trovo anche: ${others.slice(0, 3).join(", ")}.` : ""].filter(Boolean).join(" ") };
}

// ---------------------------------------------------------------- Alimenti
/** Dove sta un alimento nel piano, a partire dal tipo di giorno di oggi: { meal, group, component, title, grams } oppure null. */
export function findInPlan(content, dayType, { food, meal = null }) {
  const days = [dayType, ...(content?.dayTypes || []).filter(d => d !== dayType)].filter(Boolean);
  const hits = [];
  for (const d of days) for (const m of d.meals || []) for (const g of m.groups || []) for (const o of g.options || []) for (const c of ownComponents(o)) {
    if (!nameMatches(c.name, food)) continue;
    const single = o.components.length === 1;
    hits.push({ meal: m, group: g, option: o, component: c, grams: swapGrams(c), title: groupTitle(single ? g : { options: [{ components: [c] }] }) });
  }
  const inMeal = meal ? hits.filter(h => nameMatches(h.meal.name, meal)) : [];
  const list = inMeal.length ? inMeal : hits;
  return list.find(h => h.grams) || list[0] || null;
}
// Le alternative già scritte nel piano per quello stesso gruppo («oppure»).
export const planAlternatives = hit => mainOptions(hit.group).filter(o => o.key !== (hit.option.variantOf || hit.option.key))
  .map(optionLabel);

export function foodRows(food, grams) {
  const v = k => (food[k] === null || food[k] === undefined ? null : (Number(food[k]) * grams) / 100);
  const g = x => (x === null ? "—" : `${x.toLocaleString("it-IT", { maximumFractionDigits: 1 })} g`);
  return [{ label: "Calorie", value: `${n0(v("kcal"))} kcal` }, { label: "Carboidrati", value: g(v("carbs_g")) }, { label: "Proteine", value: g(v("protein_g")) }, { label: "Grassi", value: g(v("fat_g")) }];
}
export const inPlanRows = (content, food) => searchPlan(content, wordsOf(food).map(stem).join(" "), 60)
  .filter(r => nameMatches(r.name, food)).slice(0, 6)
  .map(r => ({ label: `${r.mealName}: ${r.name}`, value: r.qty, sub: [r.alt ? "alternativa" : "", content.dayTypes.length > 1 ? `giorni ${r.days.join(", ")}` : ""].filter(Boolean).join(" · ") }));

// ---------------------------------------------------------------- Dati propri
// Un atleta solo e nessun andamento: una riga per voce, con il periodo prima e la differenza se li confronta.
export function ownRows(query, result) {
  const values = result.rows[0]?.values || [];
  let i = 0;
  return query.metrics.map(m => {
    const f = (v, change = false) => formatValue(v, { metric: m, change }, query);
    if (!query.compare || METRICS[m].kind === "since") return { label: METRICS[m].label, value: f(values[i++]) };
    const [before, now, diff] = values.slice(i, i + 3);
    i += 3;
    return { label: METRICS[m].label, value: f(now), sub: `${periodText(query.compare)}: ${f(before)}${diff === null ? "" : ` · differenza ${f(diff, true)}`}` };
  });
}
