import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";
import { addDays, weekEndFor } from "../../lib/checkinMath.js";
import { FIELD_BY_KEY, formatClock, formatDuration } from "../../lib/checkinFields.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { repsUnit } from "../../lib/timedSets.js";
import { dailySeries, liftHistory, liftProgress, progressText, rangeStats, weeklySeries, weeksInRange, workoutWeeksInRange, workoutsPerWeek } from "../../lib/progress.js";
import { loadEntries, loadSettings } from "../checkin/checkinApi.js";
import { ChevronDown } from "lucide-react";
import { TrendChart } from "./Charts.jsx";
import "../../styles/ritocchi-2512.css";

// Periodi tra cui scegliere; i dati si caricano una volta per l'anno intero.
export const PERIODS = [
  { key: "2s", label: "2S", title: "Ultime 2 settimane", days: 14 },
  { key: "1m", label: "1M", title: "Ultimo mese", days: 30 },
  { key: "3m", label: "3M", title: "Ultimi 3 mesi", days: 91 },
  { key: "6m", label: "6M", title: "Ultimi 6 mesi", days: 182 },
  { key: "1a", label: "1A", title: "Ultimo anno", days: 365 },
  { key: "mesi", label: "Da… a…", title: "Mesi scelti", days: null },
];

// Cosa si può guardare. Le voci compaiono solo se l'atleta ha almeno un dato.
const SCORE = { decimals: 1, floor: [1, 10], score: true };
export const METRICS = [
  { key: "weight", label: "Peso", title: "Peso al risveglio", unit: "kg", decimals: 1 },
  { key: "steps", label: "Passi", title: "Passi al giorno", unit: "passi", decimals: 0 },
  { key: "sleep_hours", label: "Sonno", title: "Ore di sonno", unit: "h", decimals: 1, duration: true },
  { key: "sleep_quality", label: "Qualità del sonno", ...SCORE },
  { key: "energy", label: "Energia", ...SCORE },
  { key: "stress", label: "Stress", ...SCORE },
  { key: "fatigue", label: "Stanchezza", ...SCORE },
  { key: "hunger", label: "Fame", ...SCORE },
  { key: "food_focus", label: "Food focus", ...SCORE },
  { key: "diet_adherence", label: "Aderenza alla dieta", ...SCORE },
  { key: "training_enjoyment", label: "Piacere di allenarsi", ...SCORE },
  { key: "libido", label: "Libido", ...SCORE },
  { key: "workouts", label: "Sedute", title: "Sedute fatte per settimana", special: true },
  { key: "lifts", label: "Carichi", title: "Carichi, serie più pesante per seduta", special: true },
];
// Domande numeriche del coach (Nave 24/12), anche quelle che non si chiedono più: i dati raccolti restano nei grafici.
const customMetrics = () => Object.values(FIELD_BY_KEY).filter(f => f.custom && ["number", "scale"].includes(f.type)).map(f => ({
  key: f.key, label: f.label, unit: f.format ? "" : f.unit, decimals: f.step < 1 || f.type === "scale" ? 1 : 0,
  ...(f.type === "scale" && { ...SCORE, floor: [1, f.max], max: f.max }), ...(f.format === "duration" && { duration: true }), ...(f.format === "clock" && { clock: true }),
}));
// Orari a cavallo della mezzanotte (23:30 e 0:30): quelli dopo mezzanotte contano come 24:30, così linea e media sono giuste.
const acrossMidnight = entries => {
  const keys = customMetrics().filter(m => m.clock).map(m => m.key).filter(k => {
    const v = entries.map(e => e.values?.[k]?.v).filter(x => typeof x === "number");
    return v.some(x => x >= 18) && v.some(x => x < 9);
  });
  if (!keys.length) return entries;
  return entries.map(e => ({ ...e, values: Object.fromEntries(Object.entries(e.values || {}).map(([k, c]) => [k, keys.includes(k) && typeof c?.v === "number" && c.v < 12 ? { ...c, v: c.v + 24 } : c])) }));
};
const DEFAULT_ON = ["weight", "steps", "sleep_hours", "workouts", "lifts"];
const PREFS = "andamento.voci";
const readPrefs = () => { try { const v = JSON.parse(localStorage.getItem(PREFS) || "null"); return Array.isArray(v) ? v : null; } catch { return null; } };

// Ultimi 12 mesi come "YYYY-MM", dal più recente.
const monthList = today => Array.from({ length: 12 }, (_, i) => {
  const d = new Date(`${today.slice(0, 7)}-15T12:00:00`); d.setMonth(d.getMonth() - i);
  return d.toISOString().slice(0, 7);
});
const monthLabel = ym => new Date(`${ym}-15T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
const lastDayOf = ym => { const d = new Date(`${ym}-15T12:00:00`); d.setMonth(d.getMonth() + 1, 0); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const short = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
const int = n => Math.round(n).toLocaleString("it-IT", { useGrouping: "always" });
const fmt = (n, d = 1) => (n === null || n === undefined ? "—" : n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d }));
const kg = n => fmt(n, n % 1 ? 1 : 0);
const valueText = (m, v) => {
  if (v === null || v === undefined) return "—";
  if (m.duration) return formatDuration(v);
  if (m.clock) return formatClock(v);
  if (m.decimals === 0) return `${int(v)}${m.unit && m.unit !== "passi" ? ` ${m.unit}` : ""}`;
  if (m.score) return `${fmt(v, Number.isInteger(v) ? 0 : 1)} / ${m.max || 10}`;
  return `${fmt(v, m.decimals)}${m.unit ? ` ${m.unit}` : ""}`;
};
const signed = (m, v) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${m.duration ? formatDuration(Math.abs(v)) : fmt(Math.abs(v), m.decimals ?? 1)}${!m.duration && m.unit && m.unit !== "passi" ? ` ${m.unit}` : ""}`;

// Andamento di un atleta: questa settimana, testo informativo, poi i grafici filtrati per periodo, dettaglio e voci.
// canEdit: il professionista può riscrivere il testo che l'atleta vede.
export default function ProgressView({ athleteId, canEdit = false, actorId }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState("");
  const [period, setPeriod] = useState("3m");
  const [range, setRange] = useState(null); // { from: "YYYY-MM", to: "YYYY-MM" } per "Da… a…"
  const [res, setRes] = useState(null); // "day" | "week"; null = scelta automatica dal periodo
  const [on, setOn] = useState(() => readPrefs() || DEFAULT_ON);
  const [lift, setLift] = useState(null);

  useEffect(() => {
    let active = true;
    (async () => {
      const today = todayIso();
      const from = addDays(today, -400);
      const [config, entries, workouts, note] = await Promise.all([
        loadSettings(athleteId).catch(() => null),
        loadEntries(athleteId, from, today).catch(() => []),
        supabase.from("workout_logs").select("id, performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from).then(r => r.data || []),
        supabase.from("progress_notes").select("body, updated_at").eq("athlete_id", athleteId).maybeSingle().then(r => r.data),
      ]);
      const ids = workouts.filter(w => w.status === "done").map(w => w.id);
      const sets = ids.length ? ((await supabase.from("set_logs").select("workout_id, exercise_name, load, reps, timed, kind").in("workout_id", ids)).data || []).filter(s => s.kind !== "warmup") : [];
      if (!active) return;
      setData({ today, weekday: config?.weekday ?? 0, entries, workouts, sets, note });
      setText(note?.body || "");
    })();
    return () => { active = false; };
  }, [athleteId]);

  const toggle = key => {
    const next = on.includes(key) ? on.filter(k => k !== key) : [...on, key];
    setOn(next);
    try { localStorage.setItem(PREFS, JSON.stringify(next)); } catch { /* resta per questa visita */ }
  };

  const view = useMemo(() => {
    if (!data) return null;
    const { today, weekday, workouts, sets } = data;
    const entries = acrossMidnight(data.entries);
    // Periodo: gli ultimi N giorni, oppure dal primo giorno del mese "da" all'ultimo del mese "a".
    const months = monthList(today);
    const r = range || { from: months[2], to: months[0] };
    const custom = period === "mesi";
    const to = custom ? (lastDayOf(r.to) < today ? lastDayOf(r.to) : today) : today;
    const from = custom ? `${r.from}-01` : addDays(today, -PERIODS.find(p => p.key === period).days + 1);
    const span = daysBetween(from, to) + 1;
    const step = res || (span <= 45 ? "day" : "week");
    const has = key => entries.some(e => e.values?.[key]?.v !== undefined && e.values?.[key]?.v !== "" && Number.isFinite(Number(e.values[key].v)));
    const available = [...METRICS.slice(0, -2), ...customMetrics(), ...METRICS.slice(-2)].filter(m => (m.key === "workouts" ? workouts.length > 0 : m.key === "lifts" ? sets.some(s => Number(s.load) > 0) : has(m.key)));
    const series = Object.fromEntries(available.filter(m => !m.special).map(m => [m.key, {
      points: step === "day" ? dailySeries(entries, m.key, { from, to }) : weeksInRange(entries, m.key, { from, to, weekday }),
      stats: rangeStats(entries, m.key, { from, to }),
    }]));
    const inRange = w => w.performed_on >= from && w.performed_on <= to;
    const wWeeks = workoutWeeksInRange(workouts, { from, to, weekday });
    const wDone = workouts.filter(w => inRange(w) && w.status === "done").length;
    const wSkipped = workouts.filter(w => inRange(w) && w.status === "skipped").length;
    const lifts = liftHistory(sets, workouts.filter(inRange));

    // Questa settimana = solo i giorni della settimana in corso (fino a oggi), confrontata con quella prima.
    const end = weekEndFor(today, weekday), start = addDays(end, -6);
    const week = { start, end, prevStart: addDays(start, -7), prevEnd: addDays(end, -7) };
    const cur = key => rangeStats(entries, key, { from: start, to: today });
    const prev = key => rangeStats(entries, key, { from: week.prevStart, to: week.prevEnd });
    const thisWeek = {
      weight: cur("weight"), weightPrev: prev("weight"), steps: cur("steps"), sleep: cur("sleep_hours"),
      done: workouts.filter(w => w.performed_on >= start && w.performed_on <= today && w.status === "done").length,
      skipped: workouts.filter(w => w.performed_on >= start && w.performed_on <= today && w.status === "skipped").length,
      elapsed: daysBetween(start, today) + 1,
    };

    // Il testo "In breve" guarda sempre le ultime quattro settimane, qualunque sia il periodo dei grafici.
    const four = { today, weekday, weeks: 5 };
    const auto = progressText({ weight: weeklySeries(entries, "weight", four), steps: weeklySeries(entries, "steps", four),
      sleep: weeklySeries(entries, "sleep_hours", four), workouts: workoutsPerWeek(workouts, four),
      lifts: liftProgress(sets, workouts.filter(w => w.performed_on > addDays(today, -28))) });
    return { months, range: r, from, to, span, step, available, series, wWeeks, wDone, wSkipped, lifts, week, thisWeek, auto };
  }, [data, period, range, res]);

  if (!view) return <p className="muted">Caricamento…</p>;
  const empty = !data.entries.length && !data.workouts.length;
  if (empty) return <p className="muted">Ancora nessun dato: l'andamento si riempie con quello che registri.</p>;

  const tw = view.thisWeek;
  const wDiff = tw.weight.mean !== null && tw.weightPrev.mean !== null ? Math.round((tw.weight.mean - tw.weightPrev.mean) * 10) / 10 : null;
  const shown = data.note?.body || view.auto;
  const chosen = view.available.filter(m => on.includes(m.key));
  const periodTitle = period === "mesi" ? `${monthLabel(view.range.from)} – ${monthLabel(view.range.to)}` : PERIODS.find(p => p.key === period).title;
  const describeWeek = p => `settimana ${short(p.start)} – ${short(p.end)} · ${p.count} ${p.count === 1 ? "giorno" : "giorni"} con il dato${p.end > view.to && view.to === data.today ? " (settimana in corso)" : p.partial ? " (solo i giorni dentro il periodo)" : ""}`;
  const describeDay = p => `${formatDay(p.x)}${p.count > 1 ? ` · media di ${p.count} rilevazioni` : ""}`;
  const liftSel = view.lifts.find(l => l.name === lift) || view.lifts[0] || null;

  const saveText = async () => {
    setSaveState("saving");
    try {
      await saveRow(supabase, "progress_notes", { athlete_id: athleteId }, { body: text.trim(), updated_by: actorId, updated_at: new Date().toISOString() });
    } catch { setSaveState("error"); return; }
    setData({ ...data, note: { body: text.trim(), updated_at: new Date().toISOString() } });
    setEditing(false); setSaveState("");
  };

  return (
    <div className="stack pv" style={{ gap: "2rem" }}>
      <section className="card" aria-labelledby="pv-week">
        <h2 id="pv-week" className="eyebrow" style={{ margin: "0 0 0.75rem" }}>Questa settimana · {short(view.week.start)} – {short(view.week.end)}</h2>
        <div className="stat-grid">
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Peso medio</span>
            <span className="num-lg">{fmt(tw.weight.mean)}{tw.weight.mean !== null && <small className="unit"> kg</small>}</span>
            <span className={`delta${wDiff < 0 ? " good" : ""}`}>
              {tw.weight.mean === null ? "nessuna pesata"
                : wDiff === null ? `${tw.weight.days} ${tw.weight.days === 1 ? "pesata" : "pesate"}`
                  : wDiff === 0 ? "come la scorsa" : `${wDiff > 0 ? "+" : "−"}${fmt(Math.abs(wDiff))} kg sulla scorsa`}
            </span></div>
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Passi</span>
            <span className="num-lg">{tw.steps.mean === null ? "—" : int(tw.steps.mean)}</span>
            <span className="delta">{tw.steps.mean === null ? "nessun dato" : `media su ${tw.steps.days} ${tw.steps.days === 1 ? "giorno" : "giorni"}`}</span></div>
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Sonno</span>
            <span className="num-lg">{tw.sleep.mean === null ? "—" : formatDuration(tw.sleep.mean)}</span>
            <span className="delta">{tw.sleep.mean === null ? "nessun dato" : `media su ${tw.sleep.days} ${tw.sleep.days === 1 ? "notte" : "notti"}`}</span></div>
          {data.workouts.length > 0 && <div><span className="muted" style={{ fontSize: "0.85rem" }}>Sedute</span>
            <span className="num-lg">{tw.done}</span>
            <span className="delta">{tw.skipped ? `${tw.skipped} ${tw.skipped === 1 ? "saltata" : "saltate"}` : `in ${tw.elapsed} ${tw.elapsed === 1 ? "giorno" : "giorni"}`}</span></div>}
        </div>
      </section>

      <section aria-label="In breve">
        <h2 className="eyebrow" style={{ margin: "0 0 0.5rem" }}>In breve · ultime 4 settimane</h2>
        {editing ? (
          <div className="field">
            <label htmlFor="progress-text">Testo che vede l'atleta</label>
            <textarea id="progress-text" className="input" rows={4} maxLength={2000} value={text} onChange={e => setText(e.target.value)} />
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              <button type="button" className="btn" onClick={saveText} disabled={saveState === "saving"}>Salva</button>
              <button type="button" className="btn ghost" onClick={() => { setText(view.auto); }}>Usa il testo automatico</button>
              <button type="button" className="btn ghost" onClick={() => { setEditing(false); setText(data.note?.body || ""); }}>Annulla</button>
            </div>
            {saveState === "error" && <div className="notice error" role="alert">Non sono riuscito a salvare.</div>}
          </div>
        ) : (
          <>
            <p style={{ margin: 0, lineHeight: 1.6 }}>{shown || "Pochi dati per un riepilogo."}</p>
            <p className="muted" style={{ fontSize: "0.8rem", margin: "0.4rem 0 0" }}>
              {data.note?.body ? "Scritto dal tuo professionista." : "Calcolato dai dati registrati."}
              {canEdit && <> <button type="button" className="btn link" onClick={() => { setText(shown); setEditing(true); }}>Modifica il testo per l'atleta</button></>}
            </p>
          </>
        )}
      </section>

      <section className="card pv-filters" aria-label="Filtri dei grafici">
        <div className="pv-filter-row">
          <span className="pv-filter-label">Periodo dei grafici</span>
          <div className="seg pv-seg" role="tablist" aria-label="Periodo dei grafici">
            {PERIODS.map(p => (
              <button key={p.key} type="button" role="tab" className="seg-btn" aria-selected={p.key === period} onClick={() => setPeriod(p.key)}>{p.label}</button>
            ))}
          </div>
        </div>
        {period === "mesi" && (
          <div className="pv-range">
            <label>Da
              <select value={view.range.from} onChange={e => { const from = e.target.value; setRange({ from, to: view.range.to < from ? from : view.range.to }); }}>
                {[...view.months].reverse().map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </label>
            <label>A
              <select value={view.range.to} onChange={e => { const to = e.target.value; setRange({ from: view.range.from > to ? to : view.range.from, to }); }}>
                {[...view.months].reverse().map(m => <option key={m} value={m}>{monthLabel(m)}</option>)}
              </select>
            </label>
          </div>
        )}
        <details className="pv-more" open={chosen.length === 0 || undefined}>
          <summary><span>Cosa mostrare<small>{chosen.length} {chosen.length === 1 ? "voce" : "voci"} · {view.step === "day" ? "giorno per giorno" : "media per settimana"}</small></span><ChevronDown size={18} strokeWidth={2} aria-hidden="true" /></summary>
        <div className="pv-filter-row">
          <span className="pv-filter-label">Dettaglio</span>
          <div className="seg pv-seg" role="radiogroup" aria-label="Dettaglio dei grafici">
            <button type="button" role="radio" className="seg-btn" aria-checked={view.step === "day"} aria-pressed={view.step === "day"} onClick={() => setRes("day")}>Giorno per giorno</button>
            <button type="button" role="radio" className="seg-btn" aria-checked={view.step === "week"} aria-pressed={view.step === "week"} onClick={() => setRes("week")}>Per settimana</button>
          </div>
        </div>
        <div className="pv-filter-row wrap">
          <span className="pv-filter-label">Cosa vedere</span>
          <div className="pv-chips" role="group" aria-label="Voci da mostrare">
            {view.available.map(m => (
              <button key={m.key} type="button" className="pv-chip" aria-pressed={on.includes(m.key)} onClick={() => toggle(m.key)}>{m.label}</button>
            ))}
          </div>
        </div>
        </details>
        <p className="muted pv-hint">{periodTitle}: {formatDay(view.from)} – {formatDay(view.to)}. Tocca un grafico per leggere ogni punto.</p>
      </section>

      {chosen.length === 0 && <p className="muted" style={{ margin: 0 }}>Scegli almeno una voce da vedere.</p>}

      <div className="chart-grid pv-charts">
        {chosen.map(m => {
          if (m.key === "workouts") {
            const weeks = Math.max(1, view.span / 7);
            return (
              <section key={m.key} aria-label={m.title} className="pv-chart">
                <h2 className="eyebrow">{m.title}</h2>
                <dl className="pv-stats">
                  <div><dt>Fatte</dt><dd className="num">{view.wDone}</dd></div>
                  <div><dt>Saltate</dt><dd className="num">{view.wSkipped}</dd></div>
                  <div><dt>A settimana</dt><dd className="num">{fmt(view.wDone / weeks)}</dd></div>
                </dl>
                <TrendChart kind="bar" label={m.title} decimals={0} unit="sedute"
                  points={view.wWeeks.map(w => ({ ...w, value: w.done }))}
                  format={v => `${v} ${v === 1 ? "seduta" : "sedute"}`}
                  describe={p => `settimana ${short(p.start)} – ${short(p.end)}${p.skipped ? ` · ${p.skipped} ${p.skipped === 1 ? "saltata" : "saltate"}` : ""}`} />
              </section>
            );
          }
          if (m.key === "lifts") {
            return (
              <section key={m.key} aria-label={m.title} className="pv-chart">
                <h2 className="eyebrow">{m.title}</h2>
                {!liftSel ? <p className="muted" style={{ margin: 0 }}>Nessuna serie con carico in questo periodo.</p> : (
                  <>
                    <label className="pv-lift-pick">Esercizio
                      <select value={liftSel.name} onChange={e => setLift(e.target.value)}>
                        {view.lifts.map(l => <option key={l.name} value={l.name}>{l.name} · {l.points.length} {l.points.length === 1 ? "seduta" : "sedute"}</option>)}
                      </select>
                    </label>
                    <dl className="pv-stats">
                      <div><dt>Prima</dt><dd className="num">{kg(liftSel.first.value)} kg</dd></div>
                      <div><dt>Ultima</dt><dd className="num">{kg(liftSel.last.value)} kg</dd></div>
                      <div><dt>Migliore</dt><dd className="num">{kg(liftSel.best.value)} kg{liftSel.best.reps ? ` × ${repsUnit(liftSel.best)}` : ""}</dd></div>
                    </dl>
                    <TrendChart label={`${liftSel.name}, carico`} points={liftSel.points} decimals={1}
                      format={v => `${kg(v)} kg`}
                      describe={p => `${formatDay(p.x)}${p.reps ? ` · ${p.reps} ${p.timed ? "secondi" : "ripetizioni"}` : ""}`} />
                  </>
                )}
              </section>
            );
          }
          const s = view.series[m.key];
          const st = s.stats;
          return (
            <section key={m.key} aria-label={m.title || m.label} className="pv-chart">
              <h2 className="eyebrow">{m.title || m.label}{view.step === "week" ? " · media per settimana" : ""}</h2>
              <dl className="pv-stats">
                <div><dt>Media</dt><dd className="num">{valueText(m, st.mean)}</dd></div>
                <div><dt>Minimo</dt><dd className="num">{valueText(m, st.min?.value)}{st.min && <small>{short(st.min.x)}</small>}</dd></div>
                <div><dt>Massimo</dt><dd className="num">{valueText(m, st.max?.value)}{st.max && <small>{short(st.max.x)}</small>}</dd></div>
                {m.key === "weight"
                  ? <div><dt>Variazione</dt><dd className="num">{st.change === null ? "—" : signed(m, st.change)}<small>{st.first && st.days > 1 ? `dal ${short(st.first.x)}` : ""}</small></dd></div>
                  : <div><dt>Giorni</dt><dd className="num">{st.days}<small>su {view.span}</small></dd></div>}
              </dl>
              <TrendChart label={m.title || m.label} points={s.points} decimals={m.decimals} unit={m.unit === "passi" ? "" : m.unit}
                mean={st.mean} floor={m.floor || null} format={v => valueText(m, v)}
                describe={view.step === "day" ? describeDay : describeWeek} />
            </section>
          );
        })}
      </div>
    </div>
  );
}
