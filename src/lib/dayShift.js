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

// La riga che c'era prima dello spostamento (scelta a mano), da rimettere con "Annulla" (revisione 6/12:
// un giorno C scelto a mano tornava al giorno standard A).
const before = (overrides, day) => {
  const o = find(overrides, day);
  if (!o) return null;
  if (o.source === "shift") return o.prev || null;
  return { kind: o.kind, day_type: o.day_type || null, like_day: o.like_day || null, source: o.source || null };
};

export const shiftRows = ({ athleteId, today, weekdays, overrides }) => {
  const rows = [{ athlete_id: athleteId, day: today, kind: "rest", day_type: null, like_day: null, source: "shift", prev: before(overrides, today) }];
  for (let n = 1; n <= SHIFT_DAYS; n++) {
    const day = addDays(today, n);
    const prev = original(addDays(today, n - 1), weekdays, overrides);
    rows.push({ athlete_id: athleteId, day, ...prev, source: "shift", prev: before(overrides, day) });
  }
  return rows;
};

// Annulla: le righe dello spostamento tornano com'erano (se c'era una scelta a mano) o spariscono.
// Le scelte a mano fatte dopo lo spostamento hanno source 'manual' e non si toccano.
export const undoShift = shifted => ({
  restore: shifted.filter(r => r.prev).map(r => ({ athlete_id: r.athlete_id, day: r.day, kind: r.prev.kind,
    day_type: r.prev.day_type || null, like_day: r.prev.like_day || null, source: r.prev.source || null, prev: null })),
  remove: shifted.filter(r => !r.prev).map(r => r.day),
});

export const isShifted = (overrides, today) => find(overrides, today)?.source === "shift";

// Tipo di giorno alimentare scelto a mano per oggi: si porta dietro allenamento/riposo se il tipo lo dice.
export const dayTypeRow = ({ athleteId, day, dayType, current, plannedKind }) => ({
  athlete_id: athleteId, day, day_type: dayType.key,
  kind: dayType.training === true ? "training" : dayType.training === false ? "rest" : current?.kind || plannedKind || "rest",
  like_day: null, source: "manual",
});
