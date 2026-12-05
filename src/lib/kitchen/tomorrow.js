// "Stasera per domani": cosa conviene fare la sera prima per i pasti del giorno dopo.
import { componentGrams } from "../substitution.js";
import { chosenComponents, planDays, weekdayName } from "./planDays.js";
import { portionsFor } from "./mealPrep.js";
import { cookedFromRaw, yieldFor } from "./yields.js";

const OATS = /avena/i;
const SOFT = /yogurt|latte|skyr|kefir/i;

/**
 * Promemoria per il giorno `day` (di solito domani).
 * Ritorna { day, label, dayType, tips: [{ id, kind, title, detail }] } dove kind è
 * thaw (scongela), soak (ammollo), prep (porzione pronta), cook (da cucinare), pack (da portare), oats.
 */
export function tomorrowTips({ content, day, picks = new Map(), habits = new Map(), personal = [], preps = [], away = new Set(), avoid = null }) {
  const [info] = planDays(content, day, 1);
  const tips = [];
  if (!info?.dayType) return { day, label: weekdayName(day), dayType: null, tips };
  const thaw = new Set(), soak = new Set();
  for (const meal of info.meals) {
    const foods = meal.groups.flatMap(g => chosenComponents(g, picks, habits, avoid).components);
    const ready = preps.flatMap(p => portionsFor(p, day, meal.key));
    if (ready.length) {
      tips.push({ id: `prep:${meal.key}`, kind: "prep", title: `${meal.name}: porzione pronta`,
        detail: ready.map(r => (r.cooked ? `${r.name} ${r.cooked} g da cotto` : `${r.name} ${r.raw} g da crudo`)).join(", ") });
    }
    const readyNames = new Set(ready.map(r => r.name));
    const toCook = [];
    for (const c of foods) {
      const grams = componentGrams(c);
      const y = grams ? yieldFor(c.name, null, personal) : null;
      if (!y) continue;
      if (y.thaw) thaw.add(c.name);
      if (y.soak) soak.add(c.name);
      if (!readyNames.has(c.name)) toCook.push(`${c.name} ${grams} g crudi`);
    }
    if (toCook.length) {
      const out = away.has(meal.name.trim().toLowerCase());
      tips.push({ id: `cook:${meal.key}`, kind: out ? "pack" : "cook",
        title: out ? `${meal.name} fuori casa: preparalo stasera` : `${meal.name}: da cucinare`,
        detail: toCook.join(", ") });
    }
    if (foods.some(c => OATS.test(c.name)) && foods.some(c => SOFT.test(c.name))) {
      tips.push({ id: `oats:${meal.key}`, kind: "oats", title: `${meal.name}: overnight oats`,
        detail: "Avena e yogurt (o latte) in un barattolo in frigo stasera: domattina è pronta, senza cucinare." });
    }
  }
  if (thaw.size) tips.unshift({ id: "thaw", kind: "thaw", title: "Sposta dal freezer al frigo",
    detail: `Se li hai surgelati: ${[...thaw].join(", ")}. In frigo si scongelano in sicurezza entro domani.` });
  if (soak.size) tips.unshift({ id: "soak", kind: "soak", title: "Metti in ammollo i legumi",
    detail: `${[...soak].join(", ")}: 12 ore in acqua fredda, poi si cuociono.` });
  return { day, label: weekdayName(day), dayType: info.dayType, tips };
}
