// Attrezzatura delle palestre (Nave 12/12): invece di segnare esercizio per esercizio, il coach segna cosa c'è
// in palestra (o nella home gym dell'atleta) e gli esercizi si filtrano da soli. Se ci sono i cavi regolabili
// tutti gli esercizi ai cavi si possono fare; un hack squat invece c'è solo se c'è la macchina.
// Il segno sul singolo esercizio (C'è / No) resta come eccezione e vince sempre: serve per le macchine di marca
// che l'app non riconosce dal nome.
import { equipmentOf, normalize } from "./exerciseCatalog.js";

// Voci dell'attrezzatura, a gruppi come nelle app da palestra. id stabili: si salvano nel database.
export const EQUIPMENT_GROUPS = [
  { name: "Pesi liberi", items: [
    ["bilanciere", "Bilanciere"], ["manubri", "Manubri"], ["kettlebell", "Kettlebell"],
    ["panca", "Panca regolabile"], ["rack", "Rack o gabbia per squat"],
  ] },
  { name: "Cavi", items: [
    ["cavi", "Cavi regolabili (croce cavi)"], ["lat_machine", "Lat machine"], ["pulley", "Pulley (rematore basso)"],
  ] },
  { name: "Macchine gambe", items: [
    ["leg_press", "Leg press"], ["hack_squat", "Hack squat"], ["pendulum", "Pendulum squat"], ["leg_extension", "Leg extension"],
    ["leg_curl", "Leg curl"], ["adductor", "Adductor machine"], ["abductor", "Abductor machine"], ["glute_machine", "Hip thrust o glute machine"],
    ["calf_machine", "Calf machine"],
  ] },
  { name: "Macchine busto e braccia", items: [
    ["chest_press", "Chest press"], ["pectoral", "Pectoral o butterfly"], ["shoulder_press", "Shoulder press"],
    ["row_machine", "Rematore a macchina"], ["arm_machine", "Curl o tricipiti a macchina"], ["multipower", "Multipower"],
  ] },
  { name: "Corpo libero e altro", items: [
    ["sbarra", "Sbarra per trazioni"], ["parallele", "Parallele per dip"], ["panca_romana", "Panca romana"],
    ["elastici", "Elastici"], ["trx", "TRX o anelli"], ["fitball", "Fitball"],
  ] },
];
export const EQUIPMENT_ITEMS = EQUIPMENT_GROUPS.flatMap(g => g.items.map(([id, label]) => ({ id, label, group: g.name })));
const LABEL = Object.fromEntries(EQUIPMENT_ITEMS.map(i => [i.id, i.label]));
export const equipmentLabel = id => LABEL[id] || id;

// Cosa basta al posto di un attrezzo: con i cavi regolabili si fa anche il rematore basso.
const ALSO = { pulley: ["cavi"] };

// Macchine e attrezzi riconosciuti dal nome dell'esercizio, dal più specifico.
const BY_NAME = [
  ["hack_squat", /\bhack\b/],
  ["pendulum", /\bpendulum\b/],
  ["leg_press", /\bleg ?press\b|\bpressa\b/],
  ["leg_extension", /\bleg ?extension\b/],
  ["leg_curl", /\bleg ?curl\b/],
  ["adductor", /\badductor\b|\badduttor/],
  ["abductor", /\babductor\b|\babduttor/],
  ["calf_machine", /\bcalf\b.*\b(machine|macchina)\b/],
  ["glute_machine", /\bglute ?machine\b|\bhip thrust\b.*\bmacchina\b/],
  ["chest_press", /\bchest ?press\b/],
  ["pectoral", /\bpectoral\b|\bbutterfly\b|\bpeck ?deck\b|\bpec ?deck\b/],
  ["shoulder_press", /\bshoulder ?press\b.*\b(machine|macchina)\b/],
  ["lat_machine", /\blat ?machine\b/],
  ["pulley", /\bpulley\b|\blow row\b/],
  ["multipower", /\bmultipower\b|\bsmith\b/],
  ["sbarra", /\btrazion|\bpull ?up\b|\bchin ?up\b/],
  ["parallele", /\bdips?\b|\bparallel/],
  ["panca_romana", /\bpanca romana\b|\bhyperextension\b/],
  ["trx", /\btrx\b|\banelli\b/],
  ["fitball", /\bfitball\b|\bswiss ball\b/],
];
// Solo per gli esercizi a macchina: nomi generici che altrimenti si confonderebbero ("curl", "rematore").
const MACHINE_ONLY = [
  ["row_machine", /\bseated row\b|\brow machine\b|\brematore\b|\brow\b/],
  ["arm_machine", /\bcurl\b|\btricip|\bbicip|\btriceps\b|\bbiceps\b/],
  ["shoulder_press", /\bshoulder press\b|\blento\b|\bmilitary\b/],
];
const CATEGORY = { Bilanciere: "bilanciere", Manubri: "manubri", Kettlebell: "kettlebell", Cavi: "cavi", Elastici: "elastici", Multipower: "multipower" };

// Attrezzi che servono per un esercizio. null = non si capisce (macchina di marca, "Altro"): va segnato a mano.
// exercise.needs (scelto dal coach nel modulo) vince sulla deduzione.
export function needsOf(exercise) {
  if (Array.isArray(exercise?.needs) && exercise.needs.length) return [...exercise.needs];
  const name = normalize(exercise?.name);
  const category = equipmentOf(exercise || {});
  const out = new Set();
  const specific = BY_NAME.find(([, re]) => re.test(name))?.[0]
    || (category === "Macchina" ? MACHINE_ONLY.find(([, re]) => re.test(name))?.[0] : undefined);
  if (specific) out.add(specific);
  if (CATEGORY[category] && !(category === "Cavi" && /^(lat_machine|pulley)$/.test(specific || ""))) out.add(CATEGORY[category]);
  // Panca e rack servono ai pesi liberi: "spinte su panca 30° con manubri", "squat con bilanciere".
  if (/\bpanca\b/.test(name) && !/\bpanca romana\b/.test(name) && ["Bilanciere", "Manubri", "Cavi", "Kettlebell"].includes(category)) out.add("panca");
  if (category === "Bilanciere" && /\b(squat|military|lento avanti|panca piana|bench)\b/.test(name)) out.add("rack");
  if (category === "Macchina" && !specific) return null;
  if (category === "Altro" || (!category && !specific)) return null;
  return [...out];
}

const has = (equipment, id) => equipment.has(id) || (ALSO[id] || []).some(x => equipment.has(x));

/**
 * Si può fare in questa palestra? gym = { equipment: Set di id, marks: Map exercise_id -> boolean }.
 * Torna { status: "si" | "no" | "", missing: [id], by: "segno" | "attrezzi" | "" }.
 * status "" = non si sa: attrezzatura non ancora segnata, o esercizio che l'app non sa leggere.
 */
export function availability(gym, exercise) {
  if (!gym || !exercise) return { status: "", missing: [], by: "" };
  if (exercise.id && gym.marks?.has(exercise.id)) return { status: gym.marks.get(exercise.id) ? "si" : "no", missing: [], by: "segno" };
  if (!gym.equipment?.size) return { status: "", missing: [], by: "" };
  const needs = needsOf(exercise);
  if (!needs) return { status: "", missing: [], by: "" };
  const missing = needs.filter(id => !has(gym.equipment, id));
  return { status: missing.length ? "no" : "si", missing, by: "attrezzi" };
}

// Mappa exercise_id -> true/false per tutto il catalogo (forma che usano scheda e scelta degli esercizi).
export function availabilityMap(catalog, gym) {
  const out = new Map();
  for (const ex of catalog || []) {
    const { status } = availability(gym, ex);
    if (status) out.set(ex.id, status === "si");
  }
  return out;
}

export const missingText = missing => (missing.length ? `Manca: ${missing.map(equipmentLabel).join(", ")}` : "");

// Attrezzi che il catalogo usa davvero, per proporli in cima quando si compila una palestra nuova.
export function usedByCatalog(catalog) {
  const counts = new Map();
  for (const ex of catalog || []) for (const id of needsOf(ex) || []) counts.set(id, (counts.get(id) || 0) + 1);
  return counts;
}
