// Quale tipo di giorno (A, B...) vale in una data, secondo la distribuzione settimanale del piano.
export const weekdayIndex = date => (date.getDay() + 6) % 7; // lunedì = 0

const isoOf = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
const asDate = d => (typeof d === "string" ? new Date(`${d}T12:00:00`) : d);

// Con overrides (righe di schedule_overrides) vale quello che l'atleta ha deciso per quel giorno:
// il tipo scelto, oppure il giorno della settimana normale da cui è stato spostato, oppure riposo/allenamento.
export const dayTypeFor = (content, date = new Date(), overrides = []) => {
  const types = content?.dayTypes || [];
  const pattern = content?.weekPattern || [];
  const base = d => {
    const key = pattern.length === 7 ? pattern[weekdayIndex(asDate(d))] : null;
    return types.find(t => t.key === key) || types[0] || null;
  };
  const o = overrides?.length ? overrides.find(x => x.day === isoOf(asDate(date))) : null;
  if (o) {
    const chosen = o.day_type && types.find(t => t.key === o.day_type);
    if (chosen) return chosen;
    if (o.like_day) return base(o.like_day);
    const want = o.kind === "rest" ? false : o.kind === "training" ? true : null;
    const planned = base(date);
    const isTraining = t => (t.training ?? (/allenament/i.test(t.label || "") ? true : /ripos/i.test(t.label || "") ? false : null));
    if (want !== null && isTraining(planned || {}) !== want) {
      const match = types.find(t => isTraining(t) === want);
      if (match) return match;
    }
    return planned;
  }
  return base(date);
};

// Integratori del giorno: quelli a giorni alterni si alternano contando i giorni dall'inizio del piano.
export const supplementsFor = (content, date = new Date()) => {
  const list = content?.supplements || [];
  const start = content?.startDate ? new Date(`${content.startDate}T12:00:00`) : null;
  const noon = new Date(date); noon.setHours(12, 0, 0, 0);
  const days = start ? Math.round((noon - start) / 86400000) : null;
  return list.map(s => ({
    ...s,
    today: s.schedule !== "alternate" || days === null ? true : ((days % 2) + 2) % 2 === 0,
  }));
};

// Testo leggibile di una quantità: "150 g", "1 porzione", "3 grandi", "5 capsule".
const PLURAL = { porzione: "porzioni", capsula: "capsule", compressa: "compresse", fetta: "fette", pezzo: "pezzi",
  misurino: "misurini", cucchiaino: "cucchiaini", cucchiaio: "cucchiai" };
const SIZE_PLURAL = { grande: "grandi", medio: "medi", piccolo: "piccoli" };
export const formatQty = c => {
  if (c.qty === null || c.qty === undefined) return "";
  const n = String(c.qty).replace(".", ",");
  if (c.unit === "g" || c.unit === "ml") return `${n} ${c.unit}`;
  if (c.size) return `${n} ${c.qty === 1 ? c.size : SIZE_PLURAL[c.size] || c.size}`;
  return `${n} ${c.qty === 1 ? c.unit : PLURAL[c.unit] || c.unit}`;
};

// Nome breve di un tipo di giorno: "Giorni di allenamento" → "Allenamento".
export const dayShortLabel = d => {
  const t = (d?.label || d?.key || "").replace(/^giorn[oi]\s+(di\s+)?/i, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : d?.key || "";
};
