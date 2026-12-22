import { useEffect, useState } from "react";
import { Check, Pill } from "lucide-react";
import { buildDay } from "../../lib/dayPlan.js";
import { todayIso } from "../../lib/format.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { deleteMealLog, loadDayTimes, loadMealLogs, saveMealLog, setSupplementTaken } from "../nutrition/mealLogApi.js";

// Integratori pre/intra/post allenamento dentro la seduta (prove iPhone 5/12 sera): si vedono qui e si spuntano
// come presi, invece di arrivare come promemoria a orario. Anche il pasto "intra-workout" del piano, se c'è.
export default function WorkoutSupplements({ athleteId, readOnly, onPending }) {
  const [state, setState] = useState(null);
  const [busy, setBusy] = useState(null);
  const [version, setVersion] = useState(0);
  const day = todayIso();

  useEffect(() => {
    let active = true;
    Promise.all([loadActivePlan(athleteId).catch(() => null), loadMealLogs(athleteId, day).catch(() => []), loadDayTimes(athleteId).catch(() => ({}))])
      .then(([plan, logs, times]) => active && setState({ plan, logs, times }));
    return () => { active = false; };
  }, [athleteId, day, version]);

  const items = state?.plan?.content ? buildDay({ content: state.plan.content, times: state.times, logs: state.logs, training: { kind: "resume" } }).items
    .filter(i => (i.kind === "supplement" && i.workout) || (i.kind === "meal" && /intra/i.test(i.title))) : [];
  const isTaken = i => (i.kind === "meal" ? state.logs.some(l => l.kind === "meal" && l.item_key === i.meal.key && l.status === "done") : i.done);
  // Quelli non ancora spuntati, per l'avviso di fine seduta (Nave 22/12).
  const pending = JSON.stringify(items.filter(i => !isTaken(i)).map(i => i.title));
  useEffect(() => { onPending?.(JSON.parse(pending)); }, [pending]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!items.length) return null;

  const toggle = async item => {
    if (readOnly) return;
    setBusy(item.id);
    try {
      if (item.kind === "supplement") {
        await setSupplementTaken({ athleteId, day, item, taken: !item.done, logs: state.logs, planId: state.plan.id });
      } else {
        const log = state.logs.find(l => l.kind === "meal" && l.item_key === item.meal.key);
        if (log?.status === "done") await deleteMealLog(log);
        else await saveMealLog({ athleteId, day, kind: "meal", key: item.meal.key, name: item.title, planId: state.plan.id });
      }
      setVersion(v => v + 1);
    } finally { setBusy(null); }
  };

  return (
    <section className="gym-supps" aria-label="Integrazione per l'allenamento">
      <span className="gym-supps-title"><Pill size={14} strokeWidth={2} aria-hidden="true" />Integrazione per l'allenamento</span>
      <ul>
        {items.map(i => {
          const taken = isTaken(i);
          return (
            <li key={i.id}>
              <button type="button" className={`gym-supp${taken ? " on" : ""}`} aria-pressed={taken} disabled={readOnly || Boolean(busy)} onClick={() => toggle(i)}>
                <span className={`ios-tick${taken ? " on" : ""}`} aria-hidden="true">{taken && <Check size={14} strokeWidth={3} />}</span>
                <span className="gym-supp-text"><strong>{i.title}</strong>{(i.moment || i.detail) && <small>{i.kind === "meal" ? i.detail : i.moment}</small>}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
