import { useEffect, useState } from "react";
import { todayIso } from "../../lib/format.js";
import { addDays, habitChoices } from "../../lib/kitchen/planDays.js";
import { tomorrowTasks } from "../../lib/kitchen/tomorrow.js";
import { makeAvoid } from "../../lib/kitchen/avoid.js";
import { loadMealLogs } from "../nutrition/mealLogApi.js";
import { loadDietNotes } from "../nutrition/nutritionApi.js";
import { loadPreps, loadYields } from "../kitchen/kitchenApi.js";

const doneKey = day => `via-ae-vis:stasera:${day}`;
const readDone = day => {
  try { return new Set(JSON.parse(localStorage.getItem(doneKey(day)) || "[]")); } catch { return new Set(); }
};

// Dalle 17: le cose da fare stasera per domani (freezer, ammollo), spuntabili. La spunta resta sul telefono.
export function useTonight(athleteId, content) {
  const [tasks, setTasks] = useState([]);
  const today = todayIso();
  const [done, setDone] = useState(() => readDone(today));
  const evening = new Date().getHours() >= 17;
  useEffect(() => {
    if (!content || !evening) { setTasks([]); return; }
    let active = true;
    Promise.all([
      loadMealLogs(athleteId, addDays(today, -21), today).catch(() => []),
      loadYields(athleteId).catch(() => []),
      loadPreps(athleteId).catch(() => []),
      loadDietNotes(athleteId).catch(() => null),
    ]).then(([logs, yields, preps, diet]) => {
      if (active) setTasks(tomorrowTasks({ content, day: addDays(today, 1), habits: habitChoices(logs), personal: yields, preps, avoid: makeAvoid(diet) }));
    });
    return () => { active = false; };
  }, [athleteId, content, evening, today]);
  const toggle = id => {
    const next = new Set(done);
    next.has(id) ? next.delete(id) : next.add(id);
    try { localStorage.setItem(doneKey(today), JSON.stringify([...next])); } catch { /* storage non disponibile */ }
    setDone(next);
  };
  return { tasks: tasks.map(t => ({ ...t, done: done.has(t.id) })), toggle };
}
