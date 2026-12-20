// Stato dei pasti di un giorno nella Dashboard dell'atleta.
// I pasti non segnati si danno per fatti dall'orario; un'alternativa scelta (già nel piano o fuori piano)
// lascia il pasto fatto. Oggi conta i pasti già fatti (Nave 10/12: prima oggi restava sempre "da fare").
import { buildDay } from "./dayPlan.js";
import { dayTypeFor } from "./fiber/planDay.js";

export function foodDayState({ day, today, content, overrides = [], logs = [], times = {}, now = new Date() }) {
  if (!content) return { food: "none", planned: 0, skipped: 0, done: 0 };
  const date = new Date(`${day}T12:00:00`);
  const type = dayTypeFor(content, date, overrides);
  const planned = type?.meals?.length || 0;
  if (!planned) return { food: "none", planned, skipped: 0, done: 0 };
  const mine = logs.filter(l => l.day === day);
  const skipped = mine.filter(l => l.kind === "meal" && l.status === "skipped").length;
  if (day > today) return { food: "todo", planned, skipped, done: 0 };
  // Un pasto lasciato «non ancora fatto» (spunta tolta e mai rimessa) non conta come mangiato.
  const open = mine.filter(l => l.kind === "meal" && l.status === "open").length;
  if (day < today) return { food: skipped ? (skipped >= planned ? "skip" : "half") : open ? "half" : "full", planned, skipped, done: Math.max(0, planned - skipped - open) };
  const meals = buildDay({ content, date: now, now, times, logs: mine, overrides }).items.filter(i => i.kind === "meal");
  const done = meals.filter(i => i.done).length;
  const total = meals.length || planned;
  const food = skipped >= total ? "skip" : skipped ? "half" : done >= total ? "full" : done ? "half" : "todo";
  return { food, planned: total, skipped, done };
}
