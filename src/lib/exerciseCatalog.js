// Catalogo esercizi più snello (Nave 10/12): due livelli di categoria (zona › gruppo muscolare),
// l'attrezzo come secondo filtro e una ricerca che ignora accenti, trattini e maiuscole.
import { MUSCLE_GROUPS } from "./programEdit.js";

export const MUSCLE_AREAS = [
  ["Petto e spalle", ["Pettorali", "Deltoidi"]],
  ["Schiena", ["Dorsali", "Upper-back", "Erettori spinali"]],
  ["Braccia", ["Bicipiti", "Tricipiti", "Avambracci"]],
  ["Gambe", ["Quadricipiti", "Ischiocrurali", "Glutei", "Adduttori coscia", "Abduttori coscia", "Polpacci", "Tibiali"]],
  ["Core", ["Addominali", "Core"]],
];
export const areaOf = group => MUSCLE_AREAS.find(([, gs]) => gs.includes(group))?.[0] || null;

export const EQUIPMENT = ["Bilanciere", "Manubri", "Cavi", "Macchina", "Corpo libero", "Kettlebell", "Elastici", "Altro"];
const GUESS = [
  ["Cavi", /\bcav[oi]\b|\bcorda\b|pulley|cable/],
  ["Manubri", /manubri|manubrio|dumbbell/],
  ["Bilanciere", /bilanciere|barbell|\bez\b|trap.?bar/],
  ["Kettlebell", /kettlebell|\bkb\b/],
  ["Elastici", /elastic|banda|band\b/],
  ["Macchina", /macchina|machine|leg.?press|pressa|smith|hack|pec.?deck|lat.?machine|pulldown|pull.?down|chest.?press|leg.?(curl|extension)|seated|seduto/],
  ["Corpo libero", /corpo libero|trazion|pull.?up|chin.?up|dip\b|push.?up|piegament|plank|crunch|ab.?roller|affond|burpee/],
];
export const normalize = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
export const guessEquipment = name => GUESS.find(([, re]) => re.test(normalize(name)))?.[0] || null;
export const equipmentOf = ex => ex?.equipment || (ex?.bodyweight ? "Corpo libero" : guessEquipment(ex?.name));

// Filtro del catalogo: ricerca su nome, gruppo e attrezzo (ogni parola deve esserci), poi zona, gruppo e attrezzo.
export function filterCatalog(list, { query = "", area = null, group = null, equipment = null } = {}) {
  const words = normalize(query).split(" ").filter(Boolean);
  return (list || []).filter(ex => {
    if (group && ex.muscle_group !== group) return false;
    if (area && areaOf(ex.muscle_group) !== area) return false;
    if (equipment && equipmentOf(ex) !== equipment) return false;
    if (!words.length) return true;
    const text = normalize(`${ex.name} ${ex.muscle_group || ""} ${equipmentOf(ex) || ""}`);
    return words.every(w => text.includes(w));
  });
}

// Sezioni per gruppo muscolare nell'ordine della lista di Nave, "Senza gruppo" in fondo.
export function catalogSections(list) {
  const map = new Map();
  for (const ex of list) {
    const g = ex.muscle_group || "Senza gruppo";
    if (!map.has(g)) map.set(g, []);
    map.get(g).push(ex);
  }
  const order = [...MUSCLE_GROUPS, "Senza gruppo"];
  const rank = g => (order.includes(g) ? order.indexOf(g) : order.length - 1.5);
  return [...map.entries()]
    .sort((a, b) => rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0], "it"))
    .map(([g, items]) => [g, items.sort((x, y) => x.name.localeCompare(y.name, "it"))]);
}
