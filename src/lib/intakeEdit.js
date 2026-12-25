// Modifiche al questionario base del coach (Nave 24/12): funzioni pure, usate dall'editor e dall'importazione da file.
// Chi l'ha già ricevuto tiene la sua copia: qui si cambia solo quello che si manda da adesso in poi.
import { ALLERGENS } from "./planSuggestions.js";
import { QUESTION_TYPES, WEEKDAY_OPTIONS, newQuestionKey, questionsOf } from "./intake.js";

export const hasOptions = type => type === "choice" || type === "multi";

// Dove può andare la risposta, in base al tipo di domanda. Allergie e giorni funzionano solo con le scelte dell'app.
const FIXED = { allergens: Object.values(ALLERGENS).map(a => a.label), other_days: WEEKDAY_OPTIONS };
const MAP_TYPES = {
  weight: ["number"], lactose: ["yesno"], allergens: ["multi"], diet_other: ["text", "long"],
  time_wake: ["time"], time_bed: ["time"], time_breakfast: ["time"], time_snack_am: ["time"], time_lunch: ["time"], time_snack_pm: ["time"],
  time_dinner: ["time"], time_training: ["time"], other_days: ["multi"], other_days_training: ["time"],
};
export const mapFits = (map, type) => Boolean(MAP_TYPES[map]?.includes(type));
export const mapsFor = (form, question) => {
  const used = new Set(questionsOf(form).filter(x => x.key !== question.key && x.maps_to).map(x => x.maps_to));
  return Object.keys(MAP_TYPES).filter(m => mapFits(m, question.type) && !used.has(m));
};

// Le risposte possibili di una domanda da cui può dipendere un'altra: [[valore, testo]].
export const conditionValues = q => (q?.type === "yesno" ? [["yes", "Sì"], ["no", "No"]] : hasOptions(q?.type) ? (q.options || []).filter(Boolean).map(o => [o, o]) : []);
// Le domande che vengono prima e hanno risposte da scegliere.
export const conditionParents = (form, key) => {
  const all = questionsOf(form);
  return all.slice(0, Math.max(0, all.findIndex(x => x.key === key))).filter(x => conditionValues(x).length);
};

const strip = q => Object.fromEntries(Object.entries(q).filter(([, v]) => v !== undefined && v !== null && v !== ""));
const mapQuestions = (form, fn) => ({ ...form, sections: form.sections.map(s => ({ ...s, questions: (s.questions || []).map(fn) })) });

export function updateQuestion(form, key, patch) {
  const before = questionsOf(form).find(x => x.key === key);
  if (!before) return form;
  const after = { ...before, ...patch };
  if (patch.type && patch.type !== before.type) {
    if (!hasOptions(after.type)) delete after.options; else after.options = before.options?.length ? before.options : ["", ""];
    if (after.type !== "number") delete after.unit;
    if (after.type !== "date") delete after.auto;
    if (after.maps_to && !mapFits(after.maps_to, after.type)) delete after.maps_to;
  }
  if (patch.maps_to && FIXED[patch.maps_to]) after.options = FIXED[patch.maps_to];
  // Scelta riscritta (stesso posto, testo diverso): le domande che dipendono da quella la seguono.
  const renamed = patch.options && before.options?.length === patch.options.length
    ? new Map(before.options.map((o, i) => [o, patch.options[i]]).filter(([a, b]) => a !== b)) : null;
  return mapQuestions(form, x => {
    if (x.key === key) return strip(after);
    if (renamed?.has(x.show_if?.is) && x.show_if.key === key) return { ...x, show_if: { ...x.show_if, is: renamed.get(x.show_if.is) } };
    return x;
  });
}

// Tolta una domanda, quelle che comparivano solo con una sua risposta si vedono sempre: altrimenti non si vedrebbero mai più.
const freeOrphans = form => {
  const byKey = new Map(questionsOf(form).map(x => [x.key, x]));
  return mapQuestions(form, x => {
    if (!x.show_if) return x;
    const parent = byKey.get(x.show_if.key);
    if (parent && (x.show_if.any || conditionValues(parent).some(([v]) => v === x.show_if.is))) return x;
    const { show_if, ...rest } = x; // eslint-disable-line no-unused-vars
    return rest;
  });
};
export const removeQuestion = (form, key) =>
  freeOrphans({ ...form, sections: form.sections.map(s => ({ ...s, questions: s.questions.filter(x => x.key !== key) })) });
export const removeSection = (form, i) => freeOrphans({ ...form, sections: form.sections.filter((_, k) => k !== i) });

export function addQuestion(form, i, question = {}) {
  const key = newQuestionKey(form, question.label || "domanda");
  const q = { label: "", type: "text", ...question, key };
  return { form: { ...form, sections: form.sections.map((s, k) => (k === i ? { ...s, questions: [...s.questions, q] } : s)) }, key };
}
export function duplicateQuestion(form, key) {
  const source = questionsOf(form).find(x => x.key === key);
  const { maps_to, auto, ...rest } = source; // eslint-disable-line no-unused-vars
  const copy = { ...rest, key: newQuestionKey(form, source.label || "domanda") };
  return { key: copy.key, form: { ...form, sections: form.sections.map(s => ({ ...s, questions: s.questions.flatMap(x => (x.key === key ? [x, copy] : [x])) })) } };
}
export const moveItem = (list, from, to) => {
  if (to < 0 || to >= list.length || from === to) return list;
  const next = [...list];
  next.splice(to, 0, next.splice(from, 1)[0]);
  return next;
};
export const moveQuestion = (form, i, from, to) => ({ ...form, sections: form.sections.map((s, k) => (k === i ? { ...s, questions: moveItem(s.questions, from, to) } : s)) });
export function moveToSection(form, key, target) {
  const q = questionsOf(form).find(x => x.key === key);
  if (!q || !form.sections[target] || form.sections[target].questions.includes(q)) return form;
  return { ...form, sections: form.sections.map((s, k) => {
    const questions = s.questions.filter(x => x.key !== key);
    return { ...s, questions: k === target ? [...questions, q] : questions };
  }) };
}

// Prima di salvare: via righe vuote e scelte doppie. problem = la prima domanda da sistemare a mano.
export function cleanForm(form) {
  const out = freeOrphans({ ...form, name: form.name.trim(), sections: form.sections.map(s => strip({
    ...s, title: s.title.trim(), intro: s.intro?.trim(),
    questions: s.questions.map(x => strip({ ...x, label: x.label.trim(), hint: x.hint?.trim(), unit: x.unit?.trim(),
      options: hasOptions(x.type) ? [...new Set((x.options || []).map(o => o.trim()).filter(Boolean))] : undefined })).filter(x => x.label),
  })).map(s => ({ title: "", ...s })) });
  const bad = questionsOf(out).find(x => hasOptions(x.type) && x.options.length < 2);
  return { form: out, problem: bad ? { key: bad.key, message: `«${bad.label}» ha bisogno di almeno due scelte.` } : null };
}

// La riga sotto la domanda, quando è chiusa: tipo di risposta e scelte in breve.
export function questionSummary(q) {
  const parts = [QUESTION_TYPES[q.type] || q.type];
  if (q.unit) parts[0] += ` in ${q.unit}`;
  const options = (q.options || []).filter(Boolean);
  if (hasOptions(q.type)) parts.push(options.length ? options.slice(0, options.length > 5 ? 4 : 5).join(", ") + (options.length > 5 ? ` e altre ${options.length - 4}` : "") : "nessuna scelta");
  return parts.join(" · ");
}
export function conditionText(form, q) {
  if (!q.show_if) return "";
  const parent = questionsOf(form).find(x => x.key === q.show_if.key);
  if (!parent) return "";
  const value = conditionValues(parent).find(([v]) => v === q.show_if.is)?.[1] || q.show_if.is;
  return `Solo se «${parent.label}»${q.show_if.any ? " ha una risposta" : `: ${value}`}`;
}
