// Orari diversi dal solito (Nave 10/12: "il sabato mi alleno al mattino e non la sera, quindi devo spostare tutto").
// Oltre agli orari di sempre, l'atleta può avere varianti che valgono da sole:
//   - "days":   alcuni giorni della settimana (il sabato, il weekend, martedì e giovedì...);
//   - "shift":  un turno di lavoro (mattina, pomeriggio, notte...), nei giorni di lavoro del turno, quando tocca a lui:
//               secondo la rotazione (una settimana un turno, la settimana dopo l'altro) o scelto a mano per un giorno;
//   - "period": un periodo con data di inizio e fine (ferie, estate, preparazione a una gara), anche solo in certi giorni.
// Una variante cambia solo gli orari che le servono (es. allenamento e pre-workout): il resto resta quello di sempre.
// Ordine, dal più debole: orari di sempre < giorni della settimana < turno < periodo < orari di un giorno solo ("day:<data>").
// Tutto sta in profiles.day_times: "varianti" = elenco delle varianti, "turni" = { start, cycle, picks }.

export const VARIANTS_KEY = "varianti";
export const SHIFTS_KEY = "turni";
export const VARIANT_KINDS = {
  days: "Giorni della settimana",
  shift: "Turno di lavoro",
  period: "Periodo",
};
// Lunedì prima, come sul calendario italiano. 0 = domenica (come Date.getDay).
export const WEEKDAYS = [[1, "Lun"], [2, "Mar"], [3, "Mer"], [4, "Gio"], [5, "Ven"], [6, "Sab"], [0, "Dom"]];
export const WEEKDAY_NAMES = ["domenica", "lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato"];
export const WEEKEND = [6, 0];
export const WORKDAYS = [1, 2, 3, 4, 5];

const HM = /^\d{2}:\d{2}$/;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const dowOf = iso => new Date(`${iso}T12:00:00`).getDay();
const dayNumber = iso => Math.round(Date.parse(`${iso}T12:00:00Z`) / 864e5);
// Lunedì della settimana di un giorno, come numero di giorni.
const mondayNumber = iso => dayNumber(iso) - ((dowOf(iso) + 6) % 7);

const cleanTimes = t => (t && typeof t === "object" && !Array.isArray(t)
  ? Object.fromEntries(Object.entries(t).filter(([k, v]) => typeof k === "string" && HM.test(v)))
  : {});

// Le varianti salvate, ripulite: quelle scritte male si ignorano invece di rompere la giornata.
export function variantsOf(times = {}) {
  const list = Array.isArray(times?.[VARIANTS_KEY]) ? times[VARIANTS_KEY] : [];
  return list.filter(v => v && typeof v === "object" && v.id && VARIANT_KINDS[v.kind]).map(v => ({
    id: String(v.id),
    name: String(v.name || "").trim() || VARIANT_KINDS[v.kind],
    kind: v.kind,
    days: Array.isArray(v.days) ? [...new Set(v.days.map(Number).filter(d => d >= 0 && d <= 6))] : [],
    from: ISO.test(v.from || "") ? v.from : null,
    to: ISO.test(v.to || "") ? v.to : null,
    times: cleanTimes(v.times),
  }));
}

export function shiftsOf(times = {}) {
  const s = times?.[SHIFTS_KEY];
  const ok = s && typeof s === "object" && !Array.isArray(s);
  return {
    start: ok && ISO.test(s.start || "") ? s.start : null,
    cycle: ok && Array.isArray(s.cycle) ? s.cycle.map(x => (x ? String(x) : null)) : [],
    picks: ok && s.picks && typeof s.picks === "object" ? Object.fromEntries(Object.entries(s.picks).filter(([k]) => ISO.test(k))) : {},
  };
}

// Il turno di un giorno: prima la scelta a mano per quel giorno ("none" = oggi niente turno), poi la rotazione.
// La rotazione va a settimane: cycle[0] la settimana di start, cycle[1] quella dopo, e così via, poi ricomincia.
export function shiftIdFor(times = {}, iso) {
  const { start, cycle, picks } = shiftsOf(times);
  if (iso in picks) return picks[iso] && picks[iso] !== "none" ? String(picks[iso]) : null;
  if (!start || !cycle.length) return null;
  const weeks = Math.floor((mondayNumber(iso) - mondayNumber(start)) / 7);
  return cycle[((weeks % cycle.length) + cycle.length) % cycle.length] || null;
}

// Le varianti che valgono in un giorno, dalla più debole alla più forte.
export function variantsForDay(times = {}, iso) {
  if (!ISO.test(iso || "")) return [];
  const dow = dowOf(iso);
  const all = variantsOf(times);
  const shiftId = shiftIdFor(times, iso);
  const onDay = v => !v.days.length || v.days.includes(dow);
  const days = all.filter(v => v.kind === "days" && v.days.includes(dow));
  // Un turno senza giorni scelti vale dal lunedì al venerdì.
  const shift = all.filter(v => v.kind === "shift" && v.id === shiftId && (v.days.length ? v.days : WORKDAYS).includes(dow));
  const period = all.filter(v => v.kind === "period" && v.from && iso >= v.from && (!v.to || iso <= v.to) && onDay(v));
  return [...days, ...shift, ...period];
}

// Gli orari "di sempre" di un giorno: quelli base con sopra le varianti del giorno (senza gli spostamenti di un giorno solo).
export function usualTimesFor(times = {}, iso) {
  const vs = variantsForDay(times, iso);
  if (!vs.length) return times;
  return vs.reduce((acc, v) => ({ ...acc, ...v.times }), { ...times });
}

// Nome breve di quello che vale oggi, per dirlo all'atleta ("Oggi: Sabato mattina").
export const variantLabelFor = (times, iso) => variantsForDay(times, iso).map(v => v.name).join(" + ");

// Descrizione di quando vale una variante.
export function whenText(v) {
  const names = d => WEEKDAYS.filter(([n]) => d.includes(n)).map(([, l]) => l.toLowerCase()).join(", ");
  const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));
  const daysText = d => (sameSet(d, WEEKEND) ? "nel weekend" : sameSet(d, WORKDAYS) ? "dal lunedì al venerdì"
    : d.length === 1 ? `ogni ${WEEKDAY_NAMES[d[0]]}` : names(d));
  if (v.kind === "days") return v.days.length ? daysText(v.days) : "nessun giorno scelto";
  if (v.kind === "shift") return `quando fai questo turno, ${daysText(v.days.length ? v.days : WORKDAYS)}`;
  const fmt = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" });
  const range = v.from ? (v.to ? `dal ${fmt(v.from)} al ${fmt(v.to)}` : `dal ${fmt(v.from)}`) : "date da scegliere";
  return v.days.length ? `${range}, ${daysText(v.days)}` : range;
}

export const newVariantId = (times = {}) => {
  const used = new Set(variantsOf(times).map(v => v.id));
  let i = used.size + 1;
  while (used.has(`v${i}`)) i++;
  return `v${i}`;
};

// Salva una variante (nuova o cambiata): negli orari tiene solo quelli diversi dagli orari di sempre.
export function withVariant(times = {}, variant) {
  const base = Object.fromEntries(Object.entries(times).filter(([k]) => k !== VARIANTS_KEY && k !== SHIFTS_KEY));
  const own = Object.fromEntries(Object.entries(cleanTimes(variant.times)).filter(([k, v]) => v !== base[k]));
  const v = { id: variant.id || newVariantId(times), name: String(variant.name || "").trim().slice(0, 40) || VARIANT_KINDS[variant.kind],
    kind: variant.kind, days: [...new Set(variant.days || [])], times: own };
  if (variant.kind === "period") { v.from = variant.from || null; v.to = variant.to || null; }
  const list = variantsOf(times);
  const at = list.findIndex(x => x.id === v.id);
  const next = at >= 0 ? list.map((x, i) => (i === at ? v : x)) : [...list, v];
  return { ...times, [VARIANTS_KEY]: next };
}

// Toglie una variante; se era un turno, esce anche dalla rotazione e dalle scelte a mano.
export function withoutVariant(times = {}, id) {
  const out = { ...times, [VARIANTS_KEY]: variantsOf(times).filter(v => v.id !== id) };
  if (!out[VARIANTS_KEY].length) delete out[VARIANTS_KEY];
  const s = shiftsOf(times);
  if (s.start || s.cycle.length || Object.keys(s.picks).length) {
    out[SHIFTS_KEY] = { start: s.start, cycle: s.cycle.map(x => (x === id ? null : x)),
      picks: Object.fromEntries(Object.entries(s.picks).filter(([, x]) => x !== id)) };
  }
  return out;
}

// Rotazione dei turni: un turno per settimana, a partire dalla settimana di start.
export function withRotation(times = {}, { start, cycle }) {
  const s = shiftsOf(times);
  return { ...times, [SHIFTS_KEY]: { ...s, start: ISO.test(start || "") ? start : null, cycle: (cycle || []).map(x => x || null) } };
}

// Turno scelto a mano per un giorno (id, "none" = niente turno, null = torna alla rotazione).
// Le scelte dei giorni già passati da più di una settimana si tolgono.
export function withShiftPick(times = {}, iso, id) {
  const s = shiftsOf(times);
  const keep = Object.fromEntries(Object.entries(s.picks).filter(([k]) => dayNumber(k) >= dayNumber(iso) - 7 && k !== iso));
  if (id !== null && id !== undefined) keep[iso] = id;
  return { ...times, [SHIFTS_KEY]: { ...s, picks: keep } };
}

// Quale turno dice la rotazione per un giorno, ignorando le scelte a mano (per proporre "come da rotazione").
export const rotationShiftFor = (times, iso) => shiftIdFor({ ...times, [SHIFTS_KEY]: { ...shiftsOf(times), picks: {} } }, iso);

// Le chiavi che DayTimes deve conservare salvando.
export const isVariantKey = k => k === VARIANTS_KEY || k === SHIFTS_KEY;
