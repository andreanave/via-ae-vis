// «Chiedi ai dati» (Nave 21/12), la parte che calcola: prende la richiesta strutturata (askQuery.js), legge i dati con
// i permessi del coach e prepara la tabella. I numeri vengono sempre da qui, mai dall'IA.
import { AGGS, METRICS, spanDays } from "../../supabase/functions/_shared/askQuery.js";
import { addDays, dailyValue, groupEntries } from "./checkinMath.js";
import { bristolList } from "./checkinFields.js";
import { normalize } from "./exerciseCatalog.js";
import { mondayOf } from "./weekGrid.js";

const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fold = s => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/**
 * Nomi → sigle, prima che la domanda esca dall'app. athletes: [{ id, full_name, nickname }], groups: [{ id, name }].
 * Prova nome completo, poi nome, cognome e soprannome. Un nome che vale per due atleti si segnala in «ambiguous».
 */
export function aliasNames(question, athletes, groups = []) {
  const map = {};
  const names = new Map(); // testo → [sigle]
  const add = (text, code) => {
    const t = fold(text).trim();
    if (t.length < 2) return;
    const list = names.get(t) || [];
    if (!list.includes(code)) list.push(code);
    names.set(t, list);
  };
  athletes.forEach((a, i) => {
    const code = `A${i + 1}`;
    map[code] = a.id;
    add(a.full_name, code); add(a.nickname, code);
    for (const w of String(a.full_name || "").split(/\s+/)) if (w.length >= 3) add(w, code);
  });
  groups.forEach((g, i) => { map[`G${i + 1}`] = g.id; add(g.name, `G${i + 1}`); });
  const ambiguous = [];
  // fold non cambia la lunghezza solo se il testo è già composto: si lavora sulla versione senza accenti.
  let text = String(question || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  for (const [name, codes] of [...names].sort((a, b) => b[0].length - a[0].length)) {
    const re = new RegExp(`(?<![\\p{L}\\p{N}[])${esc(name)}(?![\\p{L}\\p{N}\\]])`, "giu");
    if (!re.test(text)) continue;
    re.lastIndex = 0;
    if (codes.length > 1) ambiguous.push({ name, codes });
    text = text.replace(re, codes.map(c => `[${c}]`).join(" "));
  }
  return { text, map, ambiguous };
}

// La domanda contiene solo nomi («[A1] e [A4]», «solo [G2]»): si rifà la ricerca di prima per loro. Altrimenti null.
export function onlyNames(text) {
  const codes = [...String(text).matchAll(/\[([AG]\d+)\]/g)].map(m => m[1]);
  const rest = String(text).replace(/\[[AG]\d+\]/g, " ").replace(/(?<!\p{L})(e|ed|solo|per|di|con|anche|invece|poi)(?!\p{L})/giu, " ").replace(/[\s,;.:?!&+/]+/g, "");
  if (!codes.length || rest) return null;
  const athletes = [...new Set(codes.filter(c => c[0] === "A"))], group = codes.find(c => c[0] === "G") || null;
  return { athletes: athletes.length ? athletes : "all", group: athletes.length ? null : group, filter: null, limit: null };
}

// Nel tempo, una colonna per atleta oltre 6 non si legge. Due soli periodi diventano un confronto con una riga per
// atleta, altrimenti si mostra il valore del periodo (22/12: prima la domanda veniva rifiutata).
export function readable(query, athletes) {
  if (query.by === "athlete" || athletes <= 6) return query;
  const span = buckets(query);
  return span.length === 2 ? { ...query, ...span[1], compare: span[0], by: "athlete" } : { ...query, by: "athlete" };
}

const PAGE = 1000;
// Tutte le righe, oltre il limite di 1000 di Supabase. build() deve restituire una query con un ordine stabile.
async function allRows(build) {
  const out = [];
  for (let from = 0; from < 60000; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data || []));
    if ((data || []).length < PAGE) return out;
  }
  // Mai un totale tagliato in silenzio.
  throw new Error("too_many_rows");
}

const TRAINING = m => METRICS[m].training;
const MEALS = ["meals_done", "meals_skipped", "meals_extra"];
const WORKOUT = ["workouts", "workouts_skipped", "last_workout_days"];
const isCheckin = m => m === "checkin_days" || m === "last_checkin_days" || (METRICS[m].kind === "day");

// «Giorni da»: per chi non ha niente nel periodo letto si cerca l'ultima volta in tutto lo storico, così chi è fermo da
// mesi mostra i giorni veri e «Mai» vuol dire proprio mai (Nave 24/12: prima era «Oltre 120» per entrambi).
async function lastBefore(supabase, table, columns, dayColumn, ids, have, before) {
  const seen = new Set(have.filter(r => r.status === "done").map(r => r.athlete_id));
  const found = await Promise.all(ids.filter(id => !seen.has(id)).map(async id => {
    const { data, error } = await supabase.from(table).select(columns).eq("athlete_id", id).eq("status", "done").lt(dayColumn, before).order(dayColumn, { ascending: false }).limit(1);
    if (error) throw error;
    return data || [];
  }));
  return found.flat();
}

/** Legge solo le tabelle che servono, per gli atleti e i giorni della richiesta. */
export async function loadFor(supabase, query, ids, today) {
  const since = query.metrics.some(m => METRICS[m].kind === "since");
  const starts = [query.from, query.compare?.from, since ? addDays(today, -120) : null].filter(Boolean).sort();
  const from = starts[0], to = since ? today : [query.to, query.compare?.to].filter(Boolean).sort().at(-1);
  const need = fn => query.metrics.some(fn);
  const [entries, workouts, meals] = await Promise.all([
    need(isCheckin) ? allRows(() => supabase.from("daily_entries").select("id, athlete_id, day, moment, values, status").in("athlete_id", ids).gte("day", from).lte("day", to).order("id")) : [],
    need(m => TRAINING(m) || WORKOUT.includes(m)) ? allRows(() => supabase.from("workout_logs").select("id, athlete_id, performed_on, status").in("athlete_id", ids).gte("performed_on", from).lte("performed_on", to).order("id")) : [],
    need(m => MEALS.includes(m)) ? allRows(() => supabase.from("meal_logs").select("id, athlete_id, day, item_key, status, offPlan:choices->@composto->offPlan").eq("kind", "meal").in("athlete_id", ids).gte("day", from).lte("day", to).order("id")) : [],
  ]);
  if (query.metrics.includes("last_checkin_days")) entries.push(...await lastBefore(supabase, "daily_entries", "id, athlete_id, day, moment, values, status", "day", ids, entries, from));
  if (query.metrics.includes("last_workout_days")) workouts.push(...await lastBefore(supabase, "workout_logs", "id, athlete_id, performed_on, status", "performed_on", ids, workouts, from));
  let sets = [];
  if (need(TRAINING)) {
    const done = workouts.filter(w => w.status === "done").map(w => w.id);
    for (let i = 0; i < done.length; i += 80) {
      const part = done.slice(i, i + 80);
      sets = sets.concat(await allRows(() => supabase.from("set_logs").select("id, workout_id, exercise_name, load, reps, timed, kind, done_at").in("workout_id", part).order("id")));
    }
  }
  return { entries, workouts, meals, sets };
}

const num = v => { const n = Number(v); return v === null || v === undefined || v === "" || !Number.isFinite(n) ? null : n; };
const matches = (name, wanted) => { const n = ` ${normalize(name)} `; return normalize(wanted).split(" ").filter(Boolean).every(w => n.includes(` ${w.length > 4 ? w.slice(0, -1) : w}`)); };

// Valori giorno per giorno di una voce: Map atleta → [{ day, value }] in ordine di data.
export function dailySeries(metric, query, data, catalog = []) {
  const out = new Map();
  const push = (id, day, value) => { if (!out.has(id)) out.set(id, new Map()); const m = out.get(id); m.set(day, [...(m.get(day) || []), value]); };
  if (isCheckin(metric)) {
    const byAthlete = new Map();
    for (const e of data.entries) { if (!byAthlete.has(e.athlete_id)) byAthlete.set(e.athlete_id, []); byAthlete.get(e.athlete_id).push(e); }
    for (const [id, rows] of byAthlete) {
      for (const [day, moments] of Object.entries(groupEntries(rows))) {
        if (metric === "checkin_days" || metric === "last_checkin_days") { if (Object.values(moments).some(m => m.status === "done")) push(id, day, 1); continue; }
        const v = dailyValue(moments, metric)?.v;
        if (metric === "bristol") { for (const b of bristolList(v)) push(id, day, b); continue; }
        const n = num(v);
        if (n !== null) push(id, day, n);
      }
    }
  } else if (WORKOUT.includes(metric)) {
    for (const w of data.workouts) if (w.status === (metric === "workouts_skipped" ? "skipped" : "done")) push(w.athlete_id, w.performed_on, 1);
  } else if (MEALS.includes(metric)) {
    for (const m of data.meals) {
      if (m.item_key === "giornata") continue; // nota sulle variazioni del giorno, non è un pasto
      const off = m.status === "done" && (Boolean(m.offPlan) || String(m.item_key).startsWith("extra:"));
      if (metric === "meals_extra" ? off : m.status === (metric === "meals_done" ? "done" : "skipped")) push(m.athlete_id, m.day, 1);
    }
  } else {
    const workout = new Map(data.workouts.map(w => [w.id, w]));
    const group = new Map(catalog.map(e => [normalize(e.name), e.muscle_group]));
    for (const s of data.sets) {
      const w = workout.get(s.workout_id);
      if (!w || !s.done_at || (s.kind || "work") !== "work") continue;
      if (query.exercise && !matches(s.exercise_name, query.exercise)) continue;
      if (query.muscle && group.get(normalize(s.exercise_name)) !== query.muscle) continue;
      const load = num(s.load), reps = num(s.reps);
      if (metric === "sets") push(w.athlete_id, w.performed_on, 1);
      else if (metric === "reps" && reps !== null && !s.timed) push(w.athlete_id, w.performed_on, reps);
      else if (metric === "volume" && reps !== null && load !== null && !s.timed) push(w.athlete_id, w.performed_on, load * reps);
      else if (metric === "max_load" && load !== null) push(w.athlete_id, w.performed_on, load);
    }
  }
  const { kind } = METRICS[metric];
  // Un valore per giorno: somma per i conteggi, massimo per i carichi. Le evacuazioni restano tutte, come nel Report.
  return new Map([...out].map(([id, days]) => [id, [...days].sort((a, b) => (a[0] < b[0] ? -1 : 1)).flatMap(([day, vals]) => (
    kind === "count" ? [{ day, value: vals.reduce((a, b) => a + b, 0) }] : kind === "peak" ? [{ day, value: Math.max(...vals) }] : vals.map(value => ({ day, value }))))]));
}

export const aggFor = (metric, agg) => {
  const { kind } = METRICS[metric];
  if (kind === "since") return null;
  // La somma di pesi o voti non vuol dire niente: resta la media (o il massimo per i carichi).
  if (agg && !(agg === "sum" && kind !== "count")) return agg;
  return kind === "count" ? "sum" : kind === "peak" ? "max" : "avg";
};

export function aggregate(points, metric, agg, days) {
  const kind = METRICS[metric].kind;
  const a = aggFor(metric, agg);
  if (!points.length) return kind === "count" && ["sum", "avg"].includes(a) ? 0 : null;
  const v = points.map(p => p.value);
  if (a === "sum") return v.reduce((x, y) => x + y, 0);
  // La media di un conteggio è a settimana (sedute, serie), non per i soli giorni in cui c'è qualcosa.
  if (a === "avg") return v.reduce((x, y) => x + y, 0) / (kind === "count" ? Math.max(1, days / 7) : v.length);
  if (a === "max") return Math.max(...v);
  if (a === "min") return Math.min(...v);
  if (a === "last") return v.at(-1);
  return points[0].day === points.at(-1).day ? null : v.at(-1) - v[0];
}

const within = (points, p) => points.filter(x => x.day >= p.from && x.day <= p.to);
const TEST = { "<": (a, b) => a < b, "<=": (a, b) => a <= b, ">": (a, b) => a > b, ">=": (a, b) => a >= b };
const dm = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
export const periodText = p => (p.from === p.to ? dm(p.from) : p.from.slice(0, 7) === p.to.slice(0, 7) ? `${Number(p.from.slice(8))}–${dm(p.to)}` : `${dm(p.from)} – ${dm(p.to)}`);

function buckets(query) {
  const out = [];
  let day = query.from;
  while (day <= query.to) {
    let end;
    if (query.by === "day") end = day;
    else if (query.by === "week") end = addDays(mondayOf(day), 6);
    else { const [y, m] = day.split("-").map(Number); end = `${day.slice(0, 7)}-${String(new Date(y, m, 0).getDate()).padStart(2, "0")}`; }
    if (end > query.to) end = query.to;
    out.push({ from: day, to: end });
    day = addDays(end, 1);
  }
  return out;
}

/**
 * Tabella pronta: { columns: [{ label, metric, change?, group? }], rows: [{ label, athleteId?, values }], empty }.
 * group: nome della voce sopra le sue tre colonne (prima, adesso, differenza) quando si confrontano due periodi.
 * athletes: [{ id, name }] già scelti; today serve per «giorni da».
 */
export function answer(query, athletes, data, { catalog = [], today }) {
  const series = Object.fromEntries(query.metrics.map(m => [m, dailySeries(m, query, data, catalog)]));
  const points = (m, id) => series[m].get(id) || [];
  const value = (m, id, p) => {
    if (METRICS[m].kind === "since") {
      const last = points(m, id).at(-1)?.day;
      return last ? spanDays({ from: last, to: today }) - 1 : null;
    }
    const agg = query.by !== "athlete" && query.agg === "change" ? null : query.agg;
    return aggregate(within(points(m, id), p), m, agg, spanDays(p));
  };
  const hasData = athletes.some(a => query.metrics.some(m => points(m, a.id).length));
  if (query.by !== "athlete") {
    // Nel tempo: più atleti = una colonna per atleta (prima voce), un atleta solo = una colonna per voce.
    const many = athletes.length > 1;
    const columns = many ? athletes.map(a => ({ label: a.name, metric: query.metrics[0], athleteId: a.id })) : query.metrics.map(m => ({ label: METRICS[m].label, metric: m, athleteId: athletes[0]?.id }));
    const span = buckets(query);
    return { columns, empty: !hasData, time: true,
      rows: span.map(p => ({ label: query.by === "month" ? new Date(`${p.from}T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" }) : periodText(p),
        values: columns.map(c => value(c.metric, c.athleteId, p)) })) };
  }
  const columns = query.metrics.flatMap(m => (query.compare && METRICS[m].kind !== "since"
    ? [{ label: periodText(query.compare), group: METRICS[m].label, metric: m }, { label: periodText(query), metric: m }, { label: "Differenza", metric: m, change: true }]
    : [{ label: METRICS[m].label, metric: m }]));
  let rows = athletes.map(a => ({
    label: a.name, athleteId: a.id,
    values: query.metrics.flatMap(m => {
      const now = value(m, a.id, query);
      if (!query.compare || METRICS[m].kind === "since") return [now];
      const before = value(m, a.id, query.compare);
      return [before, now, now === null || before === null ? null : now - before];
    }),
    main: value(query.metrics[0], a.id, query),
  }));
  const never = METRICS[query.metrics[0]].kind === "since";
  if (query.filter) rows = rows.filter(r => (r.main === null ? never && query.filter.op.startsWith(">") : TEST[query.filter.op](r.main, query.filter.value)));
  if (query.sort) {
    const key = r => (r.main === null ? (never ? Infinity : null) : r.main);
    rows.sort((a, b) => {
      const x = key(a), y = key(b);
      if (x === y) return 0;
      if (x === null) return 1;
      if (y === null) return -1;
      return query.sort === "desc" ? y - x : x - y;
    });
  }
  if (query.limit) rows = rows.slice(0, query.limit);
  return { columns, rows, empty: !hasData && !never };
}

export const formatValue = (v, col, query) => {
  const m = METRICS[col.metric];
  if (v === null || v === undefined) return m.kind === "since" ? "Mai" : "—";
  const agg = aggFor(col.metric, query.agg);
  const decimals = m.kind === "count" && agg === "avg" ? 1 : m.decimals;
  const signed = col.change || (agg === "change" && query.by === "athlete");
  const text = (Object.is(Number(v.toFixed(decimals)), -0) ? 0 : v).toLocaleString("it-IT", { minimumFractionDigits: 0, maximumFractionDigits: decimals });
  const unit = signed && m.unit === "/10" ? "" : m.unit;
  return `${signed && Number(v.toFixed(decimals)) > 0 ? "+" : ""}${text}${unit ? (unit.startsWith("/") ? unit : ` ${unit}`) : ""}`;
};

/** Come è stata capita la domanda, in una riga: il coach vede subito se l'IA ha frainteso. */
export function explain(query, athletes, total) {
  const m = query.metrics.map(k => {
    const agg = query.by !== "athlete" && query.agg === "change" ? null : query.agg;
    const a = aggFor(k, agg);
    return `${METRICS[k].label}${a ? ` (${AGGS[a]}${METRICS[k].kind === "count" && a === "avg" ? " a settimana" : ""})` : ""}`;
  }).join(", ");
  const who = athletes.length === total && total > 1 ? "tutti gli atleti" : athletes.length <= 3 ? athletes.map(a => a.name).join(", ") : `${athletes.length} atleti`;
  const since = query.metrics.every(k => METRICS[k].kind === "since");
  const when = since ? "" : query.compare ? `${periodText(query.compare)} e ${periodText(query)}` : periodText(query);
  return [m, query.exercise && `esercizio «${query.exercise}»`, query.muscle, who, when,
    query.filter && `${{ "<": "meno di", "<=": "al massimo", ">": "più di", ">=": "almeno" }[query.filter.op]} ${query.filter.value.toLocaleString("it-IT")}`].filter(Boolean).join(" · ");
}
