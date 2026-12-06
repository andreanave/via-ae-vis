import { addDays } from "./checkinMath.js";
import { weekdayOf } from "./trainingRotation.js";

// "Oggi riposo" (prove iPhone 5/12 sera): oggi diventa giorno off per allenamento e alimentazione
// e i giorni seguenti scalano di uno: domani fa quello che avrebbe fatto oggi, e così via per una settimana.
export const SHIFT_DAYS = 7;

const find = (overrides, day) => (overrides || []).find(o => o.day === day);

// Com'era pensato un giorno prima dello spostamento: le scelte a mano restano, quelle di uno spostamento no.
const original = (day, weekdays, overrides) => {
  const o = find(overrides, day);
  if (o && o.source !== "shift") return { kind: o.kind, like_day: o.like_day || null, day_type: o.day_type || null };
  return { kind: (weekdays || []).includes(weekdayOf(day)) ? "training" : "rest", like_day: day, day_type: null };
};

export const shiftRows = ({ athleteId, today, weekdays, overrides }) => {
  const rows = [{ athlete_id: athleteId, day: today, kind: "rest", day_type: null, like_day: null, source: "shift" }];
  for (let n = 1; n <= SHIFT_DAYS; n++) {
    const day = addDays(today, n);
    const prev = original(addDays(today, n - 1), weekdays, overrides);
    rows.push({ athlete_id: athleteId, day, ...prev, source: "shift" });
  }
  return rows;
};

export const isShifted = (overrides, today) => find(overrides, today)?.source === "shift";

// Tipo di giorno alimentare scelto a mano per oggi: si porta dietro allenamento/riposo se il tipo lo dice.
export const dayTypeRow = ({ athleteId, day, dayType, current, plannedKind }) => ({
  athlete_id: athleteId, day, day_type: dayType.key,
  kind: dayType.training === true ? "training" : dayType.training === false ? "rest" : current?.kind || plannedKind || "rest",
  like_day: null, source: "manual",
});
