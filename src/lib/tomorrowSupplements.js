// Integrazione di domani a confronto con oggi (Nave 23/12): stesso calcolo della giornata (buildDay), così valgono
// giorni alterni, giorni della settimana, dosi divise e orari scelti dall'atleta.
import { buildDay } from "./dayPlan.js";

const listFor = ({ content, times, date, overrides, dayType }) => buildDay({ content, times, overrides, date: new Date(`${date}T12:00:00`),
  now: new Date(`${date}T00:00:00`), logs: [], training: dayType?.training === false ? { kind: "rest" } : null })
  .items.filter(i => i.kind === "supplement");

// { rows: [{ key, name, dose, time, moment, workout, change }], dropped: [nomi], same }
// change: "new" (oggi no) | "dose" | "time" | null. dropped: quelli di oggi che domani non ci sono.
export function tomorrowSupplements({ content, times = {}, overrides = [], today, tomorrow, todayType, tomorrowType }) {
  const now = listFor({ content, times, overrides, date: today, dayType: todayType });
  const next = listFor({ content, times, overrides, date: tomorrow, dayType: tomorrowType });
  const byKey = new Map(now.map(i => [i.supplementKey, i]));
  const rows = next.map(i => {
    const t = byKey.get(i.supplementKey);
    const change = !t ? "new" : t.dose !== i.dose ? "dose" : !i.workout && t.time !== i.time ? "time" : null;
    return { key: i.supplementKey, name: i.name, dose: i.dose, time: i.time, moment: i.moment, workout: i.workout, change, before: t?.time || null };
  }).sort((a, b) => a.time.localeCompare(b.time));
  const names = new Set(rows.map(r => r.name));
  const dropped = [...new Set(now.map(i => i.name))].filter(n => !names.has(n));
  return { rows, dropped, same: !dropped.length && rows.every(r => !r.change) };
}
