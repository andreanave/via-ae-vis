// Regole per proporre e controllare una sostituzione alimentare, valide per qualunque tipo di dieta.
// Nascono dal metodo che Nave usa a mano (7/12): un alimento può sostituirne un altro solo se
//   1. copre lo stesso ruolo nel pasto (il gruppo del piano: proteine, carboidrati, grassi, frutta, verdura);
//   2. ha senso in quel pasto (a colazione non si mette il tonno al posto dello yogurt);
//   3. una volta calcolata la grammatura, gli altri macronutrienti restano entro una tolleranza dichiarata.
// Qui non ci sono alimenti "cablati" di una dieta particolare: solo ruoli, registri e tolleranze.

import { excludedWord, practice } from "./practice.js";
import { isAlone } from "./soloState.js";

const num = v => (v === null || v === undefined || v === "" || Number.isNaN(Number(v)) ? null : Number(v));
const kcalOf = p => 4 * (num(p?.carbs_g) ?? 0) + 4 * (num(p?.protein_g) ?? 0) + 9 * (num(p?.fat_g) ?? 0);

// Quota di energia che ogni macronutriente porta in 100 g: dice davvero a cosa serve un alimento,
// molto meglio del macro "più alto in grammi" (i legumi hanno più carboidrati che proteine, ma sono la proteina del pasto).
export function macroShares(per100) {
  const t = kcalOf(per100);
  if (!t) return { carbs: 0, protein: 0, fat: 0 };
  return {
    carbs: (4 * (num(per100?.carbs_g) ?? 0)) / t,
    protein: (4 * (num(per100?.protein_g) ?? 0)) / t,
    fat: (9 * (num(per100?.fat_g) ?? 0)) / t,
  };
}

// ── Ruolo nel pasto ────────────────────────────────────────────────────────────
// Il ruolo vero viene dal piano: è il gruppo sotto cui il nutrizionista ha messo l'alimento
// ("PROTEINE", "CARBOIDRATI"...). Se manca si deduce dal nome e, da ultimo, dai macro.

export const ROLE_LABEL = { protein: "proteine", carbs: "carboidrati", fat: "grassi", fruit: "frutta", veg: "verdura", sweet: "dolce" };
const TITLE_ROLE = [[/protein/i, "protein"], [/carboidr|cereal|amid/i, "carbs"], [/grass|condiment|lipid/i, "fat"],
  [/frutt/i, "fruit"], [/verdur|ortagg/i, "veg"], [/dolc|zucchero/i, "sweet"]];

const NAME_ROLE = [
  ["veg", /verdur|ortagg|zucchin|insalat|broccol|spinac|melanzan|peperon|pomodor|carot|cavol|asparag|funghi|fagiolini|finocchi|lattuga|rucola|passata di pomodoro/i],
  ["fruit", /\bfrutta\b(?! secca| a guscio)|frutti di bosco|banana|\bmela\b|\bpera\b|mirtill|fragol|\bkiwi\b|arancia|ananas|pesca\b|albicocc|uva\b/i],
  ["sweet", /miele|marmellata|confettura|cioccolat|zucchero|sciroppo|cacao\b/i],
  ["fat", /\bolio\b|frutta (secca|a guscio)|\bburro\b|avocado|\bnoci\b|mandorl|nocciol|arachid|anacard|pistacch|semi di|olive\b|crema di (mandorl|nocciol|arachid)/i],
  ["protein", /pollo|tacchino|manzo|vitello|bovino|maiale|lonza|bresaola|prosciutto|speck|macinat|hamburger|carne|merluzzo|salmone|tonno|sgombro|pesce|orata|branzino|spigola|gamber|seppi|polpo|calamar|platessa|nasello|spada|sardin|alici|acciugh|\buov|albume|yogurt|skyr|ricotta|fiocchi di latte|kefir|\blatte\b|mozzarell|formaggi|parmigian|grana\b|feta|scamorza|quark|legum|\bceci\b|lenticch|fagioli|piselli|\bfave\b|edamame|\bsoia\b|tofu|tempeh|whey|proteine in polvere|isolat/i],
  ["carbs", /pasta|\briso\b|pane\b|piadin|gallett|fette biscottat|tortill|crackers?|grissin|patat|farro|orzo|quinoa|cous ?cous|gnocchi|polenta|bulgur|grano saraceno|amaranto|miglio|avena|porridge|corn ?flakes|muesli|granola|cereali|farina/i],
];

// Un "dolce" che porta soprattutto grassi (cioccolato fondente) si scambia sui grassi, non sui carboidrati:
// sui carboidrati 10 g di fondente al 90% valgono 1-2 g di marmellata (Nave 11/12).
function fatSweet(role, per100) {
  if (role !== "sweet" || !per100) return role;
  const s = macroShares(per100);
  return s.fat > s.carbs ? "fat" : role;
}

// Ruolo di un alimento nel pasto. groupTitle = titolo del gruppo del piano (ha sempre la precedenza).
export function slotRole({ groupTitle = "", name = "", per100 = null } = {}) {
  const byTitle = TITLE_ROLE.find(([re]) => re.test(groupTitle))?.[1];
  if (byTitle) return fatSweet(byTitle, per100);
  const byName = NAME_ROLE.find(([, re]) => re.test(name))?.[0];
  if (byName) return fatSweet(byName, per100);
  const kcal = num(per100?.kcal);
  if (kcal !== null && kcal < 40) return "veg";
  const s = macroShares(per100);
  const best = Object.entries({ carbs: s.carbs, protein: s.protein, fat: s.fat }).sort((a, b) => b[1] - a[1])[0];
  return best?.[1] > 0 ? best[0] : "veg";
}

// Macronutriente da tenere uguale nello scambio: quello del ruolo del gruppo, non quello più abbondante.
// Per la verdura si scambia a peso; per la frutta contano i carboidrati.
export const MACRO_OF_ROLE = { protein: "protein_g", carbs: "carbs_g", fat: "fat_g", fruit: "carbs_g", sweet: "carbs_g", veg: "weight" };
export const anchorMacro = role => MACRO_OF_ROLE[role] || "weight";

// Quanto un alimento è adatto a coprire quel ruolo: quota di energia del macro del ruolo.
// Il metro è l'alimento del piano, non una soglia fissa, così la regola vale per qualunque dieta:
// un sostituto deve portare quel macronutriente con una densità paragonabile all'originale.
// Senza originale resta una soglia assoluta prudente.
const ROLE_MIN_SHARE = { protein: 0.25, carbs: 0.45, fat: 0.55, fruit: 0.5, sweet: 0.5 };
const ROLE_FLOOR = { protein: 0.15, carbs: 0.3, fat: 0.3, fruit: 0.3, sweet: 0.3 };
const SHARE_OF_ORIGINAL = 0.6;
const ROLE_KEY = { protein: "protein", carbs: "carbs", fat: "fat", fruit: "carbs", sweet: "carbs" };

export function coversRole(per100, role, original = null) {
  if (role === "veg" || !ROLE_KEY[role]) return true;
  const share = macroShares(per100)[ROLE_KEY[role]];
  if (!original) return share >= ROLE_MIN_SHARE[role];
  const want = macroShares(original)[ROLE_KEY[role]];
  return share >= Math.max(ROLE_FLOOR[role], want * SHARE_OF_ORIGINAL);
}

// ── Contesto del pasto ─────────────────────────────────────────────────────────
// Un alimento può essere giusto per macro e sbagliato da mangiare: il tonno al naturale non va
// a colazione al posto dello yogurt, i corn flakes non vanno a cena al posto dei legumi.

export const mealContext = mealName =>
  /colazion/i.test(mealName || "") ? "colazione"
    : /spuntin|merend|pre.?(work|allen)|post.?(work|allen)|intra/i.test(mealName || "") ? "spuntino"
      : "principale";

// Registro culinario di un alimento: dove si mangia davvero.
// "colazione" = tipico della prima colazione; "salato" = piatto salato da pranzo o cena; "sempre" = va ovunque.
const BREAKFAST_ONLY = /corn ?flakes|soffiat|prima colazione|muesli|granola|cereali da|fette biscottat|biscott|marmellata|confettura|miele|crema di (nocciol|cacao)|brioche|cornetto|porridge|crema di riso/i;
const SAVOURY_ONLY = /tonno|merluzzo|salmone|sgombro|pesce|orata|branzino|spigola|gamber|seppi|polpo|calamar|platessa|nasello|spada|sardin|alici|acciugh|pollo|tacchino|manzo|vitello|bovino|maiale|lonza|macinat|hamburger|carne|salsicc|\bceci\b|lenticch|fagioli|piselli|\bfave\b|edamame|tofu|tempeh|legum|mozzarell|scamorza|feta|burrata|insalat|zucchin|broccol|spinac|melanzan|peperon|patat|polenta|gnocchi|cous ?cous|\briso\b|pasta\b/i;

export const foodRegister = name =>
  BREAKFAST_ONLY.test(name || "") ? "colazione" : SAVOURY_ONLY.test(name || "") ? "salato" : "sempre";

/**
 * L'alimento ha senso in questo pasto?
 * Il piano comanda: se il piano stesso mette un alimento salato a colazione, allora a colazione il salato va bene
 * (e viceversa). Si blocca solo chi cambia registro rispetto a quello che c'era nel piano.
 */
export function fitsMeal(candidateName, mealName, originalName = "") {
  if (!practice().nutrition.mealRule) return true; // il coach ha spento la regola del momento del pasto
  const reg = foodRegister(candidateName);
  if (reg === "sempre") return true;
  const context = mealContext(mealName);
  const same = foodRegister(originalName) === reg;
  if (same) return true;
  if (reg === "salato") return context !== "colazione";
  return context !== "principale"; // roba da colazione: ok a colazione e negli spuntini, non a pranzo o cena
}

// ── Tolleranze ─────────────────────────────────────────────────────────────────
// Riferimento di lavoro (non una soglia clinica): su un singolo alimento scambiato si accetta
// uno scostamento piccolo in assoluto o in proporzione a quanto quell'alimento pesa nel pasto.
// Sono quelle del coach (base: ±5 carboidrati, ±3 proteine, ±3 grassi, ±40 kcal). 0 = quel valore non si controlla.
export const tolerance = () => {
  const r = practice().nutrition;
  return { carbs_g: r.tolCarbs || Infinity, protein_g: r.tolProtein || Infinity, fat_g: r.tolFat || Infinity, kcal: r.tolKcal || Infinity };
};
const SHARE = 0.15; // oppure il 15% di quanto ne portava l'alimento del piano, se è un alimento grande
const OFF_FACTOR = 2.5; // oltre questo multiplo della tolleranza la sostituzione non si propone

const limitFor = (key, originalAmount) => Math.max(tolerance()[key], Math.abs(originalAmount || 0) * SHARE);

/**
 * Controllo di una sostituzione già calcolata.
 * original/replacement: valori per 100 g; grams/newGrams: le due grammature.
 * Torna { level: "ok" | "warn" | "off", off: [chiavi fuori tolleranza], deltas, limits }.
 * "off" = da non proporre; "warn" = si propone ma con lo scostamento scritto accanto.
 */
export function checkMacros(original, grams, replacement, newGrams, anchor = null) {
  const at = (p, g) => Object.fromEntries(["kcal", "carbs_g", "protein_g", "fat_g"]
    .map(k => [k, num(p?.[k]) === null ? null : (num(p[k]) * g) / 100]));
  const a = at(original, grams), b = at(replacement, newGrams);
  const deltas = {}, limits = {}, off = [], warn = [];
  for (const k of ["kcal", "carbs_g", "protein_g", "fat_g"]) {
    if (a[k] === null || b[k] === null) { deltas[k] = null; continue; }
    const d = b[k] - a[k];
    deltas[k] = d;
    if (k === anchor) continue; // il macro su cui si è calcolata la grammatura è uguale per costruzione
    const lim = limitFor(k, a[k]);
    limits[k] = lim;
    if (Math.abs(d) > lim * OFF_FACTOR) off.push(k);
    else if (Math.abs(d) > lim) warn.push(k);
  }
  return { level: off.length ? "off" : warn.length ? "warn" : "ok", off, warn, deltas, limits };
}

// Grammatura improbabile in cucina: più del triplo o meno di un terzo dell'alimento del piano
// per lo stesso ruolo (es. 400 g di pasta per sostituire 80 g di riso).
// La frutta è quasi tutta acqua: 150 g di mela valgono 20 g di fette biscottate, quindi lì conta solo il tetto.
export const plausibleGrams = (grams, newGrams, role) =>
  role === "veg" || !(grams > 0) ? true
    : role === "fruit" ? newGrams / grams >= 1 / 12 && newGrams / grams <= 3
      : newGrams / grams >= 1 / 3 && newGrams / grams <= 3;

// Bevande (Nave 12/12: "latte, 500 g al posto delle patate a cena"): una bevanda sostituisce solo un'altra bevanda
// o un latticino da cucchiaio (latte al posto dello yogurt sì), mai un cibo solido come patate, pane o riso.
const DRINK = /\blatte\b(?! (in polvere|condensato))|bevanda|\bdrink\b|succo|spremut|kefir|frullat|smoothie|da bere|\bthe\b|\btè\b|caff[eè]|acqua di cocco|\bbrodo\b/i;
const SPOONABLE = /yogurt|skyr|\bquark\b|budino|porridge/i;
export const isDrink = name => DRINK.test(String(name || "")) && !/fiocchi di latte|formaggi|mozzarell|ricotta/i.test(String(name || ""));
// liquid: valori per 100 ml (etichetta di una bevanda), anche se il nome non lo dice.
export const drinkSwapOk = (candidateName, originalName, liquid = false) =>
  !(liquid || isDrink(candidateName)) || !originalName || isDrink(originalName) || SPOONABLE.test(originalName);

/**
 * Verdetto completo su un candidato. Tutto quello che l'interfaccia deve sapere per mostrarlo o scartarlo.
 * ctx: { role, mealName, originalName, candidateName }
 */
export function judgeSwap({ original, grams, replacement, newGrams, anchor, ctx = {} }) {
  const role = ctx.role || "carbs";
  if (excludedWord(ctx.candidateName)) {
    return { ok: false, level: "off", reason: isAlone() ? "Non è adatto a questo pasto." : "Il tuo coach non lo prevede.", deltas: {} };
  }
  if (!coversRole(replacement, role, original)) {
    return { ok: false, level: "off", reason: `Non copre le ${ROLE_LABEL[role] || role} di questo gruppo.`, deltas: {} };
  }
  if (!fitsMeal(ctx.candidateName, ctx.mealName, ctx.originalName)) {
    return { ok: false, level: "off", reason: `Non è un alimento da ${mealContext(ctx.mealName)}.`, deltas: {} };
  }
  if (!drinkSwapOk(ctx.candidateName, ctx.originalName, ctx.candidateLiquid)) {
    return { ok: false, level: "off", reason: "Una bevanda non prende il posto di un cibo solido.", deltas: {} };
  }
  if (!plausibleGrams(grams, newGrams, role)) {
    return { ok: false, level: "off", reason: "La grammatura verrebbe fuori scala.", deltas: {} };
  }
  const m = checkMacros(original, grams, replacement, newGrams, anchor);
  return { ok: m.level !== "off", level: m.level, reason: m.level === "off" ? "Gli altri valori cambiano troppo." : "", ...m };
}

// ── Fonti ──────────────────────────────────────────────────────────────────────
// Gerarchia del metodo: l'etichetta del prodotto che l'atleta ha in casa batte le tabelle generiche.
// Serve sia a ordinare i candidati sia a dire da dove arriva il numero mostrato.
export const SOURCE_RANK = { label: 0, manufacturer: 1, crea: 2, bda_ieo: 3, institutional: 4, ciqual: 5, off: 6, manual: 7 };
export const sourceRank = source => (SOURCE_RANK[source] ?? 9);
// Valori generici: il peso calcolato è buono finché il prodotto vero non dice altro.
export const isGenericSource = source => !["label", "manufacturer"].includes(source);
