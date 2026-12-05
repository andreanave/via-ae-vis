import { useEffect, useState } from "react";
import { buildDay, supplementReminders } from "../../lib/dayPlan.js";
import { todayIso } from "../../lib/format.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { loadDayTimes, loadMealLogs } from "../nutrition/mealLogApi.js";

// Integratori da prendere adesso (da 30 minuti prima fino a "Preso"): per il pallino sulla scheda
// Nutrizione (vocale Nave 5/12). Si ricalcola ogni minuto e quando l'app torna in primo piano.
// refreshKey (per esempio la pagina aperta): quando cambia, i dati si rileggono.
export function useSupplementDue(athleteId, enabled = true, refreshKey = "") {
  const [base, setBase] = useState(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!enabled || !athleteId) return undefined;
    let active = true;
    Promise.all([
      loadActivePlan(athleteId).catch(() => null),
      loadMealLogs(athleteId, todayIso()).catch(() => []),
      loadDayTimes(athleteId).catch(() => ({})),
    ]).then(([plan, logs, times]) => active && setBase({ plan, logs, times }));
    return () => { active = false; };
  }, [athleteId, enabled, tick, refreshKey]);

  useEffect(() => {
    if (!enabled) return undefined;
    const id = setInterval(() => setTick(t => t + 1), 60000);
    const onVis = () => { if (document.visibilityState === "visible") setTick(t => t + 1); };
    document.addEventListener("visibilitychange", onVis);
    return () => { clearInterval(id); document.removeEventListener("visibilitychange", onVis); };
  }, [enabled]);

  if (!base?.plan?.content) return 0;
  const day = buildDay({ content: base.plan.content, times: base.times, logs: base.logs });
  return supplementReminders(day.items).due.length;
}
