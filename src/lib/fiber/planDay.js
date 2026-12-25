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

// Integratori del giorno: quelli a giorni alterni si alternano contando i giorni dall'inizio del piano,
// oppure da un giorno scelto dall'atleta (Nave 8/12: "il lunedì avrei avuto D3 e K2, invece l'ha messa a oggi").
// Il giorno scelto sta in day_times sotto "alt:<prodotto>" (D3 e K2 nella stessa capsula si spostano insieme).
export const altKey = s => `alt:${(s?.product || s?.name || "").trim()}`;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dayDiff = (date, from) => {
  const noon = new Date(date); noon.setHours(12, 0, 0, 0);
  return Math.round((noon - new Date(`${from}T12:00:00`)) / 86400000);
};
export const supplementsFor = (content, date = new Date(), times = {}) => {
  const list = content?.supplements || [];
  return list.map(s => {
    // Giorni della settimana scelti dal coach (Nave 19/12): 1 = lunedì … 7 = domenica.
    if (s.schedule === "weekdays" && Array.isArray(s.weekdays) && s.weekdays.length) {
      const d = date instanceof Date ? date : new Date(`${date}T12:00:00`);
      return { ...s, today: s.weekdays.includes(((d.getDay() + 6) % 7) + 1) };
    }
    if (s.schedule !== "alternate") return { ...s, today: true };
    const own = times?.[altKey(s)];
    const from = ISO.test(own || "") ? own : content?.startDate;
    if (!from) return { ...s, today: true };
    return { ...s, today: ((dayDiff(date, from) % 2) + 2) % 2 === 0 };
  });
};
// Sposta l'alternanza: da oggi in poi l'integratore si prende (on = true) o no oggi, e poi un giorno sì e uno no.
export const withAlternation = (times = {}, supplement, iso, on) => {
  const d = new Date(`${iso}T12:00:00`);
  if (!on) d.setDate(d.getDate() - 1);
  const anchor = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  return { ...times, [altKey(supplement)]: anchor };
};

// Testo leggibile di una quantità: "150 g", "1 porzione", "3 grandi", "5 capsule".
const PLURAL = { porzione: "porzioni", capsula: "capsule", compressa: "compresse", fetta: "fette", biscotto: "biscotti", pezzo: "pezzi",
  misurino: "misurini", cucchiaino: "cucchiaini", cucchiaio: "cucchiai",
  vasetto: "vasetti", bicchiere: "bicchieri", tazza: "tazze", tazzina: "tazzine", scatoletta: "scatolette", bustina: "bustine",
  manciata: "manciate", pizzico: "pizzichi", quadretto: "quadretti" };
const SIZE_PLURAL = { grande: "grandi", medio: "medi", piccolo: "piccoli" };
export const formatQty = c => {
  if (c.qty === null || c.qty === undefined) return "";
  const n = String(c.qty).replace(".", ",");
  if (c.unit === "g" || c.unit === "ml") return `${n} ${c.unit}`;
  if (c.size) {
    // "3 uova piccole", ma "1 uovo piccolo": al plurale uova è femminile.
    if (c.qty !== 1 && /^uov/i.test(c.name || "")) return `${n} ${{ medio: "medie", piccolo: "piccole" }[c.size] || SIZE_PLURAL[c.size] || c.size}`;
    return `${n} ${c.qty === 1 ? c.size : SIZE_PLURAL[c.size] || c.size}`;
  }
  return `${n} ${c.qty === 1 ? c.unit : PLURAL[c.unit] || c.unit}`;
};

// Nome breve di un tipo di giorno: "Giorni di allenamento" → "Allenamento".
export const dayShortLabel = d => {
  const t = (d?.label || d?.key || "").replace(/^giorn[oi]\s+(di\s+)?/i, "").trim();
  return t ? t[0].toUpperCase() + t.slice(1) : d?.key || "";
};
