// Esportazioni (Nave 11/12): «Esporta i tuoi dati» per l'atleta (GDPR, art. 15 e 20) e fogli Excel
// di sedute, serie, schede, check-in e piani per coach e atleta. Tutto si legge con le stesse regole
// di accesso dell'app (RLS): ognuno esporta solo quello che può già vedere, nel suo telefono o PC,
// senza passare da servizi esterni.
import { supabase } from "./supabase.js";
import { BRISTOL_NONE, FIELD_BY_KEY, MOMENT_LABELS, bristolList, formatClock, normalizeConfig, registerCustom } from "./checkinFields.js";
import { formatQty } from "./fiber/planDay.js";
import { answerText, questionsOf } from "./intake.js";
import { MODULE_LABELS } from "./format.js";

// Fogli che si possono scegliere. full: solo nella copia completa dei dati personali.
export const EXPORT_SECTIONS = [
  { key: "sedute", label: "Sedute", hint: "Data, durata, serie e volume di ogni allenamento" },
  { key: "serie", label: "Serie", hint: "Ogni serie: esercizio, carico e ripetizioni" },
  { key: "schede", label: "Schede di allenamento", hint: "Sedute ed esercizi con serie, ripetizioni e recuperi" },
  { key: "giornalieri", label: "Check-in di mattina e sera", hint: "Sonno, peso, passi, fame e le altre voci" },
  { key: "settimanali", label: "Check-in settimanali", hint: "I valori della settimana inviati al coach" },
  { key: "pasti", label: "Pasti e integratori segnati", hint: "Fatto o saltato, alternative scelte, note" },
  { key: "piani", label: "Piani alimentari", hint: "Pasti, alimenti e quantità di ogni piano" },
  { key: "salute", label: "Dati dalle app salute", hint: "Passi, sonno, peso e battito arrivati dal telefono" },
  { key: "profilo", label: "Profilo e coach", full: true },
  { key: "anamnesi", label: "Scheda anamnestica", full: true },
  { key: "messaggi", label: "Messaggi della chat", full: true },
  { key: "commenti", label: "Commenti ai check-in", full: true },
  { key: "community", label: "Post e commenti nella community", full: true },
  { key: "cucina", label: "Cucina (crudo e cotto, meal prep, spesa)", full: true },
];
export const REPORT_KEYS = EXPORT_SECTIONS.filter(s => !s.full).map(s => s.key);
export const ALL_KEYS = EXPORT_SECTIONS.map(s => s.key);

export const PERIODS = [
  { key: "1m", label: "1 mese", long: "Ultimo mese", months: 1 },
  { key: "3m", label: "3 mesi", long: "Ultimi 3 mesi", months: 3 },
  { key: "12m", label: "1 anno", long: "Ultimo anno", months: 12 },
  { key: "all", label: "Tutto", months: null },
];

const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export function periodRange(key, today = new Date()) {
  const p = PERIODS.find(x => x.key === key) || PERIODS[1];
  if (!p.months) return { from: null, to: iso(today) };
  const from = new Date(today.getFullYear(), today.getMonth() - p.months, today.getDate());
  return { from: iso(from), to: iso(today) };
}

// ---------------------------------------------------------------- lettura
const PAGE = 1000;
// Supabase restituisce al massimo 1000 righe per volta: leggo a pagine finché ce ne sono.
async function fetchAll(build) {
  const out = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw error;
    out.push(...(data || []));
    if (!data || data.length < PAGE) return out;
  }
}
const chunks = (list, n = 150) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));
async function fetchIn(table, select, column, ids, extra = q => q) {
  const out = [];
  for (const part of chunks(ids)) out.push(...await fetchAll(() => extra(supabase.from(table).select(select).in(column, part))));
  return out;
}
const within = (q, column, { from, to }) => {
  let r = q;
  if (from) r = r.gte(column, from);
  if (to) r = r.lte(column, to);
  return r;
};

// Legge tutto quello che serve ai fogli scelti. athleteIds: uno (atleta, coach su un atleta) o tutti
// gli atleti del coach. me: chi esporta (per i messaggi e la community nella copia completa).
export async function loadExportData({ athleteIds, sections, from = null, to = null, me = null }) {
  const want = new Set(sections);
  const ids = [...new Set(athleteIds)].filter(Boolean);
  const range = { from, to };
  const raw = { profiles: [], workouts: [], sets: [], programs: [], daily: [], weekly: [], meals: [], plans: [], health: [],
    links: [], intakes: [], messages: [], comments: [], posts: [], postComments: [], cooking: [], preps: [], shopping: [],
    dayChanges: [], machineSettings: [], dietNotes: [], fruitRequests: [] };
  if (!ids.length) return raw;
  const jobs = [];
  // Nella copia completa il profilo intero (orari della giornata compresi), altrimenti solo il nome.
  const profileCols = want.has("profilo") ? "id, full_name, nickname, role, created_at, day_times" : "id, full_name, nickname, role, created_at";
  jobs.push(fetchIn("profiles", profileCols, "id", ids).then(r => { raw.profiles = r; }));
  if (want.has("profilo")) {
    jobs.push(fetchIn("schedule_overrides", "*", "athlete_id", ids).then(r => { raw.dayChanges = r; }));
    jobs.push(fetchIn("machine_settings", "*", "athlete_id", ids).then(r => { raw.machineSettings = r; }));
    jobs.push(fetchIn("athlete_diet_notes", "*", "athlete_id", ids).then(r => { raw.dietNotes = r; }));
  }
  if (want.has("sedute") || want.has("serie")) {
    jobs.push((async () => {
      raw.workouts = await fetchIn("workout_logs", "id, athlete_id, session_name, performed_on, status, notes, started_at, finished_at, program_id, exercise_notes",
        "athlete_id", ids, q => within(q, "performed_on", range).order("performed_on"));
      if (want.has("serie") && raw.workouts.length) {
        raw.sets = await fetchIn("set_logs", "id, workout_id, session_exercise_id, exercise_name, set_index, load, reps, note, done_at, extra, kind, resistance",
          "workout_id", raw.workouts.map(w => w.id), q => q.order("done_at", { nullsFirst: false }));
      }
    })());
  }
  if (want.has("schede") || want.has("sedute")) {
    jobs.push(fetchIn("programs", "id, athlete_id, name, notes, status, starts_on, training_weekdays, created_at, program_sessions(id, position, name, notes, session_exercises(position, name, group_label, sets, warmup_sets, reps, load, tempo, rir, rest_seconds, notes, bodyweight))",
      "athlete_id", ids, q => q.order("starts_on")).then(r => { raw.programs = r; }));
  }
  // Campi creati dal coach (anche archiviati): servono i loro nomi e tipi per le intestazioni. Con più atleti i nomi
  // delle voci dell'app sono quelli di base, con uno solo quelli che vede lui.
  if (want.has("giornalieri") || want.has("settimanali") || want.has("commenti")) {
    jobs.push(fetchIn("checkin_settings", "athlete_id, config", "athlete_id", ids).then(r => {
      normalizeConfig(ids.length === 1 ? r[0]?.config || {} : {});
      r.forEach(x => registerCustom(x.config?.custom));
    }));
  }
  if (want.has("giornalieri")) {
    jobs.push(fetchIn("daily_entries", "athlete_id, day, moment, values, status, updated_at", "athlete_id", ids,
      q => within(q, "day", range).order("day")).then(r => { raw.daily = r; }));
  }
  if (want.has("settimanali") || want.has("commenti")) {
    jobs.push(fetchIn("weekly_checkins", "id, athlete_id, week_end, overrides, answers, notes, snapshot, status, confirmed_at", "athlete_id", ids,
      q => within(q, "week_end", range).order("week_end")).then(r => { raw.weekly = r; }));
  }
  if (want.has("pasti")) {
    jobs.push(fetchIn("meal_logs", "athlete_id, day, kind, item_key, item_name, status, choice_names, note, updated_at", "athlete_id", ids,
      q => within(q, "day", range).order("day")).then(r => { raw.meals = r; }));
  }
  if (want.has("piani")) {
    jobs.push(fetchIn("nutrition_plans", "id, athlete_id, title, version, valid_from, status, week_pattern, content, activated_at, created_at", "athlete_id", ids,
      q => q.neq("status", "draft").order("version")).then(r => { raw.plans = r; }));
  }
  if (want.has("salute")) {
    jobs.push(fetchIn("health_daily", "athlete_id, day, metric, value, source", "athlete_id", ids,
      q => within(q, "day", range).order("day")).then(r => { raw.health = r; }));
  }
  if (want.has("profilo") || want.has("messaggi")) {
    jobs.push(fetchIn("care_links", "id, athlete_id, professional_id, modules, status, started_at, ended_at, professional:profiles!care_links_professional_id_fkey(full_name)",
      "athlete_id", ids).then(r => { raw.links = r; }));
  }
  if (want.has("anamnesi")) {
    jobs.push(fetchIn("athlete_intakes", "athlete_id, form, answers, status, submitted_at", "athlete_id", ids).then(r => { raw.intakes = r; }));
  }
  if (want.has("community") && me) {
    jobs.push(fetchAll(() => supabase.from("community_posts").select("id, kind, body, photo_path, created_at").eq("author_id", me).order("created_at")).then(r => { raw.posts = r; }));
    jobs.push(fetchAll(() => supabase.from("community_comments").select("post_id, body, created_at").eq("author_id", me).order("created_at")).then(r => { raw.postComments = r; }));
  }
  if (want.has("cucina")) {
    jobs.push(fetchIn("cooking_logs", "*", "athlete_id", ids, q => q.order("cooked_on")).then(r => { raw.cooking = r; }));
    jobs.push(fetchIn("meal_preps", "*", "athlete_id", ids, q => q.order("cooked_on")).then(r => { raw.preps = r; }));
    jobs.push(fetchIn("shopping_lists", "*", "athlete_id", ids, q => q.order("start_day")).then(r => { raw.shopping = r; }));
    jobs.push(fetchIn("fruit_requests", "athlete_id, name, grams, status, decided_at, created_at", "athlete_id", ids, q => q.order("created_at")).then(r => { raw.fruitRequests = r; }));
  }
  await Promise.all(jobs);
  // Dopo i legami: i messaggi stanno nelle chat (care_links) dell'atleta.
  if (want.has("messaggi") && raw.links.length) {
    raw.messages = await fetchIn("messages", "care_link_id, sender_id, body, created_at", "care_link_id", raw.links.map(l => l.id),
      q => q.order("created_at"));
  }
  if (want.has("commenti") && raw.weekly.length) {
    raw.comments = await fetchIn("checkin_comments", "weekly_checkin_id, author_id, field_key, kind, body, created_at", "weekly_checkin_id",
      raw.weekly.map(w => w.id), q => q.order("created_at"));
  }
  return raw;
}

// ---------------------------------------------------------------- fogli (funzioni pure, provate nei test)
const STATUS_WORKOUT = { done: "Fatta", skipped: "Saltata", in_progress: "In corso" };
const STATUS_PROGRAM = { active: "Attiva", archived: "Archiviata", draft: "Bozza" };
const STATUS_PLAN = { active: "Attivo", archived: "Archiviato", draft: "Bozza" };
const STATUS_MEAL = { done: "Fatto", skipped: "Saltato", open: "Non segnato come fatto" };
const DAY_SHORT = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];
const HEALTH_LABELS = { steps: "Passi", weight: "Peso (kg)", sleep_hours: "Sonno (ore)", resting_hr: "Battito a riposo", hrv: "HRV", active_kcal: "Calorie attive" };
const COMMENT_KIND = { comment: "Commento", question: "Domanda", answer: "Risposta" };

const num = v => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const round1 = v => (v === null ? null : Math.round(v * 10) / 10);
const minutesBetween = (a, b) => {
  if (!a || !b) return null;
  const m = Math.round((new Date(b) - new Date(a)) / 60000);
  return m > 0 && m < 24 * 60 ? m : null;
};

// Intestazione di una voce di check-in, con l'unità.
export const fieldHeader = key => {
  const f = FIELD_BY_KEY[key];
  if (!f) return key;
  if (key === "sleep_hours") return `${f.label} (ore)`;
  // «Passi (passi)» no: l'unità solo se non è già nel nome.
  return f.unit && !f.label.toLowerCase().includes(f.unit.toLowerCase()) ? `${f.label} (${f.unit})` : f.label;
};

// Valore di una voce di check-in come cella: numeri per i numeri, testo leggibile per il resto.
export function fieldCell(key, value) {
  if (value === null || value === undefined || value === "") return null;
  const f = FIELD_BY_KEY[key];
  if (key === "bristol") {
    if (value === BRISTOL_NONE) return "Nessuna";
    const list = bristolList(value);
    if (!list.length) return null;
    return list.length === 1 ? list[0] : list.join(", ");
  }
  if (f?.type === "choice") return f.options?.[value] || String(value);
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return null;
  if (f?.format === "clock") return formatClock(value);
  if (f && (f.type === "number" || f.type === "scale")) return num(value) ?? String(value);
  return typeof value === "number" ? value : String(value);
}
const fieldType = key => {
  const f = FIELD_BY_KEY[key];
  if (key === "bristol") return undefined; // numero se una sola evacuazione, testo se più d'una
  if (!f || f.type === "text") return "long";
  if (f.type === "choice" || f.format === "clock") return "text";
  return "number";
};

// Ordine delle voci: quello del catalogo, poi le voci sconosciute.
const sortKeys = keys => { const ORDER = Object.keys(FIELD_BY_KEY); return [...keys].sort((a, b) => {
  const ia = ORDER.indexOf(a), ib = ORDER.indexOf(b);
  return (ia < 0 ? 999 : ia) - (ib < 0 ? 999 : ib) || a.localeCompare(b);
}); };

// Valore settimanale: per le risposte di testo la risposta, per i numeri quello inviato (snapshot) o corretto.
export function weeklyValue(row, key) {
  const a = row.answers?.[key];
  if (a !== undefined && a !== null && a !== "") return a;
  if (row.status === "confirmed" && row.snapshot?.[key] && row.snapshot[key].value !== undefined) return row.snapshot[key].value;
  const o = row.overrides?.[key];
  return o === undefined ? null : o;
}

// Volume di una seduta: kg × ripetizioni delle serie di lavoro.
const volumeOf = sets => round1(sets.filter(s => s.kind !== "warmup").reduce((sum, s) => sum + (num(s.load) || 0) * (num(s.reps) || 0), 0));

// opts.multi: più atleti nello stesso file → prima colonna «Atleta».
export function buildSheets(raw, { sections, multi = false, names = {} } = {}) {
  const want = new Set(sections);
  const nameOf = id => names[id] || raw.profiles.find(p => p.id === id)?.full_name || "";
  const A = multi ? [{ header: "Atleta" }] : [];
  const a = id => (multi ? [nameOf(id)] : []);
  const byAthlete = (x, y) => (multi ? nameOf(x.athlete_id).localeCompare(nameOf(y.athlete_id), "it") : 0);
  const sheets = [];
  const workoutById = new Map(raw.workouts.map(w => [w.id, w]));
  const setsByWorkout = new Map();
  for (const s of raw.sets) {
    if (!setsByWorkout.has(s.workout_id)) setsByWorkout.set(s.workout_id, []);
    setsByWorkout.get(s.workout_id).push(s);
  }
  const programName = new Map(raw.programs.map(p => [p.id, p.name]));

  if (want.has("profilo")) {
    const rows = [];
    for (const p of raw.profiles) {
      rows.push(...[
        ["Nome", p.full_name], ["Soprannome", p.nickname || ""], ["Ruolo", p.role === "professional" ? "Coach" : "Atleta"],
        ["Iscritto il", p.created_at ? new Date(p.created_at).toLocaleDateString("it-IT") : ""],
      ].map(r => [...a(p.id), ...r]));
      for (const l of raw.links.filter(x => x.athlete_id === p.id)) {
        rows.push([...a(p.id), "Coach", `${l.professional?.full_name || "—"} · ${(l.modules || []).map(m => MODULE_LABELS[m] || m).join(", ")} · ${l.status === "active" ? "in corso" : "concluso"} dal ${l.started_at ? new Date(l.started_at).toLocaleDateString("it-IT") : "—"}`]);
      }
    }
    sheets.push({ name: "Profilo", columns: [...A, { header: "Voce" }, { header: "Valore", width: 70 }], rows });
  }

  if (want.has("sedute")) {
    const rows = [...raw.workouts].sort((x, y) => byAthlete(x, y) || x.performed_on.localeCompare(y.performed_on)).map(w => {
      const sets = (setsByWorkout.get(w.id) || []);
      const work = sets.filter(s => s.kind !== "warmup" && (s.reps !== null || s.load !== null));
      return [...a(w.athlete_id), w.performed_on, DAY_SHORT[new Date(`${w.performed_on}T12:00:00`).getDay()], w.session_name, programName.get(w.program_id) || "",
        STATUS_WORKOUT[w.status] || w.status, w.started_at, w.finished_at, minutesBetween(w.started_at, w.finished_at),
        new Set(work.map(s => s.exercise_name)).size || null, work.length || null, volumeOf(work) || null, w.notes || ""];
    });
    sheets.push({ name: "Sedute", columns: [...A, { header: "Data", type: "date" }, { header: "Giorno", width: 7 }, { header: "Seduta" }, { header: "Scheda" },
      { header: "Stato" }, { header: "Inizio", type: "datetime" }, { header: "Fine", type: "datetime" }, { header: "Durata (min)", type: "number" },
      { header: "Esercizi", type: "number" }, { header: "Serie di lavoro", type: "number" }, { header: "Volume (kg)", type: "decimal" }, { header: "Note", type: "long", width: 50 }], rows });
  }

  if (want.has("serie")) {
    // Ordine: data, poi esercizi nell'ordine in cui sono stati fatti, riscaldamento prima delle serie di lavoro.
    const firstAt = new Map();
    for (const s of raw.sets) {
      const k = `${s.workout_id}|${s.session_exercise_id || s.exercise_name}`;
      const t = s.done_at || "9999";
      if (!firstAt.has(k) || t < firstAt.get(k)) firstAt.set(k, t);
    }
    const rows = raw.sets.filter(s => workoutById.has(s.workout_id)).map(s => ({ s, w: workoutById.get(s.workout_id) }))
      .sort((x, y) => byAthlete(x.w, y.w) || x.w.performed_on.localeCompare(y.w.performed_on) || x.w.id.localeCompare(y.w.id)
        || firstAt.get(`${x.s.workout_id}|${x.s.session_exercise_id || x.s.exercise_name}`).localeCompare(firstAt.get(`${y.s.workout_id}|${y.s.session_exercise_id || y.s.exercise_name}`))
        || x.s.exercise_name.localeCompare(y.s.exercise_name) || (x.s.kind === "warmup" ? 0 : 1) - (y.s.kind === "warmup" ? 0 : 1) || x.s.set_index - y.s.set_index)
      .map(({ s, w }) => {
        const load = num(s.load), reps = num(s.reps);
        return [...a(w.athlete_id), w.performed_on, w.session_name, s.exercise_name, s.set_index + 1, s.kind === "warmup" ? "Riscaldamento" : s.extra ? "Extra" : "Lavoro",
          load, reps, s.resistance || "", s.kind === "warmup" || load === null || reps === null ? null : round1(load * reps), s.done_at, s.note || ""];
      });
    sheets.push({ name: "Serie", columns: [...A, { header: "Data", type: "date" }, { header: "Seduta" }, { header: "Esercizio" }, { header: "Serie", type: "number", width: 7 },
      { header: "Tipo" }, { header: "Carico (kg)", type: "decimal" }, { header: "Ripetizioni", type: "number" }, { header: "Elastico" },
      { header: "Volume (kg)", type: "decimal" }, { header: "Fatta alle", type: "datetime" }, { header: "Nota", type: "long", width: 40 }], rows });
  }

  if (want.has("schede")) {
    const rows = [];
    for (const p of [...raw.programs].sort((x, y) => byAthlete(x, y) || String(x.starts_on).localeCompare(String(y.starts_on)))) {
      const days = (p.training_weekdays || []).slice().sort((x, y) => ((x + 6) % 7) - ((y + 6) % 7)).map(d => DAY_SHORT[d]).join(" ");
      const sessions = [...(p.program_sessions || [])].sort((x, y) => x.position - y.position);
      if (!sessions.length) rows.push([...a(p.athlete_id), p.name, STATUS_PROGRAM[p.status] || p.status, p.starts_on, days, "", null, "", "", null, null, "", "", "", "", null, p.notes || ""]);
      for (const s of sessions) {
        for (const e of [...(s.session_exercises || [])].sort((x, y) => x.position - y.position)) {
          rows.push([...a(p.athlete_id), p.name, STATUS_PROGRAM[p.status] || p.status, p.starts_on, days, s.name, e.position + 1, e.group_label || "", e.name,
            e.warmup_sets || null, e.sets, e.reps || "", e.load || (e.bodyweight ? "Corpo libero" : ""), e.tempo || "", e.rir || "", e.rest_seconds ?? null, e.notes || ""]);
        }
      }
    }
    sheets.push({ name: "Schede", columns: [...A, { header: "Scheda" }, { header: "Stato" }, { header: "Dal", type: "date" }, { header: "Giorni" }, { header: "Seduta" },
      { header: "Ordine", type: "number", width: 7 }, { header: "Gruppo", width: 8 }, { header: "Esercizio" }, { header: "Riscaldamento", type: "number" }, { header: "Serie", type: "number", width: 7 },
      { header: "Ripetizioni" }, { header: "Carico" }, { header: "Tempo" }, { header: "RIR", width: 7 }, { header: "Recupero (s)", type: "number" }, { header: "Note", type: "long", width: 40 }], rows });
  }

  if (want.has("giornalieri")) {
    const keys = sortKeys(new Set(raw.daily.flatMap(d => Object.keys(d.values || {}))));
    const rows = [...raw.daily].sort((x, y) => byAthlete(x, y) || x.day.localeCompare(y.day) || (x.moment === "morning" ? 0 : 1) - (y.moment === "morning" ? 0 : 1))
      .map(d => [...a(d.athlete_id), d.day, MOMENT_LABELS[d.moment] || d.moment, d.status === "done" ? "Inviato" : "Bozza", ...keys.map(k => fieldCell(k, d.values?.[k]))]);
    sheets.push({ name: "Check-in giornalieri", columns: [...A, { header: "Data", type: "date" }, { header: "Momento" }, { header: "Stato" },
      ...keys.map(k => ({ header: fieldHeader(k), type: fieldType(k) }))], rows });
  }

  if (want.has("settimanali")) {
    const keys = sortKeys(new Set(raw.weekly.flatMap(w => [...Object.keys(w.answers || {}), ...Object.keys(w.overrides || {}), ...Object.keys(w.snapshot || {})])));
    const rows = [...raw.weekly].sort((x, y) => byAthlete(x, y) || x.week_end.localeCompare(y.week_end))
      .map(w => [...a(w.athlete_id), w.week_end, w.status === "confirmed" ? "Inviato" : "Bozza", w.confirmed_at,
        ...keys.map(k => { const v = fieldCell(k, weeklyValue(w, k)); return typeof v === "number" ? round1(v) : v; }), w.notes || ""]);
    sheets.push({ name: "Check-in settimanali", columns: [...A, { header: "Settimana fino al", type: "date" }, { header: "Stato" }, { header: "Inviato il", type: "datetime" },
      ...keys.map(k => ({ header: fieldHeader(k), type: k === "bristol" ? "decimal" : fieldType(k) === "number" ? "decimal" : fieldType(k) })),
      { header: "Note", type: "long", width: 50 }], rows });
  }

  if (want.has("commenti")) {
    const week = new Map(raw.weekly.map(w => [w.id, w]));
    const who = id => (raw.profiles.some(p => p.id === id) ? nameOf(id) : "Coach");
    const rows = raw.comments.filter(c => week.has(c.weekly_checkin_id)).map(c => {
      const w = week.get(c.weekly_checkin_id);
      return [...a(w.athlete_id), w.week_end, c.created_at, who(c.author_id), COMMENT_KIND[c.kind] || c.kind, c.field_key ? fieldHeader(c.field_key) : "", c.body];
    });
    sheets.push({ name: "Commenti ai check-in", columns: [...A, { header: "Settimana fino al", type: "date" }, { header: "Scritto il", type: "datetime" }, { header: "Da" },
      { header: "Tipo" }, { header: "Voce" }, { header: "Testo", type: "long", width: 70 }], rows });
  }

  if (want.has("pasti")) {
    const rows = [...raw.meals].sort((x, y) => byAthlete(x, y) || x.day.localeCompare(y.day) || (x.kind === "meal" ? 0 : 1) - (y.kind === "meal" ? 0 : 1))
      .map(m => [...a(m.athlete_id), m.day, m.kind === "supplement" ? "Integratore" : "Pasto", m.item_name || m.item_key, STATUS_MEAL[m.status] || m.status,
        (m.choice_names || []).join(" · "), m.note || ""]);
    sheets.push({ name: "Pasti", columns: [...A, { header: "Data", type: "date" }, { header: "Tipo" }, { header: "Nome" }, { header: "Stato" },
      { header: "Alternative scelte", width: 40 }, { header: "Nota", type: "long", width: 40 }], rows });
  }

  if (want.has("piani")) {
    const rows = [];
    for (const p of [...raw.plans].sort((x, y) => byAthlete(x, y) || x.version - y.version)) {
      const base = [...a(p.athlete_id), `${p.title} (v${p.version})`, STATUS_PLAN[p.status] || p.status, p.valid_from || (p.activated_at ? p.activated_at.slice(0, 10) : null)];
      const many = (p.content?.dayTypes || []).length > 1;
      for (const day of p.content?.dayTypes || []) {
        for (const meal of day.meals || []) {
          (meal.groups || []).forEach((g, gi) => {
            (g.options || []).forEach((o, oi) => {
              for (const c of o.components || []) {
                rows.push([...base, many ? `${day.key} · ${day.label || ""}`.trim() : day.label || "Tutti i giorni", meal.name, gi + 1, oi === 0 ? "Principale" : `Alternativa ${oi}`, c.name, formatQty(c)]);
              }
            });
          });
        }
      }
      for (const s of p.content?.supplements || []) rows.push([...base, "", "Integratori", null, "", s.raw || s.name, ""]);
    }
    sheets.push({ name: "Piani alimentari", columns: [...A, { header: "Piano" }, { header: "Stato" }, { header: "Dal", type: "date" }, { header: "Giorno" }, { header: "Pasto" },
      { header: "Gruppo", type: "number", width: 8 }, { header: "Opzione" }, { header: "Alimento", width: 40 }, { header: "Quantità" }], rows });
  }

  if (want.has("salute")) {
    const rows = [...raw.health].sort((x, y) => byAthlete(x, y) || x.day.localeCompare(y.day) || x.metric.localeCompare(y.metric))
      .map(h => [...a(h.athlete_id), h.day, HEALTH_LABELS[h.metric] || h.metric, num(h.value), h.source]);
    sheets.push({ name: "Dati salute", columns: [...A, { header: "Data", type: "date" }, { header: "Dato" }, { header: "Valore", type: "decimal" }, { header: "Fonte" }], rows });
  }

  if (want.has("anamnesi")) {
    const rows = [];
    for (const ik of raw.intakes) {
      for (const q of questionsOf(ik.form)) {
        const v = ik.answers?.[q.key];
        if (v === undefined || v === null || v === "") continue;
        rows.push([...a(ik.athlete_id), q.label, answerText(q, v)]);
      }
    }
    sheets.push({ name: "Anamnesi", columns: [...A, { header: "Domanda", width: 50 }, { header: "Risposta", type: "long", width: 70 }], rows });
  }

  if (want.has("messaggi")) {
    const linkById = new Map(raw.links.map(l => [l.id, l]));
    const rows = raw.messages.map(m => {
      const l = linkById.get(m.care_link_id);
      const from = m.sender_id === l?.athlete_id ? nameOf(l.athlete_id) : (l?.professional?.full_name || "Coach");
      return [...a(l?.athlete_id), m.created_at, l?.professional?.full_name || "", from, m.body];
    });
    sheets.push({ name: "Messaggi", columns: [...A, { header: "Data e ora", type: "datetime" }, { header: "Chat con" }, { header: "Da" }, { header: "Messaggio", type: "long", width: 80 }], rows });
  }

  if (want.has("community")) {
    const rows = [
      ...raw.posts.map(p => [p.created_at, p.kind === "result" ? "Risultato" : "Post", p.body, p.photo_path ? "Sì" : ""]),
      ...raw.postComments.map(c => [c.created_at, "Commento", c.body, ""]),
    ].sort((x, y) => String(x[0]).localeCompare(String(y[0])));
    sheets.push({ name: "Community", columns: [{ header: "Data e ora", type: "datetime" }, { header: "Tipo" }, { header: "Testo", type: "long", width: 80 }, { header: "Con foto" }], rows });
  }

  if (want.has("cucina")) {
    const rows = [
      ...raw.cooking.map(c => [...a(c.athlete_id), c.cooked_on, "Crudo e cotto", c.food_name, `${num(c.raw_g)} g crudo → ${num(c.cooked_g)} g cotto${c.method ? ` (${c.method})` : ""}`]),
      ...raw.preps.map(p => [...a(p.athlete_id), p.cooked_on, "Meal prep", p.title, `${p.days} giorni dal ${p.start_day} · ${(p.items || []).map(i => i?.name || i?.food || "").filter(Boolean).join(", ")}`]),
      ...raw.shopping.map(s => [...a(s.athlete_id), s.start_day, "Spesa", `${s.days} giorni`, (s.items || []).map(i => [i?.name, i?.qty ?? i?.grams].filter(Boolean).join(" ")).filter(Boolean).join(", ")]),
      ...(raw.fruitRequests || []).map(f => [...a(f.athlete_id), String(f.created_at).slice(0, 10), "Frutta chiesta al coach", f.name,
        [{ pending: "In attesa", approved: "Sì", declined: "No" }[f.status], f.grams && `${num(f.grams)} g`].filter(Boolean).join(" · ")]),
    ];
    sheets.push({ name: "Cucina", columns: [...A, { header: "Data", type: "date" }, { header: "Tipo" }, { header: "Cosa" }, { header: "Dettagli", type: "long", width: 80 }], rows });
  }
  return sheets;
}

// Primo foglio: cosa c'è nel file, per chi e quando (art. 15: anche finalità e destinatari).
export function readmeSheet({ title, who, period, sheets, gdpr = false, when = new Date() }) {
  const lines = [
    [title], [""],
    ["Esportato il", when.toLocaleString("it-IT", { dateStyle: "long", timeStyle: "short" })],
    ...(who ? [["Per", who]] : []),
    ["Periodo", period],
    [""], ["Fogli"],
    ...sheets.map(s => [s.name, `${s.rows.length} ${s.rows.length === 1 ? "riga" : "righe"}`]),
  ];
  if (gdpr) {
    lines.push([""], ["I tuoi dati"],
      ["Cosa sono", "Tutti i dati che hai inserito nell'app o che il tuo coach ha scritto per te: sedute, check-in, piani, chat, anamnesi."],
      ["Chi li vede", "Solo tu e i coach che ti seguono, ciascuno per le sezioni attivate. Non li vendiamo e non li mandiamo ad altri servizi."],
      ["Dove stanno", "In un database in Europa (Francoforte), con accesso protetto riga per riga."],
      ["Copia completa", "Lo stesso contenuto, in formato leggibile da altri programmi, è nel file .json che puoi scaricare dalla stessa schermata."],
      ["Correggere o cancellare", "Puoi correggere quasi tutto dall'app. Per cancellare l'account scrivi al tuo coach in chat."]);
  }
  return { name: "Leggimi", plain: true, columns: [{ header: "", width: 26 }, { header: "", type: "long", width: 90 }], rows: lines.map(l => [l[0], l[1] ?? ""]) };
}

// Nome del file: «vis-ae-vis-nave-2026-12-11.xlsx».
export const exportFilename = (label, ext = "xlsx", today = new Date()) => {
  const slug = String(label || "dati").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "dati";
  return `vis-ae-vis-${slug}-${iso(today)}.${ext}`;
};
