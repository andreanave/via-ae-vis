import { useEffect, useState } from "react";
import { Dumbbell, Pill } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { DEFAULT_TRAINING_TIME, dayOnlyTimes, isWorkoutMeal, mealTime, mealTimeKey, toMinutes, withDayTimes } from "../../lib/dayPlan.js";
import { todayIso } from "../../lib/format.js";
import { loadDayTimes, saveDayTimes } from "../nutrition/mealLogApi.js";

const fromMinutes = m => {
  const v = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};
const isIntra = name => /intra/i.test(name || "");

// Sposta l'allenamento di oggi (Nave 7/12: "oggi mi alleno al mattino invece che la sera").
// Vale solo per oggi. Gli integratori dell'allenamento e l'intra-workout vanno con la seduta; i pasti restano
// dove sono, ma l'atleta può spostarli o scambiarli qui (per esempio pre-workout e spuntino del mattino).
export default function MoveTrainingSheet({ open, onClose, athleteId, times = {}, meals = [], items = [], onChanged }) {
  const today = todayIso();
  const usualTraining = times.training || DEFAULT_TRAINING_TIME;
  const own = dayOnlyTimes(times, today);
  const list = meals.filter(m => !isIntra(m.name));
  const usualOf = m => mealTime(m, times);
  const [training, setTraining] = useState(usualTraining);
  const [mealAt, setMealAt] = useState({});
  const [state, setState] = useState("idle");

  useEffect(() => {
    if (!open) return;
    setTraining(own.training || usualTraining);
    setMealAt(Object.fromEntries(list.map(m => [mealTimeKey(m), own[mealTimeKey(m)] || usualOf(m)])));
    setState("idle");
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const delta = (toMinutes(training) ?? 0) - (toMinutes(usualTraining) ?? 0);
  const followers = [
    ...items.filter(i => i.kind === "supplement" && i.workout).map(i => i.title),
    ...meals.filter(m => isIntra(m.name)).map(m => m.name),
  ];
  const sorted = [...list].sort((a, b) => (toMinutes(mealAt[mealTimeKey(a)]) ?? 0) - (toMinutes(mealAt[mealTimeKey(b)]) ?? 0));
  const setMeal = (m, v) => v && setMealAt(s => ({ ...s, [mealTimeKey(m)]: v }));
  const swap = (a, key) => {
    const b = list.find(m => mealTimeKey(m) === key);
    if (!b) return;
    setMealAt(s => ({ ...s, [mealTimeKey(a)]: s[mealTimeKey(b)], [mealTimeKey(b)]: s[mealTimeKey(a)] }));
  };
  const changed = training !== usualTraining || list.some(m => mealAt[mealTimeKey(m)] !== usualOf(m));

  const write = async changes => {
    setState("saving");
    try {
      // Si riparte dagli orari salvati adesso: un'altra pagina può averli cambiati nel frattempo.
      const fresh = await loadDayTimes(athleteId);
      await saveDayTimes(athleteId, withDayTimes(fresh, today, changes));
      setState("idle");
      onChanged?.();
      onClose();
    } catch { setState("error"); }
  };
  const save = e => {
    e.preventDefault();
    const changes = {};
    if (training !== usualTraining) changes.training = training;
    for (const m of list) if (mealAt[mealTimeKey(m)] !== usualOf(m)) changes[mealTimeKey(m)] = mealAt[mealTimeKey(m)];
    write(changes);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Sposta l'allenamento">
      <form className="stack move-training" onSubmit={save}>
        <p className="muted hint" style={{ margin: 0 }}>Vale solo per oggi: da domani tornano gli orari di sempre.</p>
        <div className="ios-group">
          <label className="ios-row move-row" htmlFor="move-training-time">
            <Dumbbell size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="ios-label"><strong>Allenamento oggi</strong><small>Di solito alle <span className="num">{usualTraining}</span></small></span>
            <input id="move-training-time" type="time" className="input num move-time" value={training} onChange={e => e.target.value && setTraining(e.target.value)} />
          </label>
          {followers.length > 0 && (
            <div className="ios-row move-row">
              <Pill size={18} strokeWidth={1.75} aria-hidden="true" />
              <span className="ios-label"><strong>Si spostano con la seduta</strong><small>{followers.join(", ")}</small></span>
            </div>
          )}
        </div>

        {list.length > 0 && (
          <>
            <h3 className="ios-header">Pasti di oggi</h3>
            <p className="muted hint" style={{ margin: 0 }}>Restano al loro orario. Se ti torna comodo, spostali o scambiali solo per oggi.</p>
            <ul className="ios-group move-meals">
              {sorted.map(m => {
                const key = mealTimeKey(m);
                const moved = mealAt[key] !== usualOf(m);
                const follow = fromMinutes((toMinutes(usualOf(m)) ?? 0) + delta);
                return (
                  <li key={m.key} className="ios-row move-row move-meal">
                    <span className="ios-label"><strong>{m.name}</strong>
                      <small>{moved ? <>Di solito alle <span className="num">{usualOf(m)}</span></> : "Orario di sempre"}</small>
                      <span className="move-actions">
                        <select className="move-swap" aria-label={`Scambia ${m.name} con un altro pasto`} value="" onChange={e => swap(m, e.target.value)}>
                          <option value="">Scambia con…</option>
                          {list.filter(o => o !== m).map(o => <option key={o.key} value={mealTimeKey(o)}>{o.name} ({mealAt[mealTimeKey(o)]})</option>)}
                        </select>
                        {isWorkoutMeal(m.name) && delta !== 0 && mealAt[key] !== follow && (
                          <button type="button" className="btn link move-follow" onClick={() => setMeal(m, follow)}>Segui l'allenamento ({follow})</button>
                        )}
                      </span>
                    </span>
                    <input type="time" className="input num move-time" aria-label={`Orario di ${m.name} oggi`} value={mealAt[key] || ""} onChange={e => setMeal(m, e.target.value)} />
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a salvare: controlla la connessione e riprova.</p>}
        <button type="submit" className="btn lg block" disabled={state === "saving" || !changed && !Object.keys(own).length}>
          {state === "saving" ? "Salvo…" : "Salva gli orari di oggi"}
        </button>
        {Object.keys(own).length > 0 && (
          <button type="button" className="btn ghost block" disabled={state === "saving"} onClick={() => write({})}>Torna agli orari di sempre</button>
        )}
      </form>
    </Sheet>
  );
}
