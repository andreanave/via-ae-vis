import { useEffect, useMemo, useState } from "react";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { mealsToReport, offPlanDay } from "../../lib/mealVariations.js";
import { loadMealLogs } from "./mealLogApi.js";
import PickerInput from "../../ui/PickerInput.jsx";

const PERIODS = [{ days: 7, label: "7 giorni" }, { days: 14, label: "14 giorni" }, { days: 30, label: "30 giorni" }, { days: 90, label: "3 mesi" }];
// Tipi di variazione (Nave 13/12: «filtri sulla tipologia di variazioni»).
export const VARIATION_TYPES = {
  skipped: "Pasti saltati",
  "off-plan": "Pasti fuori piano",
  extra: "Pasti extra",
  swap: "Alimenti fuori piano",
  quantity: "Quantità cambiate",
  composed: "Composti dall'atleta",
  "other-day": "Pasto di un altro giorno",
  recalibrated: "Ricalibrati",
  note: "Con una nota",
};
export const typesOf = ({ log, variations }) => [...new Set([...variations.map(v => v.kind), ...(log.note ? ["note"] : [])])];

// Per chi segue l'alimentazione: le variazioni vere dal piano (Nave 10/12), ora con periodo o date a scelta e
// filtri per tipo (Nave 13/12). Le alternative già previste dal piano non compaiono.
export default function MealDiary({ athleteId }) {
  const today = todayIso();
  const [period, setPeriod] = useState(7);
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [types, setTypes] = useState([]); // vuoto = tutti
  const [logs, setLogs] = useState(null);

  useEffect(() => {
    let active = true;
    setLogs(null);
    loadMealLogs(athleteId, from, to)
      .then(r => active && setLogs(r.filter(l => l.kind === "meal").sort((a, b) => b.day.localeCompare(a.day) || a.created_at.localeCompare(b.created_at))))
      .catch(() => active && setLogs([]));
    return () => { active = false; };
  }, [athleteId, from, to]);

  const all = useMemo(() => (logs ? mealsToReport(logs) : []), [logs]);
  const counts = useMemo(() => Object.fromEntries(Object.keys(VARIATION_TYPES).map(k => [k, all.filter(x => typesOf(x).includes(k)).length])), [all]);
  const shown = types.length ? all.filter(x => typesOf(x).some(t => types.includes(t))) : all;
  const days = [...new Set(shown.map(x => x.log.day))];
  const pickPeriod = d => { setPeriod(d); setFrom(addDays(today, -(d - 1))); setTo(today); };
  const toggle = k => setTypes(t => (t.includes(k) ? t.filter(x => x !== k) : [...t, k]));

  return (
    <section aria-labelledby="diary-title" className="meal-diary">
      <div className="md-head">
        <h2 id="diary-title" className="eyebrow" style={{ margin: 0 }}>Variazioni dal piano</h2>
        <div className="seg sm" role="group" aria-label="Periodo">
          {PERIODS.map(p => <button key={p.days} type="button" className="seg-btn" aria-pressed={period === p.days} onClick={() => pickPeriod(p.days)}>{p.label}</button>)}
          <button type="button" className="seg-btn" aria-pressed={period === 0} onClick={() => setPeriod(0)}>Date</button>
        </div>
      </div>
      {period === 0 && (
        <div className="md-dates">
          <label>Dal <PickerInput type="date" className="input" value={from} max={to} onCommit={setFrom} /></label>
          <label>al <PickerInput type="date" className="input" value={to} min={from} max={today} onCommit={setTo} /></label>
        </div>
      )}
      {all.length > 0 && (
        <div className="seg-scroll md-types" role="group" aria-label="Tipo di variazione">
          <button type="button" className="seg-chip" aria-pressed={types.length === 0} onClick={() => setTypes([])}>Tutte<span className="num">{all.length}</span></button>
          {Object.entries(VARIATION_TYPES).filter(([k]) => counts[k] > 0).map(([k, label]) => (
            <button key={k} type="button" className="seg-chip" aria-pressed={types.includes(k)} onClick={() => toggle(k)}>{label}<span className="num">{counts[k]}</span></button>
          ))}
        </div>
      )}
      {logs === null && <p className="muted">Caricamento del diario…</p>}
      {logs && shown.length === 0 && (
        <p className="muted" style={{ marginTop: 0 }}>{all.length ? "Nessuna variazione di questo tipo nel periodo." : "Nessuna variazione: l'atleta segue il piano. Le alternative già previste non vengono segnalate."}</p>
      )}
      {logs && shown.length > 0 && <p className="muted hint md-total">{shown.length} {shown.length === 1 ? "pasto" : "pasti"} con variazioni in {days.length} {days.length === 1 ? "giorno" : "giorni"}</p>}
      {days.map(day => (
        <div key={day} className="diary-day">
          <h3>{formatDay(day)}</h3>
          {(() => {
            // Pasti fuori piano ed extra del giorno (Nave 13/12): scostamento stimato rispetto al piano.
            const d = offPlanDay(logs.filter(l => l.day === day));
            if (!d.offPlan && !d.extras) return null;
            return (
              <p className="muted hint md-offplan" style={{ margin: "0 0 4px" }}>
                {[d.offPlan ? `${d.offPlan} fuori piano` : "", d.extras ? `${d.extras} extra` : ""].filter(Boolean).join(" · ")}
                {" · "}scostamento stimato <span className="num">{d.delta > 0 ? "+" : d.delta < 0 ? "−" : "±"}{Math.abs(d.delta)} kcal</span>
                {" "}rispetto al piano. Valori registrati dall'atleta, non presunti.
              </p>
            );
          })()}
          <ul className="lines">
            {shown.filter(x => x.log.day === day).map(({ log: l, variations }) => (
              <li key={l.id} style={{ display: "grid", gap: 2 }}>
                <strong style={{ fontWeight: 500 }}>{l.item_name}</strong>
                {variations.map((v, i) => <small key={i} className={["recalibrated", "quantity"].includes(v.kind) || v.kind === "other-day" ? "muted" : "freq-warn"}>{v.text}</small>)}
                {l.note && <small>«{l.note}»</small>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}
