import { useCallback, useEffect, useState } from "react";
import { todayIso } from "../../lib/format.js";
import { addDays, habitChoices } from "../../lib/kitchen/planDays.js";
import { loadActivePlan, loadDietNotes } from "../nutrition/nutritionApi.js";
import { makeAvoid } from "../../lib/kitchen/avoid.js";
import { loadMealLogs } from "../nutrition/mealLogApi.js";
import { loadPreps, loadYields } from "./kitchenApi.js";

// Dati della cucina: piano attivo, esclusioni (intolleranze e allergie), diario delle ultime 3 settimane (abitudini e porzioni mangiate), rese e meal prep.
export function useKitchen(athleteId) {
  const [state, setState] = useState(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let active = true;
    const today = todayIso();
    (async () => {
      const [plan, logs, yields, preps, diet] = await Promise.all([
        loadActivePlan(athleteId).catch(() => null),
        loadMealLogs(athleteId, addDays(today, -21), addDays(today, 7)).catch(() => []),
        loadYields(athleteId).catch(() => []),
        loadPreps(athleteId).catch(() => []),
        // undefined = non letta (errore): la cucina lo dice invece di fare finta che non ci siano esclusioni.
        loadDietNotes(athleteId).catch(() => undefined),
      ]);
      if (active) setState({ plan, content: plan?.content || null, logs, habits: habitChoices(logs), yields, preps, today,
        diet, dietUnknown: diet === undefined, avoid: makeAvoid(diet) });
    })();
    return () => { active = false; };
  }, [athleteId, version]);
  return { ...(state || {}), loading: !state, reload, setYields: yields => setState(s => ({ ...s, yields })) };
}
