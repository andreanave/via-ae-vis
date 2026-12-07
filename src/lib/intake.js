// Avvio di un nuovo atleta (Nave 7/12): la scheda anamnestica di base e i passi dell'avvio, visti da coach e atleta.
import { ALLERGENS } from "./planSuggestions.js";

export const QUESTION_TYPES = {
  text: "Risposta breve",
  long: "Risposta lunga",
  number: "Numero",
  date: "Data",
  choice: "Una scelta",
  multi: "Più scelte",
  yesno: "Sì o no",
  scale: "Da 1 a 5",
};

// Domande che portano la risposta dentro l'app: il peso diventa il primo dato del mattino,
// lattosio, allergie e altre intolleranze passano nelle intolleranze dell'alimentazione.
export const MAPS = {
  weight: "Peso di partenza",
  lactose: "Intolleranza al lattosio",
  allergens: "Allergie",
  diet_other: "Altre intolleranze",
};

const q = (key, label, type, extra = {}) => ({ key, label, type, ...extra });
const ALLERGEN_OPTIONS = Object.values(ALLERGENS).map(a => a.label);

// Questionario di partenza: il coach lo copia, lo cambia e ne fa il suo questionario base.
export const BASE_FORM = {
  name: "Scheda anamnestica",
  sections: [
    { title: "Chi sei", questions: [
      q("birth_date", "Data di nascita", "date", { required: true }),
      q("height", "Altezza", "number", { unit: "cm", required: true }),
      q("weight", "Peso di oggi", "number", { unit: "kg", required: true, maps_to: "weight" }),
      q("job", "Che lavoro fai?", "text"),
      q("job_activity", "Il tuo lavoro è", "choice", { options: ["Sedentario", "In piedi", "Fisicamente pesante"] }),
      q("work_hours", "Orari di lavoro", "text"),
    ] },
    { title: "Obiettivi", questions: [
      q("goal", "Obiettivo principale", "choice", { required: true,
        options: ["Perdere grasso", "Aumentare la massa muscolare", "Ricomposizione", "Prestazione sportiva", "Salute e benessere"] }),
      q("goal_words", "Raccontalo con parole tue", "long"),
      q("goal_date", "C'è una data o un evento a cui arrivare?", "text"),
      q("past_attempts", "Cosa hai già provato e com'è andata?", "long"),
    ] },
    { title: "Allenamento", questions: [
      q("training_years", "Da quanto ti alleni con continuità?", "choice", { required: true,
        options: ["Mai o quasi", "Meno di 1 anno", "1-3 anni", "Più di 3 anni"] }),
      q("sports", "Sport praticati, ora o in passato", "long"),
      q("days_week", "Quanti giorni a settimana puoi allenarti?", "number", { unit: "giorni", required: true }),
      q("session_time", "Quanto tempo hai per seduta?", "choice", { options: ["Meno di 45 minuti", "45-60 minuti", "60-90 minuti", "Più di 90 minuti"] }),
      q("where", "Dove ti alleni?", "multi", { options: ["Palestra", "Casa", "All'aperto"] }),
      q("equipment", "Attrezzatura a casa", "text"),
      q("likes", "Esercizi che ami o che non sopporti", "long"),
    ] },
    { title: "Salute", questions: [
      q("injuries", "Infortuni, dolori o fastidi, attuali o passati", "long", { required: true }),
      q("surgery", "Interventi chirurgici", "long"),
      q("conditions", "Patologie diagnosticate", "long"),
      q("medicines", "Farmaci che prendi", "long"),
      q("medical_cert", "Hai un certificato medico sportivo valido?", "yesno"),
      q("smoke", "Fumi?", "choice", { options: ["No", "Ogni tanto", "Ogni giorno"] }),
    ] },
    { title: "Stile di vita", questions: [
      q("sleep_hours", "Quante ore dormi di solito?", "number", { unit: "ore" }),
      q("sleep_quality", "Come dormi?", "scale"),
      q("stress", "Quanto stress senti in questo periodo?", "scale"),
      q("steps", "Passi medi al giorno, se li conosci", "number", { unit: "passi" }),
      q("alcohol", "Alcol", "choice", { options: ["Mai", "Nel fine settimana", "Qualche volta in settimana", "Ogni giorno"] }),
    ] },
    { title: "Alimentazione", questions: [
      q("lactose", "Sei intollerante al lattosio?", "yesno", { maps_to: "lactose" }),
      q("allergens", "Allergie alimentari", "multi", { options: ALLERGEN_OPTIONS, maps_to: "allergens" }),
      q("diet_other", "Altre intolleranze o cibi che non mangi", "long", { maps_to: "diet_other" }),
      q("meals_day", "Quanti pasti fai al giorno?", "number", { unit: "pasti" }),
      q("eat_out", "Pasti fuori casa a settimana", "number", { unit: "pasti" }),
      q("supplements", "Integratori che usi", "long"),
      q("favourite", "Cibi preferiti", "long"),
      q("past_diets", "Diete già seguite", "long"),
    ] },
    { title: "Per finire", questions: [
      q("notes", "C'è altro che il tuo coach dovrebbe sapere?", "long"),
    ] },
  ],
};

export const questionsOf = form => (form?.sections || []).flatMap(s => s.questions || []);

const empty = v => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Domande obbligatorie ancora senza risposta.
export const missingRequired = (form, answers = {}) =>
  questionsOf(form).filter(x => x.required && empty(answers[x.key]));

export const answeredCount = (form, answers = {}) => {
  const all = questionsOf(form);
  return { answered: all.filter(x => !empty(answers[x.key])).length, total: all.length };
};

// Testo leggibile di una risposta, per la scheda del coach.
export const answerText = (question, value) => {
  if (empty(value)) return "";
  if (question.type === "yesno") return value === true || value === "yes" ? "Sì" : "No";
  if (Array.isArray(value)) return value.join(", ");
  if (question.type === "scale") return `${value} su 5`;
  if (question.type === "date") {
    const d = new Date(`${value}T12:00:00`);
    return Number.isNaN(d.getTime()) ? String(value) : d.toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
  }
  return question.unit ? `${value} ${question.unit}` : String(value);
};

// Dalle risposte, quello che va nelle intolleranze dell'alimentazione (null se il questionario non ne chiede).
export const dietNotesFrom = (form, answers = {}) => {
  const byMap = Object.fromEntries(questionsOf(form).filter(x => x.maps_to).map(x => [x.maps_to, answers[x.key]]));
  if (!("lactose" in byMap) && !("allergens" in byMap) && !("diet_other" in byMap)) return null;
  const codes = Object.fromEntries(Object.entries(ALLERGENS).map(([code, a]) => [a.label, code]));
  return {
    lactose_intolerant: byMap.lactose === true || byMap.lactose === "yes",
    allergens: (Array.isArray(byMap.allergens) ? byMap.allergens : []).map(l => codes[l]).filter(Boolean),
    other: typeof byMap.diet_other === "string" && byMap.diet_other.trim() ? byMap.diet_other.trim().slice(0, 500) : null,
  };
};

// Il peso dichiarato nel questionario (numero), se c'è.
export const weightFrom = (form, answers = {}) => {
  const k = questionsOf(form).find(x => x.maps_to === "weight")?.key;
  const n = k ? Number(String(answers[k] ?? "").replace(",", ".")) : NaN;
  return Number.isFinite(n) && n >= 20 && n <= 300 ? Math.round(n * 10) / 10 : null;
};

// Una chiave nuova e leggibile per una domanda aggiunta dal coach.
export const newQuestionKey = (form, label = "") => {
  const base = label.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 30) || "domanda";
  const used = new Set(questionsOf(form).map(x => x.key));
  let key = base, i = 2;
  while (used.has(key)) key = `${base}_${i++}`;
  return key;
};

// I passi dell'avvio, nell'ordine del racconto di Nave: scheda anamnestica, voci del check-in, dieta, allenamento,
// primo appuntamento. who = chi deve muoversi adesso. Il primo appuntamento è facoltativo e non entra nel conteggio.
export function setupSteps({ modules = [], intake, hasCheckin, hasPlan, hasProgram, hasAppointment }) {
  const steps = [];
  steps.push({
    key: "intake", label: "Scheda anamnestica",
    state: intake?.status === "done" ? "done" : intake ? "athlete" : "coach",
    detail: intake?.status === "done" ? "Compilata" : intake ? "Da compilare dall'atleta" : "Da mandare all'atleta",
  });
  if (modules.includes("checkin")) {
    steps.push({ key: "checkin", label: "Voci del check-in", state: hasCheckin ? "done" : "coach", detail: hasCheckin ? "Scelte" : "Da scegliere" });
  }
  if (modules.includes("nutrition")) {
    steps.push({ key: "diet", label: "Dieta", state: hasPlan ? "done" : "coach", detail: hasPlan ? "Piano attivo" : "Da caricare" });
  }
  if (modules.includes("training")) {
    steps.push({ key: "training", label: "Allenamento", state: hasProgram ? "done" : "coach", detail: hasProgram ? "Scheda attiva" : "Da preparare" });
  }
  steps.push({ key: "appointment", label: "Primo appuntamento", optional: true,
    state: hasAppointment ? "done" : "coach", detail: hasAppointment ? "Fissato" : "Facoltativo" });
  const counted = steps.filter(s => !s.optional);
  return { steps, done: counted.filter(s => s.state === "done").length, total: counted.length };
}
