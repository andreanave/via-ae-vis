import { useCallback, useEffect, useState } from "react";
import { todayIso } from "../../lib/format.js";
import { addDays, habitChoices } from "../../lib/kitchen/planDays.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { loadMealLogs } from "../nutrition/mealLogApi.js";
import { loadPreps, loadYields } from "./kitchenApi.js";

// Dati della cucina: piano attivo, diario delle ultime 3 settimane (abitudini e porzioni mangiate), rese e meal prep.
export function useKitchen(athleteId) {
  const [state, setState] = useState(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let active = true;
    const today = todayIso();
    (async () => {
      const [plan, logs, yields, preps] = await Promise.all([
        loadActivePlan(athleteId).catch(() => null),
        loadMealLogs(athleteId, addDays(today, -21), addDays(today, 7)).catch(() => []),
        loadYields(athleteId).catch(() => []),
        loadPreps(athleteId).catch(() => []),
      ]);
      if (active) setState({ plan, content: plan?.content || null, logs, habits: habitChoices(logs), yields, preps, today });
    })();
    return () => { active = false; };
  }, [athleteId, version]);
  return { ...(state || {}), loading: !state, reload, setYields: yields => setState(s => ({ ...s, yields })) };
}
