import { useEffect, useMemo, useState } from "react";
import { ChevronRight, Search, Trophy } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { LineChart } from "../progress/Charts.jsx";
import { formatDay } from "../../lib/format.js";
import { normalize } from "../../lib/exerciseCatalog.js";
import { repsUnit } from "../../lib/timedSets.js";
import { METRICS, exerciseHistory, exerciseList, historyPoints } from "../../lib/exerciseHistory.js";
import { loadWorkouts } from "./trainingApi.js";

const kg = v => (v == null ? "—" : String(Math.round(v * 10) / 10).replace(".", ","));
const setText = s => `${s.load ? kg(s.load) : "0"}×${repsUnit(s)}`;

// Pannello di un esercizio: grafico (carico, 1RM stimato, volume, ripetizioni), record e sedute.
export function ExerciseHistorySheet({ open, name, data, onClose }) {
  const [metric, setMetric] = useState("load");
  const h = useMemo(() => (name ? exerciseHistory(data.workouts, data.sets, name) : null), [data, name]);
  if (!h) return null;
  const bodyweight = h.sessions.every(s => !s.top.load);
  // A tempo (plank): niente massimale né volume, e il grafico delle ripetizioni è quello dei secondi.
  const timed = h.sessions.every(s => s.timed);
  const metrics = METRICS.filter(m => (!bodyweight || m.key === "reps") && (!timed || m.key === "load" || m.key === "reps"))
    .map(m => (timed && m.key === "reps" ? { ...m, label: "Secondi", title: "Secondi totali", unit: "s" } : m));
  const current = metrics.some(m => m.key === metric) ? metric : metrics[0].key;
  const m = metrics.find(x => x.key === current);
  const points = historyPoints(h.sessions, current);
  const r = h.records;
  return (
    <Sheet open={open} onClose={onClose} title={name} wide>
      <div className="xh">
        {metrics.length > 1 && (
          <div className="seg" role="radiogroup" aria-label="Cosa mostrare nel grafico">
            {metrics.map(x => (
              <button key={x.key} type="button" role="radio" className="seg-btn" aria-checked={current === x.key} aria-selected={current === x.key} onClick={() => setMetric(x.key)}>{x.label}</button>
            ))}
          </div>
        )}
        {points.length >= 2 ? <LineChart points={points} decimals={1} unit={m.unit} label={`${name}, ${m.title.toLowerCase()}`} />
          : <p className="muted">Il grafico compare dalla seconda seduta.</p>}
        <dl className="xh-records">
          {!bodyweight && r.load && <div><dt><Trophy size={14} strokeWidth={1.75} aria-hidden="true" />Più pesante</dt><dd className="num">{kg(r.load.top.load)} kg × {repsUnit(r.load.top)}</dd><dd className="muted">{formatDay(r.load.day)}</dd></div>}
          {!bodyweight && r.e1rm && <div><dt>1RM stimato</dt><dd className="num">{kg(r.e1rm.e1rm)} kg</dd><dd className="muted">{formatDay(r.e1rm.day)}</dd></div>}
          {r.reps && <div><dt>{r.reps.timed ? "Più secondi" : "Più ripetizioni"}</dt><dd className="num">{Math.max(...r.reps.sets.map(s => s.reps || 0))}</dd><dd className="muted">{formatDay(r.reps.day)}</dd></div>}
          <div><dt>Sedute</dt><dd className="num">{h.sessions.length}</dd><dd className="muted">dal {formatDay(h.sessions[0].day)}</dd></div>
        </dl>
        <h3 className="ios-header">Sedute</h3>
        <ul className="ios-group xh-list">
          {[...h.sessions].reverse().map((s, i, all) => {
            const before = all[i + 1];
            const diff = before && s.top.load != null && before.top.load != null ? s.top.load - before.top.load : 0;
            return (
              <li key={s.workoutId} className="ios-row">
                <span className="ios-label">{formatDay(s.day)}<small className="num">{s.sets.map(setText).join(" · ")}</small></span>
                {diff !== 0 && <span className={`num xh-diff ${diff > 0 ? "up" : "down"}`}>{diff > 0 ? "+" : "−"}{kg(Math.abs(diff))} kg</span>}
              </li>
            );
          })}
        </ul>
        <p className="muted hint">Solo serie allenanti delle sedute completate. 1RM stimato con la formula di Epley, fino a 12 ripetizioni.</p>
      </div>
    </Sheet>
  );
}

// Elenco degli esercizi fatti, con ricerca: toccando un esercizio si apre il suo storico (atleta e coach).
export default function ExerciseHistory({ athleteId }) {
  const [data, setData] = useState(undefined);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);
  useEffect(() => { loadWorkouts(athleteId, 200).then(setData).catch(() => setData({ workouts: [], sets: [] })); }, [athleteId]);
  const list = useMemo(() => (data ? exerciseList(data.workouts, data.sets) : []), [data]);
  if (data === undefined) return <p className="muted">Caricamento…</p>;
  if (!list.length) return <div className="notice">Lo storico per esercizio compare dopo la prima seduta completata.</div>;
  const words = normalize(query).split(" ").filter(Boolean);
  const shown = list.filter(e => words.every(w => normalize(e.name).includes(w)));
  return (
    <div className="xh-home">
      <label className="ios-search">
        <Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input type="search" placeholder="Cerca un esercizio" aria-label="Cerca un esercizio" value={query} onChange={e => setQuery(e.target.value)} />
      </label>
      <ul className="ios-group">
        {shown.map(e => (
          <li key={e.name}>
            <button type="button" className="ios-row" onClick={() => setOpen(e.name)}>
              <span className="ios-label">{e.name}<small>{e.count} {e.count === 1 ? "seduta" : "sedute"} · ultima {formatDay(e.last)}</small></span>
              {e.top?.load > 0 && <span className="ios-value num">{kg(e.top.load)} kg</span>}
              <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
            </button>
          </li>
        ))}
        {!shown.length && <li className="ios-row muted">Nessun esercizio con questo nome.</li>}
      </ul>
      <ExerciseHistorySheet open={Boolean(open)} name={open} data={data} onClose={() => setOpen(null)} />
    </div>
  );
}
