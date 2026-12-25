// Avvio di un nuovo atleta (Nave 7/12): la scheda anamnestica di base e i passi dell'avvio, visti da coach e atleta.
import { ALLERGENS } from "./planSuggestions.js";
import { slotKey } from "./dayPlan.js";
import { variantsOf, withVariant } from "./dayVariants.js";

export const QUESTION_TYPES = {
  text: "Risposta breve",
  long: "Risposta lunga",
  number: "Numero",
  date: "Data",
  time: "Orario",
  choice: "Una scelta",
  multi: "Più scelte",
  yesno: "Sì o no",
  scale: "Da 1 a 5",
};

// Domande che portano la risposta dentro l'app: il peso diventa il primo dato del mattino,
// lattosio, allergie e altre intolleranze passano nelle intolleranze dell'alimentazione,
// gli orari diventano gli orari della giornata dell'atleta (Nave 10/12).
export const MAPS = {
  weight: "Peso di partenza",
  lactose: "Intolleranza al lattosio",
  allergens: "Allergie",
  diet_other: "Altre intolleranze",
  time_wake: "Check-in del mattino",
  time_bed: "Check-out serale",
  time_breakfast: "Orario della colazione",
  time_snack_am: "Orario dello spuntino",
  time_lunch: "Orario del pranzo",
  time_snack_pm: "Orario della merenda",
  time_dinner: "Orario della cena",
  time_training: "Orario dell'allenamento",
  other_days: "Giorni con orari diversi",
  other_days_training: "Allenamento nei giorni diversi",
};

const q = (key, label, type, extra = {}) => ({ key, label, type, ...extra });
const ALLERGEN_OPTIONS = Object.values(ALLERGENS).map(a => a.label);
// Giorni della settimana come scelte (Lunedì prima); l'indice di Date.getDay si ricava dal nome.
export const WEEKDAY_OPTIONS = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
export const weekdayNumber = label => { const i = WEEKDAY_OPTIONS.indexOf(label); return i < 0 ? null : (i + 1) % 7; };

// Questionario completo: la scheda anamnestica di Nave (10/12), più gli orari per preparare la giornata.
// Nessuna domanda è obbligatoria: l'atleta sceglie cosa condividere. show_if = la domanda compare solo
// se un'altra ha quella risposta (any: true = se ha una risposta qualsiasi). auto: "today" = data di oggi già scritta.
// intro di una sezione = testo che l'atleta legge prima delle domande (quello della prima sezione è l'introduzione di Nave).
export const FULL_FORM = {
  name: "Anamnesi",
  sections: [
    { title: "Informazioni generali",
      intro: "Nel seguente questionario anamnestico, le varie domande hanno la finalità di conoscerti meglio. Se per qualsiasi motivo non ti sentissi a tuo agio nel rispondere a qualche domanda, saltala e passa alla successiva: sei tu a scegliere quali informazioni vuoi condividere con il sottoscritto. Tuttavia, soprattutto per gli argomenti che riguardano direttamente il percorso, più approfonditamente e accuratamente compili il questionario, più efficiente potrà essere il mio intervento professionale. Buona compilazione!",
      questions: [
      q("full_name", "Nome e cognome", "text"),
      q("sex", "Sesso", "choice", { options: ["Maschio", "Femmina"] }),
      q("weight", "Peso", "number", { unit: "kg", maps_to: "weight", hint: "Pesati la mattina appena sveglio/a, dopo aver fatto pipì." }),
      q("height", "Altezza", "number", { unit: "cm" }),
      q("birth_date", "Data di nascita", "date"),
      q("date", "Data", "date", { auto: "today" }),
      q("city", "Città", "text"),
    ] },
    { title: "Sfera personale", questions: [
      q("occupation", "Occupazione", "choice", { options: ["Studio", "Lavoro", "Altro"] }),
      q("occupation_other", "Altro: quale?", "text", { show_if: { key: "occupation", is: "Altro" } }),
      q("smoke", "Fumi?", "yesno"),
      q("smoke_what", "Che tipo di prodotto fumi?", "multi", { options: ["Sigarette normali", "Sigaretta elettronica", "Sigaro", "Altro"],
        show_if: { key: "smoke", is: "yes" } }),
      q("teetotal", "Sei astemio/a?", "yesno"),
      q("alcohol_what", "Quali alcolici consumi e preferisci?", "long", { show_if: { key: "teetotal", is: "no" } }),
      q("alcohol_often", "Con quale frequenza bevi?", "text", { show_if: { key: "teetotal", is: "no" } }),
      q("alcohol_when", "In che contesti ti capita di bere alcolici?", "long", { show_if: { key: "teetotal", is: "no" } }),
      q("bed_time", "A che ora vai a dormire di solito?", "time", { maps_to: "time_bed" }),
    ] },
    // Le domande del questionario standard, in mezzo e in ordine (Nave 10/12: "poi andiamo a ridefinire il questionario").
    { title: "Lavoro", questions: [
      q("job", "Che lavoro fai?", "text", { show_if: { key: "occupation", is: "Lavoro" } }),
      q("job_activity", "Il tuo lavoro è", "choice", { options: ["Sedentario", "In piedi", "Fisicamente pesante"] }),
      q("work_hours", "Orari di lavoro o di studio", "text", { hint: "Se lavori a turni, ne parliamo nella sezione Orari." }),
    ] },
    { title: "Obiettivi", questions: [
      q("goal", "Obiettivo principale", "choice",
        { options: ["Perdere grasso", "Aumentare la massa muscolare", "Ricomposizione", "Prestazione sportiva", "Salute e benessere"] }),
      q("goal_words", "Raccontalo con parole tue", "long"),
      q("goal_date", "C'è una data o un evento a cui arrivare?", "text"),
      q("past_attempts", "Cosa hai già provato e com'è andata?", "long"),
    ] },
    { title: "Allenamento", questions: [
      q("training_years", "Da quanto ti alleni con continuità?", "choice", { options: ["Mai o quasi", "Meno di 1 anno", "1-3 anni", "Più di 3 anni"] }),
      q("sports", "Sport praticati, ora o in passato", "long"),
      q("days_week", "Quanti giorni a settimana puoi allenarti?", "number", { unit: "giorni" }),
      q("session_time", "Quanto tempo hai per seduta?", "choice", { options: ["Meno di 45 minuti", "45-60 minuti", "60-90 minuti", "Più di 90 minuti"] }),
      q("where", "Dove ti alleni?", "multi", { options: ["Palestra", "Casa", "All'aperto"] }),
      q("equipment", "Attrezzatura a casa", "text", { show_if: { key: "where", is: "Casa" } }),
      q("likes", "Esercizi che ami o che non sopporti", "long"),
    ] },
    { title: "Salute", questions: [
      q("injuries", "Infortuni, dolori o fastidi, attuali o passati", "long"),
      q("surgery", "Interventi chirurgici", "long"),
      q("conditions", "Patologie diagnosticate", "long"),
      q("medicines", "Farmaci che prendi", "long"),
      q("medical_cert", "Hai un certificato medico sportivo valido?", "yesno"),
    ] },
    { title: "Sonno e stress", questions: [
      q("sleep_hours", "Quante ore dormi di solito?", "number", { unit: "ore" }),
      q("sleep_quality", "Come dormi?", "scale"),
      q("stress", "Quanto stress senti in questo periodo?", "scale"),
      q("steps", "Passi medi al giorno, se li conosci", "number", { unit: "passi" }),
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
    { title: "Orari", intro: "Servono a mettere in ordine la tua giornata nell'app: pasti, integratori, allenamento e promemoria arrivano all'ora giusta. Potrai sempre cambiarli.",
      questions: [
        q("wake_time", "A che ora ti svegli di solito?", "time", { maps_to: "time_wake" }),
        q("breakfast_time", "A che ora fai colazione?", "time", { maps_to: "time_breakfast" }),
        q("snack_am_time", "Spuntino di metà mattina: a che ora?", "time", { maps_to: "time_snack_am", hint: "Lascialo vuoto se non lo fai." }),
        q("lunch_time", "A che ora pranzi?", "time", { maps_to: "time_lunch" }),
        q("snack_pm_time", "Merenda: a che ora?", "time", { maps_to: "time_snack_pm", hint: "Lasciala vuota se non la fai." }),
        q("dinner_time", "A che ora ceni?", "time", { maps_to: "time_dinner" }),
        q("training_days", "In quali giorni puoi allenarti?", "multi", { options: WEEKDAY_OPTIONS }),
        q("training_time", "A che ora ti alleni di solito?", "time", { maps_to: "time_training" }),
        q("other_days", "Ci sono giorni della settimana con orari diversi?", "multi", { options: WEEKDAY_OPTIONS, maps_to: "other_days",
          hint: "Per esempio il sabato ti alleni al mattino invece che la sera." }),
        q("other_days_training", "In quei giorni a che ora ti alleni?", "time", { maps_to: "other_days_training", show_if: { key: "other_days", any: true } }),
        q("other_days_notes", "Cos'altro cambia in quei giorni (sveglia, pasti, lavoro)?", "long", { show_if: { key: "other_days", any: true } }),
        q("shifts", "Lavori a turni?", "yesno"),
        q("shifts_what", "Che turni fai e con che orari?", "long", { show_if: { key: "shifts", is: "yes" }, hint: "Per esempio: mattina 6-14, pomeriggio 14-22, notte 22-6." }),
        q("shifts_rotation", "Come cambiano i turni?", "choice", { show_if: { key: "shifts", is: "yes" },
          options: ["Ogni settimana", "Ogni due settimane", "Senza una regola fissa"] }),
        q("periods", "Ci sono periodi dell'anno con orari diversi (estate, ferie, stagione di gara)?", "long"),
      ] },
    { title: "Per finire", questions: [
      q("notes", "C'è altro che il tuo coach dovrebbe sapere?", "long"),
    ] },
  ],
};

export const questionsOf = form => (form?.sections || []).flatMap(s => s.questions || []);

// Questionario di partenza, ridotto (Nave 24/12: per ora una scheda corta, quella ufficiale la importa lui). Le domande sono
// quelle del completo, con le stesse chiavi: scheda «Chi è», peso, orari e intolleranze continuano a riempirsi da sole.
const pick = (title, keys, extra = {}) => ({ title, ...extra, questions: keys.map(k => questionsOf(FULL_FORM).find(x => x.key === k)) });
export const BASE_FORM = {
  name: "Anamnesi",
  sections: [
    pick("Informazioni generali", ["full_name", "sex", "birth_date", "height", "weight"], { intro: FULL_FORM.sections[0].intro }),
    pick("Obiettivo e allenamento", ["goal", "goal_words", "training_years", "days_week", "where", "training_time"]),
    pick("Salute", ["injuries", "conditions", "medicines"]),
    pick("Alimentazione", ["lactose", "allergens", "diet_other"]),
    pick("Abitudini", ["job_activity", "sleep_hours", "wake_time", "bed_time"]),
    pick("Per finire", ["notes"]),
  ],
};

const empty = v => v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);

// Una domanda con show_if compare solo se l'altra domanda ha quella risposta.
export const isShown = (question, answers = {}) => {
  const c = question?.show_if;
  if (!c?.key) return true;
  const v = answers[c.key];
  if (c.any) return !empty(v);
  return Array.isArray(v) ? v.includes(c.is) : v === c.is;
};
export const shownQuestions = (questions = [], answers = {}) => questions.filter(x => isShown(x, answers));

// Domande obbligatorie (e visibili) ancora senza risposta.
export const missingRequired = (form, answers = {}) =>
  shownQuestions(questionsOf(form), answers).filter(x => x.required && empty(answers[x.key]));

export const answeredCount = (form, answers = {}) => {
  const all = shownQuestions(questionsOf(form), answers);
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

// Dalle risposte, gli orari della giornata (Nave 10/12). Sveglia = check-in del mattino (il peso si prende appena svegli),
// a dormire = check-out serale mezz'ora prima. I pasti vanno nelle fasce (il piano può non esserci ancora).
// I giorni con orari diversi diventano una variante con l'allenamento a quell'ora.
const HM = /^\d{2}:\d{2}$/;
const minus = (hm, min) => {
  const [h, m] = hm.split(":").map(Number);
  const v = (((h * 60 + m - min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
};
export function timesFrom(form, answers = {}) {
  const byMap = Object.fromEntries(shownQuestions(questionsOf(form), answers).filter(x => x.maps_to).map(x => [x.maps_to, answers[x.key]]));
  const t = v => (HM.test(v || "") ? v : null);
  const base = {};
  if (t(byMap.time_wake)) base["checkin:morning"] = byMap.time_wake;
  // L'ora di dormire resta anche da sola ("pref:dormire"): serve ai promemoria del check-out (Nave 10/12).
  if (t(byMap.time_bed)) { base["pref:dormire"] = byMap.time_bed; base["checkin:evening"] = minus(byMap.time_bed, 30); }
  for (const [map, slot] of [["time_breakfast", "colazione"], ["time_snack_am", "spuntino"], ["time_lunch", "pranzo"], ["time_snack_pm", "merenda"], ["time_dinner", "cena"]]) {
    if (t(byMap[map])) base[slotKey(slot)] = byMap[map];
  }
  if (t(byMap.time_training)) base.training = byMap.time_training;
  const days = (Array.isArray(byMap.other_days) ? byMap.other_days : []).map(weekdayNumber).filter(d => d !== null);
  const variant = days.length && t(byMap.other_days_training)
    ? { kind: "days", name: days.length === 1 ? WEEKDAY_OPTIONS[(days[0] + 6) % 7] : "Giorni diversi", days, times: { training: byMap.other_days_training } }
    : null;
  return { base, variant };
}

// Mette gli orari della scheda negli orari dell'atleta senza toccare quelli che ha già scelto lui.
export function withIntakeTimes(times = {}, { base = {}, variant = null } = {}) {
  let out = { ...times };
  for (const [k, v] of Object.entries(base)) if (!out[k]) out[k] = v;
  if (variant && !variantsOf(out).length) out = withVariant(out, variant);
  return out;
}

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
