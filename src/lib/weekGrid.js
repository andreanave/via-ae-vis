// Settimana di tutti gli atleti del coach (Nave 11/12): sedute fatte, check-in del giorno e report settimanale,
// per vedere a colpo d'occhio chi è indietro e mandargli un sollecito in chat.
import { addDays } from "./checkinMath.js";
import { weekdayOf } from "./trainingRotation.js";

// Lunedì della settimana che contiene il giorno.
export const mondayOf = iso => addDays(iso, -((weekdayOf(iso) + 6) % 7));

export function buildWeekGrid({ athletes, workouts = [], entries = [], weeklies = [], programs = [], monday, today }) {
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
  const sunday = days[6];
  return athletes.map(a => {
    const training = a.modules.includes("training"), checkin = a.modules.includes("checkin");
    const program = programs.find(p => p.athlete_id === a.id && p.status === "active");
    const cells = days.map(day => {
      const w = workouts.filter(x => x.athlete_id === a.id && x.performed_on === day);
      const workout = w.some(x => x.status === "done") ? "done" : w.some(x => x.status === "skipped") ? "skipped" : w.length ? "open" : null;
      const mine = entries.filter(e => e.athlete_id === a.id && e.day === day && e.status === "done");
      return {
        day, future: day > today, today: day === today,
        planned: Boolean(training && program?.training_weekdays?.includes(weekdayOf(day))),
        workout: training ? workout : null,
        morning: checkin && mine.some(e => e.moment === "morning"),
        evening: checkin && mine.some(e => e.moment === "evening"),
      };
    });
    const past = cells.filter(c => c.day < today);
    const planned = cells.filter(c => c.planned).length;
    const done = cells.filter(c => c.workout === "done").length;
    const weekly = weeklies.find(x => x.athlete_id === a.id && x.week_end >= monday && x.week_end <= sunday);
    const weeklyDue = checkin && Boolean(weekly ? weekly.week_end < today : sunday < today);
    const missing = [];
    const missedWorkouts = training ? past.filter(c => c.planned && !c.workout).length : 0;
    if (missedWorkouts) missing.push(missedWorkouts === 1 ? "1 seduta" : `${missedWorkouts} sedute`);
    const noCheckin = checkin ? past.filter(c => !c.morning && !c.evening).length : 0;
    if (noCheckin) missing.push(noCheckin === 1 ? "il check-in di 1 giorno" : `i check-in di ${noCheckin} giorni`);
    if (weeklyDue && weekly?.status !== "confirmed") missing.push("il report settimanale");
    return {
      athlete: a, cells, planned, done, training, checkin,
      checkins: cells.filter(c => c.morning || c.evening).length,
      weekly: checkin ? (weekly?.status === "confirmed" ? "sent" : weekly ? "draft" : weeklyDue ? "missing" : "pending") : null,
      missing,
    };
  });
}

// Testo del sollecito per un atleta: {nome} e {manca} si riempiono da soli.
export const DEFAULT_NUDGE = "Ciao {nome}, questa settimana mi mancano {manca}. Riesci a recuperare? Se c'è qualcosa che non va scrivimi pure.";
export function nudgeText(template, name, missing) {
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} e ${missing.at(-1)}` : missing[0] || "alcune cose";
  return template.replaceAll("{nome}", name || "").replaceAll("{manca}", list).replace(/\s+,/g, ",").trim();
}
