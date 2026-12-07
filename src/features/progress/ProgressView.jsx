import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { saveRow } from "../../lib/saveRow.js";
import { addDays } from "../../lib/checkinMath.js";
import { todayIso } from "../../lib/format.js";
import { dailyPoints, liftProgress, progressText, weeklySeries, workoutsPerWeek } from "../../lib/progress.js";
import { loadEntries, loadSettings } from "../checkin/checkinApi.js";
import { BarChart, LineChart, Sparkline } from "./Charts.jsx";

// Periodi tra cui scegliere; i dati si caricano una volta per l'anno intero.
export const PERIODS = [
  { key: "1m", label: "1M", title: "Ultimo mese", weeks: 4 },
  { key: "3m", label: "3M", title: "Ultimi 3 mesi", weeks: 13 },
  { key: "6m", label: "6M", title: "Ultimi 6 mesi", weeks: 26 },
  { key: "1a", label: "1A", title: "Ultimo anno", weeks: 52 },
  { key: "mesi", label: "Da… a…", title: "Mesi scelti", weeks: null },
];
// Ultimi 12 mesi come "YYYY-MM", dal più recente.
const monthList = today => Array.from({ length: 12 }, (_, i) => {
  const d = new Date(`${today.slice(0, 7)}-15T12:00:00`); d.setMonth(d.getMonth() - i);
  return d.toISOString().slice(0, 7);
});
const monthLabel = ym => new Date(`${ym}-15T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
const lastDayOf = ym => { const d = new Date(`${ym}-15T12:00:00`); d.setMonth(d.getMonth() + 1, 0); return d.toISOString().slice(0, 10); };
const daysBetween = (a, b) => Math.round((new Date(`${b}T12:00:00`) - new Date(`${a}T12:00:00`)) / 86400000);
const meanOf = list => { const v = list.filter(p => p.value !== null); return v.length ? v.reduce((n, p) => n + p.value, 0) / v.length : null; };
const MAX_WEEKS = 52;
const int = n => Math.round(n).toLocaleString("it-IT", { useGrouping: "always" });
const fmt = (n, d = 1) => (n === null || n === undefined ? "—" : n.toLocaleString("it-IT", { minimumFractionDigits: d, maximumFractionDigits: d }));

// Andamento di un atleta: numeri della settimana, grafici e testo informativo.
// canEdit: il professionista può riscrivere il testo che l'atleta vede.
export default function ProgressView({ athleteId, canEdit = false, actorId }) {
  const [data, setData] = useState(null);
  const [text, setText] = useState("");
  const [editing, setEditing] = useState(false);
  const [saveState, setSaveState] = useState("");
  const [period, setPeriod] = useState("3m");
  const [range, setRange] = useState(null); // { from: "YYYY-MM", to: "YYYY-MM" } per "Mesi"

  useEffect(() => {
    let active = true;
    (async () => {
      const today = todayIso();
      const from = addDays(today, -7 * MAX_WEEKS - 7);
      const [config, entries, workouts, note] = await Promise.all([
        loadSettings(athleteId).catch(() => null),
        loadEntries(athleteId, from, today).catch(() => []),
        supabase.from("workout_logs").select("id, performed_on, status").eq("athlete_id", athleteId).gte("performed_on", from).then(r => r.data || []),
        supabase.from("progress_notes").select("body, updated_at").eq("athlete_id", athleteId).maybeSingle().then(r => r.data),
      ]);
      const ids = workouts.filter(w => w.status === "done").map(w => w.id);
      const sets = ids.length ? ((await supabase.from("set_logs").select("workout_id, exercise_name, load, kind").in("workout_id", ids)).data || []).filter(s => s.kind !== "warmup") : [];
      if (!active) return;
      setData({ today, weekday: config?.weekday ?? 0, entries, workouts, sets, note });
      setText(note?.body || "");
    })();
    return () => { active = false; };
  }, [athleteId]);

  const view = useMemo(() => {
    if (!data) return null;
    // Periodo: le ultime N settimane, oppure dal primo giorno del mese "da" all'ultimo del mese "a".
    const months = monthList(data.today);
    const r = range || { from: months[2], to: months[0] };
    const custom = period === "mesi";
    const end = custom ? (lastDayOf(r.to) < data.today ? lastDayOf(r.to) : data.today) : data.today;
    const start = custom ? `${r.from}-01` : null;
    const weeks = custom ? Math.max(1, Math.ceil((daysBetween(start, end) + 1) / 7)) : PERIODS.find(p => p.key === period).weeks;
    const opts = { today: end, weekday: data.weekday, weeks };
    const weight = weeklySeries(data.entries, "weight", opts);
    const steps = weeklySeries(data.entries, "steps", opts);
    const sleep = weeklySeries(data.entries, "sleep_hours", opts);
    const workouts = workoutsPerWeek(data.workouts, opts);
    const since = start || addDays(end, -7 * weeks);
    const inRange = w => w.performed_on >= since && w.performed_on <= end;
    const lifts = liftProgress(data.sets, data.workouts.filter(inRange));
    // Riepilogo del periodo scelto.
    const wv = weight.filter(p => p.value !== null);
    const summary = {
      weightFirst: wv[0]?.value ?? null, weightLast: wv.at(-1)?.value ?? null,
      steps: meanOf(steps), sleep: meanOf(sleep),
      done: workouts.reduce((n, w) => n + w.done, 0), skipped: workouts.reduce((n, w) => n + w.skipped, 0), weeks,
    };
    // Il testo "In breve" guarda sempre le ultime quattro settimane, qualunque sia il periodo dei grafici.
    const four = { today: data.today, weekday: data.weekday, weeks: 5 };
    const auto = progressText({ weight: weeklySeries(data.entries, "weight", four), steps: weeklySeries(data.entries, "steps", four),
      sleep: weeklySeries(data.entries, "sleep_hours", four), workouts: workoutsPerWeek(data.workouts, four),
      lifts: liftProgress(data.sets, data.workouts.filter(w => w.performed_on > addDays(data.today, -28))) });
    return { weight, steps, sleep, workouts, lifts, auto, summary, months, range: r, start, end };
  }, [data, period, range]);

  if (!view) return <p className="muted">Caricamento…</p>;
  const empty = !data.entries.length && !data.workouts.length;
  if (empty) return <p className="muted">Ancora nessun dato: l'andamento si riempie con i check-in e le sedute registrate.</p>;

  const lastW = view.weight.filter(p => p.value !== null);
  const wNow = lastW.at(-1), wPrev = lastW.at(-2);
  const wDiff = wNow && wPrev ? Math.round((wNow.value - wPrev.value) * 10) / 10 : null;
  const lastSteps = view.steps.filter(p => p.value !== null).at(-1);
  const lastSleep = view.sleep.filter(p => p.value !== null).at(-1);
  const wk = view.workouts.at(-1);
  const shown = data.note?.body || view.auto;
  const pts = s => s.map(p => ({ x: p.weekEnd, value: p.value === null ? null : Number(p.value.toFixed(2)), count: p.count }));

  const saveText = async () => {
    setSaveState("saving");
    try {
      await saveRow(supabase, "progress_notes", { athlete_id: athleteId }, { body: text.trim(), updated_by: actorId, updated_at: new Date().toISOString() });
    } catch { setSaveState("error"); return; }
    setData({ ...data, note: { body: text.trim(), updated_at: new Date().toISOString() } });
    setEditing(false); setSaveState("");
  };

  return (
    <div className="stack" style={{ gap: "2rem" }}>
      <section className="card" aria-labelledby="pv-week">
        <h2 id="pv-week" className="eyebrow" style={{ margin: "0 0 0.75rem" }}>Questa settimana</h2>
        <div className="stat-grid">
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Peso medio</span>
            <span className="num-lg">{fmt(wNow?.value)}{wNow?.value != null && <small className="unit"> kg</small>}</span>
            <span className={`delta${wDiff < 0 ? " good" : ""}`}>
              {wDiff === null ? (wNow ? `${wNow.count} pesate` : "kg")
                : wDiff === 0 ? "stabile sulla settimana" : `${wDiff > 0 ? "+" : "−"}${fmt(Math.abs(wDiff))} kg sulla settimana`}
            </span></div>
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Passi</span>
            <span className="num-lg">{lastSteps ? int(lastSteps.value) : "—"}</span>
            <span className="delta">{lastSteps ? `media su ${lastSteps.count} giorni` : ""}</span></div>
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Sonno</span>
            <span className="num-lg">{fmt(lastSleep?.value)}{lastSleep?.value != null && <small className="unit"> h</small>}</span>
            <span className="delta">{lastSleep ? "ore a notte" : ""}</span></div>
          <div><span className="muted" style={{ fontSize: "0.85rem" }}>Sedute</span>
            <span className="num-lg">{wk.done}</span>
            <span className="delta">{wk.skipped ? `${wk.skipped} ${wk.skipped === 1 ? "saltata" : "saltate"}` : "questa settimana"}</span></div>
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

      <div className="period-bar">
        <h2 className="eyebrow" style={{ margin: 0 }}>{period === "mesi" ? `${monthLabel(view.range.from)} – ${monthLabel(view.range.to)}` : PERIODS.find(p => p.key === period).title}</h2>
        <div className="seg" role="tablist" aria-label="Periodo dei grafici">
          {PERIODS.map(p => (
            <button key={p.key} type="button" role="tab" className="seg-btn" aria-selected={p.key === period} onClick={() => setPeriod(p.key)}>{p.label}</button>
          ))}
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
      </div>
      <section className="card pv-summary" aria-label="Riepilogo del periodo">
        <div><small>Peso</small><strong className="num">{view.summary.weightLast === null ? "—" : `${fmt(view.summary.weightLast)} kg`}</strong>
          <span className="muted">{view.summary.weightFirst !== null && view.summary.weightLast !== null && view.summary.weightFirst !== view.summary.weightLast
            ? `${view.summary.weightLast > view.summary.weightFirst ? "+" : "−"}${fmt(Math.abs(view.summary.weightLast - view.summary.weightFirst))} kg nel periodo` : "nel periodo"}</span></div>
        <div><small>Passi</small><strong className="num">{view.summary.steps === null ? "—" : int(view.summary.steps)}</strong><span className="muted">media al giorno</span></div>
        <div><small>Sonno</small><strong className="num">{view.summary.sleep === null ? "—" : `${fmt(view.summary.sleep)} h`}</strong><span className="muted">a notte</span></div>
        <div><small>Sedute</small><strong className="num">{view.summary.done}</strong><span className="muted">{`${fmt(view.summary.done / view.summary.weeks)} a settimana`}</span></div>
      </section>
      <div className="chart-grid">
      <section aria-label="Peso">
        <h2 className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Peso medio settimanale (kg)</h2>
        <LineChart label="Peso medio settimanale" unit="kg" points={pts(view.weight)} raw={dailyPoints(data.entries, "weight").map(p => ({ x: p.day, value: p.value }))} />
      </section>
      <section aria-label="Passi">
        <h2 className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Passi, media giornaliera</h2>
        <LineChart label="Passi medi" decimals={0} points={pts(view.steps)} />
      </section>
      <section aria-label="Sonno">
        <h2 className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Ore di sonno, media</h2>
        <LineChart label="Ore di sonno" unit="h" points={pts(view.sleep)} />
      </section>
      <section aria-label="Sedute">
        <h2 className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Sedute fatte per settimana</h2>
        <BarChart label="Sedute per settimana" bars={view.workouts.map(w => ({ x: w.weekEnd, value: w.done, note: w.skipped ? `${w.skipped} saltate` : "" }))} />
      </section>
      </div>
      {view.lifts.length > 0 && (
        <section aria-label="Carichi">
          <h2 className="eyebrow" style={{ margin: "0 0 0.5rem" }}>Carichi, serie migliore per seduta</h2>
          <ul className="lines">
            {view.lifts.map(l => (
              <li key={l.name} className="lift-row">
                <span className="name">{l.name}</span>
                <span className="spark"><Sparkline points={l.points} label={`${l.name} da ${l.first} a ${l.last} kg`} /></span>
                <span className="num" style={{ minWidth: "6.5rem", textAlign: "right" }}>{fmt(l.first, l.first % 1 ? 1 : 0)} → {fmt(l.last, l.last % 1 ? 1 : 0)} kg</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
