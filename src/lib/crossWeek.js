// Incrocio settimanale per il coach (vocale 4/12): data di invio del report, peso, sonno, passi, sedute
// e calorie/macro del piano alimentare valido in quella settimana (valori del piano, non quanto mangiato).
import { addDays } from "./checkinMath.js";
import { weeklySeries, workoutsPerWeek } from "./progress.js";
import { dayTypeFor } from "./fiber/planDay.js";

const MACROS = ["kcal", "protein", "carbs", "fat"];

// Piano valido in una data: l'ultimo attivato entro quel giorno (attivo o poi archiviato).
export const planAt = (plans, iso) => plans
  .filter(p => p.status !== "draft" && (p.valid_from || p.activated_at?.slice(0, 10) || p.created_at?.slice(0, 10)) <= iso)
  .sort((a, b) => (b.valid_from || b.activated_at || "").localeCompare(a.valid_from || a.activated_at || ""))[0] || null;

// Media dei 7 giorni della settimana secondo la distribuzione A/B del piano.
export function plannedWeek(content, weekEnd) {
  if (!content?.dayTypes?.length) return null;
  const sums = Object.fromEntries(MACROS.map(k => [k, 0]));
  let days = 0;
  for (let i = 0; i < 7; i++) {
    const day = dayTypeFor(content, new Date(`${addDays(weekEnd, -i)}T12:00:00`));
    const t = day?.printed;
    if (!t || !Number.isFinite(Number(t.kcal))) continue;
    MACROS.forEach(k => { sums[k] += Number(t[k]) || 0; });
    days += 1;
  }
  return days ? Object.fromEntries(MACROS.map(k => [k, Math.round(sums[k] / days)])) : null;
}

export function crossWeeks({ entries = [], workouts = [], weeklies = [], plans = [], today, weekday = 0, weeks = 12 }) {
  const opts = { today, weekday, weeks };
  const weight = weeklySeries(entries, "weight", opts);
  const sleep = weeklySeries(entries, "sleep_hours", opts);
  const steps = weeklySeries(entries, "steps", opts);
  const stress = weeklySeries(entries, "stress", opts);
  const fatigue = weeklySeries(entries, "fatigue", opts);
  const done = workoutsPerWeek(workouts, opts);
  // Volume allenante della settimana (Nave 19/12): kg × ripetizioni delle serie allenanti delle sedute fatte.
  const volumeOf = end => {
    const start = addDays(end, -6);
    const list = workouts.filter(w => w.status === "done" && w.performed_on >= start && w.performed_on <= end && w.volume != null);
    return list.length ? Math.round(list.reduce((t, w) => t + w.volume, 0)) : null;
  };
  return weight.map((w, i) => {
    const end = w.weekEnd;
    const report = weeklies.find(x => x.week_end === end && x.status === "confirmed");
    const plan = planAt(plans, end);
    return {
      weekEnd: end,
      reportAt: report?.confirmed_at || null,
      weight: w.value, sleep: sleep[i].value, steps: steps[i].value, workouts: done[i].done,
      stress: stress[i].value, fatigue: fatigue[i].value, volume: volumeOf(end),
      plan: plan ? plannedWeek(plan.content, end) : null,
      planTitle: plan ? `${plan.title || "Piano"} v${plan.version ?? ""}`.trim() : null,
    };
  });
}
