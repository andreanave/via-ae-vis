// Catalogo dei campi di check-in. Il coach sceglie quali usare per ogni atleta e momento.
// type: number | scale | text | bristol
// agg (per il settimanale): avg = media dei giorni presenti, sum = somma, none = solo testo per giorno.
// moments: dove il campo può essere chiesto.
// group: argomento sotto cui il campo compare nel report (le note stanno con il loro argomento).
// Scale da 1 a 10 (vocale 30/11 e Consegna): 1 = estremo basso, 10 = estremo alto.
export const CHECKIN_FIELDS = [
  { key: "sleep_hours", label: "Quanto hai dormito", type: "number", format: "duration", step: 0.25, min: 0, max: 24, agg: "avg", group: "sleep", moments: ["morning", "weekly"] },
  { key: "sleep_quality", label: "Come hai dormito", type: "scale", min: 1, max: 10, lowLabel: "Malissimo", highLabel: "Benissimo", agg: "avg", group: "sleep", moments: ["morning", "weekly"] },
  { key: "sleep_notes", label: "Note sul sonno", type: "text", agg: "none", group: "sleep", placeholder: "Es. svegliato due volte, crampi", moments: ["morning", "weekly"] },
  { key: "energy", label: "Energia al risveglio", type: "scale", min: 1, max: 10, lowLabel: "Nessuna", highLabel: "Massima", agg: "avg", group: "body", moments: ["morning", "evening", "weekly"] },
  { key: "weight", label: "Peso al risveglio", type: "number", unit: "kg", step: 0.1, min: 20, max: 300, agg: "avg", countLabel: "pesate", group: "body", moments: ["morning", "weekly"] },
  // Evacuazioni solo a fine giornata (Nave 12/12): al mattino non si sa ancora, e si segna la sera se sei andato in bagno.
  { key: "bristol", label: "Evacuazioni (scala di Bristol)", type: "bristol", min: 1, max: 7, agg: "avg", countLabel: "evacuazioni", group: "gut", moments: ["evening", "weekly"] },
  { key: "bowel_frequency", label: "Evacuazioni al giorno", type: "number", unit: "volte", step: 1, min: 0, max: 10, agg: "avg", group: "gut", moments: ["evening", "weekly"] },
  { key: "gi_issues", label: "Disturbi gastrointestinali", type: "text", agg: "none", group: "gut", moments: ["evening", "weekly"] },
  { key: "gut_notes", label: "Note sull'intestino", type: "text", agg: "none", group: "gut", placeholder: "Es. gonfiore dopo cena", moments: ["morning", "evening", "weekly"] },
  { key: "steps", label: "Passi", type: "number", unit: "passi", step: 1, min: 0, max: 100000, agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "stress", label: "Stress", type: "scale", min: 1, max: 10, lowLabel: "Nessuno", highLabel: "Altissimo", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "fatigue", label: "Stanchezza", type: "scale", min: 1, max: 10, lowLabel: "Nessuna", highLabel: "Esausto", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "hunger", label: "Fame", type: "scale", min: 1, max: 10, lowLabel: "Nessuna", highLabel: "Fortissima", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "food_focus", label: "Food focus", hint: "Quanto il pensiero del cibo ti ha occupato la testa", type: "scale", min: 1, max: 10, lowLabel: "Mai", highLabel: "Sempre", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  // days: "training" = solo nei giorni con la seduta (fatta, in corso o prevista), "rest" = solo nei giorni senza (Nave 20/12:
// nei giorni di riposo il check-out chiedeva il piacere di allenarsi).
  { key: "training_enjoyment", label: "Piacere di allenarsi", type: "scale", min: 1, max: 10, lowLabel: "Nessuno", highLabel: "Moltissimo", agg: "avg", group: "day", days: "training", moments: ["evening", "weekly"] },
  { key: "libido", label: "Libido", type: "scale", min: 1, max: 10, lowLabel: "Assente", highLabel: "Altissima", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "neat", label: "Attività fisica non sportiva", type: "text", agg: "none", group: "day", moments: ["evening", "weekly"] },
  { key: "cycle", label: "Ciclo mestruale", type: "choice", options: { start: "Inizio ciclo", during: "Ciclo in corso", end: "Fine ciclo" }, agg: "none", group: "cycle", moments: ["morning", "evening", "weekly"] },
  { key: "cycle_notes", label: "Note sul ciclo", type: "text", agg: "none", group: "cycle", moments: ["morning", "evening", "weekly"] },
  { key: "workouts_done", label: "Allenamenti svolti", type: "number", unit: "sedute", step: 1, min: 0, max: 21, agg: "sum", group: "training", moments: ["weekly"] },
  { key: "workouts_comment", label: "Commento alle sedute", type: "text", agg: "none", group: "training", moments: ["weekly"] },
  { key: "diet_adherence", label: "Aderenza alle indicazioni alimentari", type: "scale", min: 1, max: 10, lowLabel: "Per niente", highLabel: "Completa", agg: "avg", group: "food", moments: ["evening", "weekly"] },
  { key: "nutrition_notes", label: "Note sulla nutrizione", type: "text", agg: "none", group: "food", moments: ["evening", "weekly"] },
  // Diario della giornata (Nave 13/12): quello che è successo, scritto subito, così a fine settimana non va ricordato.
  { key: "day_notes", label: "Com'è andata oggi", hint: "Cena fuori, sonno, imprevisti: scrivilo qui e a fine settimana lo ritrovi giorno per giorno", type: "text", agg: "none", group: "diary", placeholder: "Es. cena fuori per un compleanno, a letto tardi ma ho dormito bene", moments: ["morning", "evening", "weekly"] },
];

export const GROUP_LABELS = { sleep: "Sonno", body: "Corpo", gut: "Intestino", day: "Giornata", cycle: "Ciclo", training: "Allenamento", food: "Alimentazione", diary: "Diario", custom: "Altre domande" };

export const FIELD_BY_KEY = Object.fromEntries(CHECKIN_FIELDS.map(f => [f.key, f]));

// Campi creati dal coach (Nave 13/12): nome, tipo e momenti li sceglie lui. Stanno nella configurazione dell'atleta
// (config.custom) con una chiave propria "c_…", e si aggiungono al catalogo appena la configurazione è letta.
export const CUSTOM_KINDS = {
  text: { label: "Note libere" },
  number: { label: "Numero" },
  duration: { label: "Ore e minuti" },
  days: { label: "Giorni" },
  scale: { label: "Da 1 a 10" },
  yesno: { label: "Sì o no" },
};
// In quali giorni il coach chiede la sua domanda (Nave 20/12).
export const DAY_KINDS = { all: "Ogni giorno", training: "Solo giorni di allenamento", rest: "Solo giorni di riposo" };
// La voce va chiesta in un giorno con (true) o senza (false) allenamento? Con null (non si sa ancora) si chiede.
export const askedOn = (field, training) => {
  const days = field?.days || "all";
  if (days === "all" || training === null || training === undefined) return true;
  return days === "training" ? training : !training;
};
export const customKey = () => `c_${Math.random().toString(36).slice(2, 9)}`;
export function customToField(c) {
  const base = { key: c.key, label: (c.label || "Domanda").slice(0, 80), group: "custom", custom: true, kind: c.kind, days: DAY_KINDS[c.days] ? c.days : "all", moments: c.moments?.length ? c.moments : ["evening", "weekly"] };
  switch (c.kind) {
    case "number": return { ...base, type: "number", unit: c.unit || "", step: 0.1, min: 0, max: 100000, agg: "avg" };
    case "duration": return { ...base, type: "number", format: "duration", unit: "h", step: 0.25, min: 0, max: 24, agg: "avg" };
    case "days": return { ...base, type: "number", unit: "giorni", step: 1, min: 0, max: 31, agg: "sum" };
    case "scale": return { ...base, type: "scale", min: 1, max: 10, lowLabel: c.low || "Poco", highLabel: c.high || "Molto", agg: "avg" };
    case "yesno": return { ...base, type: "choice", options: { yes: "Sì", no: "No" }, agg: "none" };
    default: return { ...base, type: "text", agg: "none" };
  }
}
const cleanCustom = list => (Array.isArray(list) ? list : [])
  .filter(c => c && /^c_[a-z0-9]{3,12}$/.test(c.key) && CUSTOM_KINDS[c.kind])
  .map(c => ({ key: c.key, label: String(c.label || "").trim().slice(0, 80) || "Domanda", kind: c.kind, unit: c.kind === "number" ? String(c.unit || "").slice(0, 16) : undefined,
    days: DAY_KINDS[c.days] && c.days !== "all" ? c.days : undefined,
    moments: ["morning", "evening", "weekly"].filter(m => (c.moments || []).includes(m)) }));
export function registerCustom(list) {
  for (const c of cleanCustom(list)) FIELD_BY_KEY[c.key] = customToField(c);
}

export const MOMENT_LABELS = { morning: "Mattino", evening: "Sera", weekly: "Settimanale" };

// Bristol: un valore per ogni evacuazione del giorno (array di tipi), oppure "none" = nessuna evacuazione,
// diverso dal campo lasciato vuoto. Valori vecchi (un numero solo) restano validi.
export const BRISTOL_NONE = "none";
export const bristolList = v => (v === BRISTOL_NONE || v === null || v === undefined || v === "" ? [] : (Array.isArray(v) ? v : [v]).map(Number).filter(Number.isFinite));

// "7 h 30 min" da 7,5 ore.
export const formatDuration = hours => {
  const n = Number(hours);
  if (!Number.isFinite(n)) return "—";
  let h = Math.floor(n); let m = Math.round((n - h) * 60);
  if (m === 60) { h += 1; m = 0; }
  return m ? `${h} h ${m} min` : `${h} h`;
};

export const BRISTOL_TYPES = {
  1: "Grumi duri separati",
  2: "A salsiccia, grumosa",
  3: "A salsiccia con crepe",
  4: "Liscia e morbida",
  5: "Pezzi morbidi",
  6: "Pezzi molli, frastagliati",
  7: "Liquida",
};

export const WEEKDAYS = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];

// Configurazione di partenza, ispirata al modulo Google usato oggi dal coach.
export const DEFAULT_CONFIG = {
  morning: ["sleep_hours", "sleep_quality", "sleep_notes", "energy", "weight"],
  evening: ["bristol", "steps", "stress", "fatigue", "hunger", "food_focus", "training_enjoyment", "gut_notes", "nutrition_notes"],
  weekly: [
    { key: "weight", required: true, locked: false },
    { key: "sleep_hours", required: true, locked: false },
    { key: "sleep_quality", required: true, locked: false },
    { key: "steps", required: true, locked: false },
    { key: "workouts_done", required: true, locked: false },
    { key: "workouts_comment", required: false, locked: false },
    { key: "diet_adherence", required: true, locked: false },
    { key: "nutrition_notes", required: false, locked: false },
    { key: "stress", required: true, locked: false },
    { key: "fatigue", required: true, locked: false },
    { key: "hunger", required: true, locked: false },
  ],
  weekday: 0,
};

// Il settimanale chiede anche i campi giornalieri? No: chiede solo quelli in config.weekly.
// I giornalieri servono a proporre il valore settimanale.
// Le voci messe al mattino che ora si chiedono solo la sera (evacuazioni) passano alla fine giornata, in testa.
const movedToEvening = config => (config.morning || []).filter(k => FIELD_BY_KEY[k] && !FIELD_BY_KEY[k].moments.includes("morning") && FIELD_BY_KEY[k].moments.includes("evening"));
// Evacuazioni (Nave 14/12): nel settimanale c'erano «Evacuazioni al giorno» e «Evacuazioni (scala di Bristol)».
// Se la scala c'è (nel giorno o nel settimanale) resta solo lei, al posto delle volte al giorno, e la media della
// settimana è quella dei tipi di Bristol registrati.
// Nave 19/12: «Evacuazioni al giorno» non si usa più, resta solo la scala di Bristol (che conta già quante sono).
// Nel settimanale arrivano sempre, giorno per giorno, le evacuazioni e le note scritte nei giorni (intestino,
// disturbi, sonno, nutrizione, diario): prima comparivano solo se il coach le aveva messe anche nel settimanale.
const daily = config => [...(config.morning || []), ...(config.evening || [])].map(k => (k === "bowel_frequency" ? "bristol" : k));
const weeklyGut = config => {
  const list = (config.weekly || []).filter(w => FIELD_BY_KEY[w.key]);
  const hasBristol = list.some(w => w.key === "bristol");
  const weekly = list.flatMap(w => (w.key !== "bowel_frequency" ? [w] : hasBristol ? [] : [{ ...w, key: "bristol" }]));
  const auto = [...new Set([...daily(config), "day_notes"])]
    .filter(k => FIELD_BY_KEY[k]?.moments.includes("weekly") && (k === "bristol" || FIELD_BY_KEY[k].type === "text") && !weekly.some(w => w.key === k))
    .map(key => ({ key, required: false, locked: false, auto: true }));
  return [...weekly, ...auto];
};
export const normalizeConfig = (config = {}) => (registerCustom(config.custom), {
  custom: cleanCustom(config.custom),
  // Campi del giorno da compilare per forza (Nave 13/12: «tassativamente la mattina» per un atleta).
  requiredDaily: {
    morning: (config.requiredDaily?.morning || []).filter(k => (config.morning || []).includes(k)),
    evening: (config.requiredDaily?.evening || []).filter(k => (config.evening || []).includes(k)),
  },
  morning: (config.morning || []).filter(k => FIELD_BY_KEY[k]?.moments.includes("morning")),
  // Nota rapida della giornata sempre in fondo alla fine giornata (Nave 19/12), anche se il coach non l'ha scelta.
  evening: [...new Set([...movedToEvening(config), ...(config.evening || []).map(k => (k === "bowel_frequency" ? "bristol" : k)),
    ...((config.morning || []).includes("day_notes") ? [] : ["day_notes"])])]
    .filter(k => FIELD_BY_KEY[k]?.moments.includes("evening")),
  weekly: weeklyGut(config),
  weekday: Number.isInteger(config.weekday) ? config.weekday : 0,
});
