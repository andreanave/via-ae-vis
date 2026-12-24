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
  if (best) return best[0];
  const first = names(group?.options?.[0])[0] || "";
  return /^maionese/i.test(first) ? "Grassi" : /^sale\b/i.test(first) ? "Condimenti" : "Alimenti";
};

export const textOf = v => (v && typeof v === "object" && typeof v.text === "string" ? v.text : "");

// Porzione di frutta del piano come alimento in grammi, per calcolare una sostituzione per macronutrienti:
// il frutto scelto dall'atleta se è uno solo, altrimenti la mela della tabella del nutrizionista
// (le porzioni della tabella sono equivalenti fra loro).
export const fruitBase = (group, value, table) => {
  const c = group?.options?.[0]?.components?.[0] || {};
  const picked = value?.items?.length === 1 && value.items[0].grams ? value.items[0] : null;
  if (picked) return { name: picked.name, qty: picked.grams, unit: "g" };
  if (c.unit === "g" && Number(c.qty) > 0) return { name: "Mela", qty: Number(c.qty), unit: "g" };
  const portions = c.unit === "porzione" ? Number(c.qty) || 1 : 1;
  const entries = (table?.entries || []).filter(e => e.unit === "g" && Number(e.qty) > 0);
  const e = entries.find(x => /^mel[ae]\b/i.test(x.name)) || entries[0];
  return { name: e?.name || "Mela", qty: Math.round((e ? Number(e.qty) : 150) * portions), unit: "g" };
};
