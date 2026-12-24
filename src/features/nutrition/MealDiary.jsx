import { useEffect, useMemo, useState } from "react";
import { ChevronRight } from "lucide-react";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { mealsToReport } from "../../lib/mealVariations.js";
import { dayDetail, mealNames } from "../../lib/dayDetail.js";
import { signedKcal } from "../../lib/dayVariations.js";
import DayDetailSheet from "./DayDetailSheet.jsx";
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
// Un giorno per riga; toccandolo si apre il dettaglio in una finestra (Nave 24/12). day: giorno da aprire subito, da un avviso.
export default function MealDiary({ athleteId, day: askedDay = null, onDayClose }) {
  const [openDay, setOpenDay] = useState(askedDay);
  useEffect(() => { if (askedDay) setOpenDay(askedDay); }, [askedDay]);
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
  const byDay = useMemo(() => new Map([...new Set((logs || []).map(l => l.day))].map(d => [d, dayDetail(logs.filter(l => l.day === d))])), [logs]);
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
      {logs && shown.length > 0 && <p className="muted hint md-total">{days.length} {days.length === 1 ? "giorno diverso" : "giorni diversi"} dal piano. Tocca un giorno per i dettagli.</p>}
      {days.length > 0 && (
        <ul className="hf-rows md-days">
          {days.map(day => {
            const d = byDay.get(day), names = mealNames(d.meals.filter(m => shown.some(x => x.log.day === day && x.log.item_key === m.key) || (m.open && !types.length)));
            return (
              <li key={day}>
                <button type="button" className="hf-row" onClick={() => setOpenDay(day)}>
                  <span className="hf-row-text"><strong>{formatDay(day)}</strong>
                    {names && <small className="muted">{names}</small>}
                    {d.note && <small className="md-note">«{d.note}»</small>}</span>
                  {d.kcal !== null && <span className="num md-kcal">{signedKcal(d.kcal)}</span>}
                  <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      <DayDetailSheet athleteId={athleteId} day={openDay} logs={byDay.has(openDay) ? logs.filter(l => l.day === openDay) : null} onClose={() => { setOpenDay(null); onDayClose?.(); }} />
    </section>
  );
}
