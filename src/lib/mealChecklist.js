// Pasto come lista da spuntare (vocale Nave 5/12): per ogni gruppo del piano tutte le alternative,
// si spunta quella mangiata. Frutta e verdura invece si scrivono.
import { foodRole } from "./recipes.js";

const ROLE_TITLE = {
  oats: "Carboidrati", pasta: "Carboidrati", rice: "Carboidrati", potato: "Carboidrati", bread: "Carboidrati",
  egg: "Proteine", fish: "Proteine", meat: "Proteine", dairy: "Proteine", legume: "Proteine",
  veg: "Verdura", fruit: "Frutta", sweet: "Dolce", fat: "Grassi",
};

const names = option => (option?.components || []).map(c => c.name);

// Un gruppo si scrive a mano se ogni sua alternativa è solo frutta o solo verdura "a porzione".
export const freeTextGroup = group => (group?.options || []).length > 0 && group.options.every(o => {
  const n = names(o);
  return n.length === 1 && /^(frutta|verdur)/i.test(n[0].trim());
});

// Titolo del gruppo dal ruolo più frequente fra le alternative (Carboidrati, Proteine...).
export const groupTitle = group => {
  if (freeTextGroup(group)) return /^verdur/i.test(names(group.options[0])[0]) ? "Verdura" : "Frutta";
  const count = {};
  for (const o of group?.options || []) {
    const role = ROLE_TITLE[foodRole(names(o)[0])];
    if (role) count[role] = (count[role] || 0) + 1;
  }
  const best = Object.entries(count).sort((a, b) => b[1] - a[1])[0];
  return best ? best[0] : "Alimenti";
};

export const textOf = v => (v && typeof v === "object" && typeof v.text === "string" ? v.text : "");
