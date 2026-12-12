import { useEffect, useState } from "react";
import { Dumbbell, Pill } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { DEFAULT_TRAINING_TIME, dayOnlyTimes, isWorkoutMeal, isWorkoutSupplement, mealTime, mealTimeKey, suppTimeKey, toMinutes, withDayTimes } from "../../lib/dayPlan.js";
import { altKey, supplementsFor, withAlternation } from "../../lib/fiber/planDay.js";
import { todayIso } from "../../lib/format.js";
import { rotationShiftFor, shiftIdFor, usualTimesFor, variantLabelFor, variantsOf, withShiftPick } from "../../lib/dayVariants.js";
import { loadDayTimes, saveDayTimes } from "../nutrition/mealLogApi.js";

const fromMinutes = m => {
  const v = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};
const isIntra = name => /intra/i.test(name || "");

// Orari di oggi (Nave 7/12 e 8/12): allenamento, pasti e integratori spostati solo per oggi, per esempio
// "mi sono allenato alle 12, lo spuntino l'ho fatto alle 11 e pranzo alle 14:45". Gli integratori dell'allenamento
// e l'intra-workout vanno con la seduta; i pasti restano dove sono finché l'atleta non li sposta o li scambia.
// Gli integratori a giorni alterni si possono spostare di un giorno: da lì in poi l'alternanza riparte.
export default function TodayTimesSheet({ open, onClose, athleteId, times: saved = {}, meals = [], items = [], content = null, training: hasTraining = true, focus = null, onChanged }) {
  const today = todayIso();
  // Turni di lavoro (Nave 10/12): oggi si può dire che turno si fa; gli orari "di sempre" diventano quelli del turno.
  const shifts = variantsOf(saved).filter(v => v.kind === "shift");
  const savedShift = shiftIdFor(saved, today) || "none";
  const [shift, setShift] = useState(savedShift);
  const times = shifts.length && shift !== savedShift ? withShiftPick(saved, today, shift) : saved;
  const usual = usualTimesFor(times, today);
  const variantLabel = variantLabelFor(times, today);
  const usualTraining = usual.training || DEFAULT_TRAINING_TIME;
  const own = dayOnlyTimes(times, today);
  const list = meals.filter(m => !isIntra(m.name));
  const usualOf = m => mealTime(m, usual);
  // Integratori presi tutto insieme e non legati alla seduta: si spostano solo per oggi (quelli divisi in più
  // momenti si regolano da Nutrizione › Integrazione).
  const supps = items.filter(i => i.kind === "supplement" && !i.workout && !i.part);
  const usualSupp = i => usual[suppTimeKey(i.name)] || i.time;
  // Integratori a giorni alterni, uno per prodotto (D3 e K2 nella stessa capsula vanno insieme).
  const alternate = (() => {
    const seen = new Map();
    for (const s of supplementsFor(content, new Date(), times)) {
      if (s.schedule !== "alternate" || isWorkoutSupplement(s)) continue;
      const k = altKey(s);
      if (seen.has(k)) seen.get(k).names.push(s.name);
      else seen.set(k, { key: k, supplement: s, names: [s.name], today: s.today });
    }
    return [...seen.values()];
  })();
  const [training, setTraining] = useState(usualTraining);
  const [mealAt, setMealAt] = useState({});
  const [suppAt, setSuppAt] = useState({});
  const [altOn, setAltOn] = useState({});
  const [state, setState] = useState("idle");

  useEffect(() => {
    if (!open) return;
    setShift(savedShift);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  // All'apertura e quando cambia il turno di oggi, si riparte dagli orari di quel turno.
  useEffect(() => {
    if (!open) return;
    setTraining(own.training || usualTraining);
    setMealAt(Object.fromEntries(list.map(m => [mealTimeKey(m), own[mealTimeKey(m)] || usualOf(m)])));
    setSuppAt(Object.fromEntries(supps.map(i => [suppTimeKey(i.name), own[suppTimeKey(i.name)] || usualSupp(i)])));
    setAltOn(Object.fromEntries(alternate.map(a => [a.key, a.today])));
    setState("idle");
  }, [open, shift]); // eslint-disable-line react-hooks/exhaustive-deps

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
  const altChanged = alternate.filter(a => altOn[a.key] !== a.today);
  const changed = training !== usualTraining || list.some(m => mealAt[mealTimeKey(m)] !== usualOf(m))
    || supps.some(i => suppAt[suppTimeKey(i.name)] !== usualSupp(i)) || altChanged.length > 0 || shift !== savedShift;

  const write = async (changes, alt = []) => {
    setState("saving");
    try {
      // Si riparte dagli orari salvati adesso: un'altra pagina può averli cambiati nel frattempo.
      let fresh = await loadDayTimes(athleteId);
      for (const a of alt) fresh = withAlternation(fresh, a.supplement, today, altOn[a.key]);
      // Turno di oggi: se è quello della rotazione non serve scriverlo.
      if (shift !== savedShift) fresh = withShiftPick(fresh, today, shift === (rotationShiftFor(fresh, today) || "none") ? null : shift);
      await saveDayTimes(athleteId, withDayTimes(fresh, today, changes));
      setState("idle");
      onChanged?.();
      onClose();
    } catch { setState("error"); }
  };
  const save = e => {
    e.preventDefault();
    // Gli orari di oggi che questo pannello non mostra (per esempio aperto da un pasto, senza integratori) restano.
    const shown = new Set(["training", ...list.map(mealTimeKey), ...supps.map(i => suppTimeKey(i.name))]);
    const changes = Object.fromEntries(Object.entries(own).filter(([k]) => !shown.has(k)));
    if (training !== usualTraining) changes.training = training;
    for (const m of list) if (mealAt[mealTimeKey(m)] !== usualOf(m)) changes[mealTimeKey(m)] = mealAt[mealTimeKey(m)];
    for (const i of supps) if (suppAt[suppTimeKey(i.name)] !== usualSupp(i)) changes[suppTimeKey(i.name)] = suppAt[suppTimeKey(i.name)];
    write(changes, altChanged);
  };

  return (
    <Sheet open={open} onClose={onClose} title="Orari di oggi">
      <form className="stack move-training" onSubmit={save}>
        <p className="muted hint" style={{ margin: 0 }}>Vale solo per oggi: da domani tornano gli orari di sempre. Un pasto con l'orario passato conta come fatto.</p>
        {variantLabel && <p className="notice move-variant" role="status" style={{ margin: 0 }}>Oggi valgono gli orari «{variantLabel}».</p>}
        {shifts.length > 0 && (
          <div className="ios-group">
            <div className="ios-row move-row move-alt">
              <span className="ios-label"><strong>Turno di oggi</strong><small>Cambia gli orari di oggi con quelli del turno.</small></span>
              <div className="seg move-seg" role="radiogroup" aria-label="Turno di oggi">
                {[...shifts.map(v => [v.id, v.name]), ["none", "Nessuno"]].map(([id, label]) => (
                  <button key={id} type="button" role="radio" className="seg-btn" aria-checked={shift === id} onClick={() => setShift(id)}>{label}</button>
                ))}
              </div>
            </div>
          </div>
        )}
        {hasTraining && <div className="ios-group">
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
        </div>}

        {list.length > 0 && (
          <>
            <h3 className="ios-header">Pasti di oggi</h3>
            <p className="muted hint" style={{ margin: 0 }}>Cambia l'orario o scambia due pasti, solo per oggi.</p>
            <ul className="ios-group move-meals">
              {sorted.map(m => {
                const key = mealTimeKey(m);
                const moved = mealAt[key] !== usualOf(m);
                const follow = fromMinutes((toMinutes(usualOf(m)) ?? 0) + delta);
                return (
                  <li key={m.key} className={`ios-row move-row move-meal${focus && mealTimeKey(focus) === key ? " focus" : ""}`}>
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

        {(supps.length > 0 || alternate.length > 0) && (
          <>
            <h3 className="ios-header">Integratori di oggi</h3>
            <ul className="ios-group move-meals">
              {supps.map(i => {
                const key = suppTimeKey(i.name);
                const moved = suppAt[key] !== usualSupp(i);
                return (
                  <li key={i.id} className="ios-row move-row move-meal">
                    <Pill size={18} strokeWidth={1.75} aria-hidden="true" />
                    <span className="ios-label"><strong>{i.name}</strong>
                      <small>{moved ? <>Di solito alle <span className="num">{usualSupp(i)}</span></> : i.moment || "Orario di sempre"}</small></span>
                    <input type="time" className="input num move-time" aria-label={`Orario di ${i.name} oggi`} value={suppAt[key] || ""}
                      onChange={e => e.target.value && setSuppAt(s => ({ ...s, [key]: e.target.value }))} />
                  </li>
                );
              })}
              {alternate.map(a => (
                <li key={a.key} className="ios-row move-row move-alt">
                  <Pill size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="ios-label"><strong>{a.names.join(" + ")}</strong>
                    <small>A giorni alterni. {altOn[a.key] !== a.today ? "Da oggi l'alternanza riparte da qui." : "Se il giorno non torna, spostalo."}</small></span>
                  <div className="seg move-seg" role="radiogroup" aria-label={`${a.names.join(" e ")} oggi`}>
                    {[[true, "Oggi sì"], [false, "Oggi no"]].map(([v, label]) => (
                      <button key={label} type="button" role="radio" className="seg-btn" aria-checked={altOn[a.key] === v}
                        onClick={() => setAltOn(s => ({ ...s, [a.key]: v }))}>{label}</button>
                    ))}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}

        {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non sono riuscito a salvare: controlla la connessione e riprova.</p>}
        <div className="sheet-cta">
          <button type="submit" className="btn lg block" disabled={state === "saving" || !changed && !Object.keys(own).length}>
            {state === "saving" ? "Salvo…" : "Salva gli orari di oggi"}
          </button>
        </div>
        {Object.keys(own).length > 0 && (
          <button type="button" className="btn ghost block" disabled={state === "saving"} onClick={() => write({})}>Torna agli orari di sempre</button>
        )}
      </form>
    </Sheet>
  );
}
