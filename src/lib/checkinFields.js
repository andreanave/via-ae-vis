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
  { key: "training_enjoyment", label: "Piacere di allenarsi", type: "scale", min: 1, max: 10, lowLabel: "Nessuno", highLabel: "Moltissimo", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "libido", label: "Libido", type: "scale", min: 1, max: 10, lowLabel: "Assente", highLabel: "Altissima", agg: "avg", group: "day", moments: ["evening", "weekly"] },
  { key: "neat", label: "Attività fisica non sportiva", type: "text", agg: "none", group: "day", moments: ["evening", "weekly"] },
  { key: "cycle", label: "Ciclo mestruale", type: "choice", options: { start: "Inizio ciclo", during: "Ciclo in corso", end: "Fine ciclo" }, agg: "none", group: "cycle", moments: ["morning", "evening", "weekly"] },
  { key: "cycle_notes", label: "Note sul ciclo", type: "text", agg: "none", group: "cycle", moments: ["morning", "evening", "weekly"] },
  { key: "workouts_done", label: "Allenamenti svolti", type: "number", unit: "sedute", step: 1, min: 0, max: 21, agg: "sum", group: "training", moments: ["weekly"] },
  { key: "workouts_comment", label: "Commento alle sedute", type: "text", agg: "none", group: "training", moments: ["weekly"] },
  { key: "diet_adherence", label: "Aderenza alle indicazioni alimentari", type: "scale", min: 1, max: 10, lowLabel: "Per niente", highLabel: "Completa", agg: "avg", group: "food", moments: ["evening", "weekly"] },
  { key: "nutrition_notes", label: "Note sulla nutrizione", type: "text", agg: "none", group: "food", moments: ["evening", "weekly"] },
];

export const GROUP_LABELS = { sleep: "Sonno", body: "Corpo", gut: "Intestino", day: "Giornata", cycle: "Ciclo", training: "Allenamento", food: "Alimentazione" };

export const FIELD_BY_KEY = Object.fromEntries(CHECKIN_FIELDS.map(f => [f.key, f]));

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
export const normalizeConfig = (config = {}) => ({
  morning: (config.morning || []).filter(k => FIELD_BY_KEY[k]?.moments.includes("morning")),
  evening: [...new Set([...movedToEvening(config), ...(config.evening || [])])].filter(k => FIELD_BY_KEY[k]?.moments.includes("evening")),
  weekly: (config.weekly || []).filter(w => FIELD_BY_KEY[w.key]),
  weekday: Number.isInteger(config.weekday) ? config.weekday : 0,
});
