// Sostituzione di un alimento del piano con un altro del catalogo, a parità del macronutriente principale.
// Valori del catalogo sempre per 100 g (o 100 ml).

const n = v => (v === null || v === undefined || v === "" ? null : Number(v));

// Grammi di un componente del piano (null se è in pezzi, porzioni ecc.).
export const componentGrams = c => (c && (c.unit === "g" || c.unit === "ml") && Number(c.qty) > 0 ? Number(c.qty) : null);

// Peso di un pezzo per gli alimenti che il piano scrive a pezzi, solo per calcolare una sostituzione
// (Nave 11/12: "Uova 3 pezzi" non aveva nessuna alternativa). Parte edibile di un uovo medio (CREA: ~60 g, 88% edibile).
const PIECE_GRAMS = [[/^uov[ao]\b(?!.*(quaglia|oca|anatra))/i, 50]];
export const pieceGrams = c => {
  if (!c || c.unit !== "pezzo" || !(Number(c.qty) > 0)) return null;
  const per = PIECE_GRAMS.find(([re]) => re.test(String(c.name || "").trim()))?.[1];
  return per ? Number(c.qty) * per : null;
};
// Grammi su cui calcolare la sostituzione: quelli del piano, oppure i pezzi convertiti.
export const swapGrams = c => componentGrams(c) ?? pieceGrams(c);

// Macronutriente che porta più energia: è quello da tenere uguale nello scambio.
// Sotto le 40 kcal per 100 g (verdure, ortaggi) si scambia a peso uguale.
export function mainMacro(per100) {
  const kcal = n(per100?.kcal);
  if (kcal !== null && kcal < 40) return "weight";
  const share = { carbs_g: 4 * (n(per100?.carbs_g) ?? 0), protein_g: 4 * (n(per100?.protein_g) ?? 0), fat_g: 9 * (n(per100?.fat_g) ?? 0) };
  const [key, value] = Object.entries(share).sort((a, b) => b[1] - a[1])[0];
  return value > 0 ? key : "weight";
}

export const MACRO_LABEL = { carbs_g: "carboidrati", protein_g: "proteine", fat_g: "grassi", weight: "peso" };

// Arrotonda come si pesa in cucina: al grammo sotto i 20 g, a 5 g sopra.
export const roundGrams = g => (g < 20 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5);

// Grammi del nuovo alimento che danno lo stesso macronutriente dell'originale.
// anchor: il macro da tenere uguale ("carbs_g", "protein_g", "fat_g" o "weight"). Senza anchor si usa
// il macro più abbondante dell'alimento, ma il chiamante dovrebbe passare quello del ruolo del gruppo
// del piano: i legumi stanno nel gruppo delle proteine anche se hanno più carboidrati (Nave 7/12).
// null se il nuovo alimento ne ha troppo poco per essere uno scambio sensato.
export function equivalentGrams(original, grams, replacement, anchor = null) {
  const by = anchor || mainMacro(original);
  if (by === "weight") return { grams: roundGrams(grams), by };
  const have = n(original?.[by]), per = n(replacement?.[by]);
  if (have === null || per === null || per < 1) return null;
  const g = (grams * have) / per;
  if (!(g > 0) || g > 2000) return null;
  return { grams: roundGrams(g), by };
}

// Macro di una quantità.
export function portion(per100, grams) {
  const out = {};
  for (const k of ["kcal", "carbs_g", "protein_g", "fat_g"]) {
    const v = n(per100?.[k]);
    out[k] = v === null ? null : (v * grams) / 100;
  }
  return out;
}

// Differenza fra il nuovo alimento e l'originale.
export function macroDelta(original, grams, replacement, newGrams) {
  const a = portion(original, grams), b = portion(replacement, newGrams);
  const out = {};
  for (const k of Object.keys(a)) out[k] = a[k] === null || b[k] === null ? null : b[k] - a[k];
  return out;
}

// Macro del pasto (stampati sul piano) aggiornati con le sostituzioni: printed { kcal, carbs, protein, fat }.
export function mealMacros(printed, swaps) {
  const map = { kcal: "kcal", carbs: "carbs_g", protein: "protein_g", fat: "fat_g" };
  const out = {};
  let changed = false, extra = 0;
  for (const [k, key] of Object.entries(map)) {
    const base = n(printed?.[k]);
    if (base === null) { out[k] = null; continue; }
    let v = base;
    for (const s of swaps) {
      const d = macroDelta(s.replaces.per100, s.replaces.grams, s.per100, s.grams)[key];
      if (d !== null) { v += d; changed = true; }
    }
    // Il catalogo può dare a un alimento più grassi di quanti il piano ne conti in tutto il pasto (i grissini all'acqua,
    // Nave 24/12: restavano 41 kcal con 25 g di carboidrati). Quello che va sotto zero non c'era: la sua energia torna.
    if (v < 0 && k !== "kcal") extra += -v * (k === "fat" ? 9 : 4);
    out[k] = Math.max(0, Math.round(v));
    if (k === "kcal") out.raw = v;
  }
  const { raw = null } = out;
  delete out.raw;
  if (raw !== null && extra > 0) out.kcal = Math.max(0, Math.round(raw + extra));
  return { ...out, changed };
}

// Condimenti senza alternative da proporre (Nave 6/12: il sale non si sostituisce).
export const NO_SWAP = /^(sale|sale (fino|grosso|iodato|marino|rosa)|pepe|spezie|erbe aromatiche|aceto|aceto balsamico|acqua|limone \(succo\)|succo di limone|dolcificante|stevia|caff[eè]|t[eè]|tisana)\b/i;
export const noSwap = name => NO_SWAP.test(String(name || "").trim());

// Alimenti comuni da proporre come scambio, per macronutriente principale o per gruppo.
const SUGGEST = {
  carbs_g: ["pasta di semola", "riso", "pane di tipo 0", "pane integrale", "patate", "farro", "orzo perlato", "cous cous",
    "fiocchi di avena", "gallette di riso", "quinoa", "polenta"],
  protein_g: ["pollo petto", "tacchino petto", "merluzzo", "tonno al naturale", "bresaola", "salmone", "vitello",
    "fiocchi di latte", "ricotta di vacca", "albume", "gamberi", "seppia"],
  fat_g: ["olio extravergine di oliva", "mandorle", "noci", "nocciole", "burro di arachidi", "avocado", "semi di chia"],
  // Voci del catalogo così come si chiamano (CREA al plurale): "mela" da sola trova le melanzane.
  fruit: ["mele fresche", "pere fresche", "banane fresche", "arance fresche", "kiwi freschi", "fragole fresche", "mirtilli freschi",
    "ananas fresco", "albicocche fresche", "uva fresca", "mandarini freschi", "prugne rosse"],
  weight: ["zucchine", "spinaci", "insalata lattuga", "pomodori", "broccoli", "carote", "finocchi", "fagiolini", "peperoni"],
};
const FRUIT = /frutt/i;
// Carboidrati semplici che possono prendere il posto di una porzione di frutta (spuntini e colazione).
const FRUIT_CARBS = ["datteri secchi", "fette biscottate", "riso soffiato", "miele", "marmellata"];
// Fonti proteiche che a colazione o in uno spuntino si mangiano davvero.
const BREAKFAST_PROTEIN = ["yogurt greco 0%", "skyr", "fiocchi di latte", "ricotta di vacca", "albume", "uova di gallina",
  "latte parzialmente scremato", "proteine whey"];

// Famiglie di alimenti per proporre alternative sensate (prove iPhone 5/12 sera): stessa famiglia e stesso
// contesto del pasto. Cornflakes → avena, farina d'avena, muesli (non polenta o patate); crema di frutta secca
// → frutta secca o altre creme (non salsiccia). L'ordine conta: la prima famiglia che riconosce il nome vince.
export const FAMILIES = [
  { key: "cereali-colazione", re: /corn ?flakes|fiocchi d.?avena|\bavena\b|farina d.?avena|muesli|granola|crema di riso|riso soffiato|farro soffiato|cereali|porridge|fette biscottate/i,
    queries: ["fiocchi di avena", "farina di avena", "corn flakes", "muesli", "crema di riso", "riso soffiato", "fette biscottate", "gallette di riso"] },
  { key: "pane", re: /\bpane\b|piadina|crackers|grissini|gallette|wasa/i,
    queries: ["pane di tipo 0", "pane integrale", "pane di segale", "piadina", "crackers", "gallette di riso", "fette biscottate"] },
  { key: "carbo-pasto", re: /pasta|\briso\b|farro|orzo|quinoa|cous ?cous|gnocchi|polenta|patat|bulgur|grano saraceno|amaranto/i,
    queries: ["pasta di semola", "riso basmati", "riso integrale", "farro", "orzo perlato", "quinoa", "cous cous", "patate", "gnocchi di patate", "grano saraceno"] },
  { key: "creme-frutta-secca", re: /burro d.?arachidi|(crema|burro) (di|alle|al) ?(mandorl|nocciol|arachid|anacard|pistacch|frutta secca)/i,
    queries: ["burro di arachidi", "crema di mandorle", "crema di nocciole", "crema di anacardi", "mandorle", "noci", "nocciole"] },
  { key: "frutta-secca", re: /mandorl|\bnoci\b|\bnoce\b|nocciol|anacard|pistacch|arachid|semi di/i,
    queries: ["mandorle", "noci", "nocciole", "anacardi", "pistacchi", "arachidi tostate", "burro di arachidi", "semi di zucca"] },
  { key: "olio", re: /\bolio\b|\bburro\b/i, queries: ["olio extravergine di oliva", "olio di semi di girasole", "avocado", "mandorle"] },
  { key: "carne-bianca", re: /pollo|tacchino|coniglio/i, queries: ["pollo petto", "tacchino petto", "fesa di tacchino", "coniglio", "vitello magro"] },
  { key: "affettati", re: /bresaola|prosciutto|speck|affettat/i, queries: ["bresaola", "prosciutto crudo sgrassato", "prosciutto cotto", "fesa di tacchino"] },
  { key: "carne-rossa", re: /manzo|vitello|bovino|maiale|lonza|hamburger|macinat|cavallo/i, queries: ["manzo magro", "vitello", "lonza di maiale", "macinato di manzo magro", "bresaola"] },
  { key: "pesce-magro", re: /merluzzo|nasello|platessa|orata|spigola|branzino|sogliola|baccal|gamber|seppi|polpo|calamar|halibut/i,
    queries: ["merluzzo", "nasello", "platessa", "orata", "spigola", "gamberi", "seppia", "polpo"] },
  { key: "pesce-grasso", re: /salmone|sgombro|tonno|pesce spada|sardin|alici|acciughe|trota/i, queries: ["salmone", "tonno al naturale", "sgombro", "pesce spada", "trota", "sardine"] },
  { key: "latticini", re: /yogurt|skyr|fiocchi di latte|ricotta|quark|kefir|\blatte\b|bevanda (di soia|vegetale)/i,
    queries: ["yogurt greco 0%", "skyr", "fiocchi di latte", "ricotta di vacca", "kefir", "yogurt bianco", "latte parzialmente scremato"] },
  { key: "uova", re: /\buov|albume/i, queries: ["uova di gallina", "albume", "fiocchi di latte", "salmone", "sgombro", "tofu", "mozzarella di vacca"] },
  { key: "legumi", re: /\blegum|\bceci\b|lenticch|fagioli\b|fagioli (borlotti|cannellini|neri|rossi)|piselli|\bfave\b|edamame|\bsoia\b|tofu|tempeh/i,
    queries: ["ceci", "lenticchie", "fagioli borlotti", "fagioli cannellini", "piselli", "edamame", "tofu"] },
  { key: "formaggi", re: /parmigian|grana|mozzarell|formaggio|feta|scamorza|emmental/i, queries: ["parmigiano reggiano", "grana padano", "mozzarella light", "feta", "scamorza"] },
  // Frutti di bosco: prima gli altri frutti di bosco, poi la frutta che ha gli stessi carboidrati (Nave 11/12).
  { key: "frutti-di-bosco", re: /frutti di bosco|frutti rossi|mirtill|lampon|\bmore\b|ribes|fragol/i,
    queries: ["mirtilli freschi", "lamponi freschi", "fragole fresche", "more di rovo", "ribes", "kiwi freschi", "arance fresche", "mele fresche", "pere fresche", "ananas fresco"] },
  // Cioccolato fondente: porta soprattutto grassi, quindi si scambia con cacao e frutta secca, non con la marmellata
  // (a cena marmellata e miele non passano e il pasto restava senza alternative, Nave 11/12).
  { key: "cioccolato", re: /cioccolat|\bcacao\b/i,
    queries: ["cioccolato fondente", "cacao amaro", "mandorle dolci secche", "nocciole secche", "noci secche", "anacardi", "burro di arachidi"] },
  { key: "dolce", re: /marmellata|confettura|miele|sciroppo d.?acero/i, queries: ["marmellata", "miele", "confettura extra", "datteri secchi"] },
  { key: "proteine-polvere", re: /whey|proteine in polvere|protein powder|isolat/i, queries: ["proteine whey", "proteine isolate", "proteine vegetali"] },
];
export const familyOf = name => FAMILIES.find(f => f.re.test(name || "")) || null;

// Colazione e spuntini: per un carboidrato senza famiglia riconosciuta si propongono cereali da colazione, non pasta.
const lightMeal = mealName => /colazion|spuntin|merend|pre.?(work|allen)/i.test(mealName || "");

// role: il ruolo del gruppo del piano ("protein", "carbs", "fat", "fruit", "veg", "sweet"). Quando c'è, decide
// il gruppo da cui pescare: senza di lui un alimento misto finisce nel gruppo sbagliato (i legumi fra i carboidrati).
export function suggestionQueries(original, category = "", name = "", mealName = "", role = null) {
  const fam = familyOf(name);
  // La frutta si può cambiare anche con un carboidrato che dà gli stessi grammi di carboidrati (Nave 11/12).
  const fruitCarbs = role === "fruit" ? FRUIT_CARBS : [];
  if (fam) {
    const own = (name || "").toLowerCase();
    return [...fam.queries.filter(q => q !== own && !q.includes(own)), ...fruitCarbs];
  }
  const byRole = { protein: "protein_g", carbs: "carbs_g", fat: "fat_g", fruit: "fruit", veg: "weight", sweet: "carbs_g" }[role];
  const by = byRole || (FRUIT.test(category) ? "fruit" : mainMacro(original));
  if (by === "carbs_g" && lightMeal(mealName)) return FAMILIES[0].queries;
  // Proteine a colazione o in uno spuntino: latticini, uova e polveri, non il pesce o la carne.
  if (by === "protein_g" && lightMeal(mealName)) return BREAKFAST_PROTEIN;
  if (by === "fruit") return [...SUGGEST.fruit, ...fruitCarbs]; // lo stesso frutto lo toglie il pannello (stessa voce)
  return SUGGEST[by] || [];
}

// Quanto due alimenti si somigliano per macro: distanza fra le quote di calorie da carboidrati, proteine e grassi
// (0 = identici). Serve a mettere prima le alternative più simili.
export function macroDistance(a, b) {
  const share = p => {
    const c = (Number(p?.carbs_g) || 0) * 4, pr = (Number(p?.protein_g) || 0) * 4, f = (Number(p?.fat_g) || 0) * 9;
    const t = c + pr + f;
    return t ? [c / t, pr / t, f / t] : [0, 0, 0];
  };
  const x = share(a), y = share(b);
  return Math.abs(x[0] - y[0]) + Math.abs(x[1] - y[1]) + Math.abs(x[2] - y[2]);
}

// Grammi del nuovo alimento che danno le stesse calorie (per "pareggiare" il pasto).
export function equalKcalGrams(per100, kcal) {
  const per = n(per100?.kcal), target = n(kcal);
  if (per === null || per < 1 || target === null || target <= 0) return null;
  const g = (target * 100) / per;
  return g > 0 && g <= 2000 ? roundGrams(g) : null;
}

// Passo di aggiustamento a mano: 1 g sotto i 20 g, altrimenti 5 g.
export function stepGrams(grams, dir) {
  const g = Number(grams) || 0;
  const step = (dir > 0 ? g : g - 1) < 20 ? 1 : 5;
  return Math.min(2000, Math.max(1, roundGrams(g + dir * step)));
}

// Calorie in più o in meno di una sostituzione rispetto all'alimento del piano.
export const swapKcalDelta = sw => {
  const d = macroDelta(sw?.replaces?.per100, sw?.replaces?.grams, sw?.per100, sw?.grams).kcal;
  return d === null ? null : Math.round(d);
};
