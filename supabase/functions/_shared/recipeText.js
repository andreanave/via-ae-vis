// Lettura di una ricetta senza IA (Nave 10/12): regole fisse sul testo, niente servizi esterni né token.
// Lo usano l'app (testo incollato, link già letti) e la edge function ricetta-link (pagine dei blog).
// Tutto quello che esce è una bozza: chi la carica la controlla nell'editor prima di salvarla.

// ── Pulizia del testo dei social ─────────────────────────────────────────────────────────────

const EMOJI = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{20E3}\u{E0020}-\u{E007F}]/gu;
const BULLET = /^\s*(?:[-–—•·*▪▫◦●○►▶︎➡➤✓✔✅☑️]+|\d{1,2}\s*[.)]|\(\d{1,2}\))\s*/u;

export function cleanLine(line) {
  return String(line ?? "")
    .replace(EMOJI, " ")
    .replace(BULLET, "")
    .replace(/(^|\s)#[\p{L}\p{N}_]+/gu, " ")
    .replace(/(^|\s)@[\w.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// ── Intestazioni delle sezioni ─────────────────────────────────────────────────────────────

const ING_HEAD = /^(?:gli\s+)?ingredienti\b|^cosa\s+(?:ti\s+)?serve\b|^occorrente\b|^ingredients\b|^per\s+(?:la|il|lo|le|i|gli)\s+\S+\s*:$/i;
const STEP_HEAD = /^(?:proc[a-z]{0,4}ment[oi]|prepara[sz]ione|come\s+si\s+fa|come\s+(?:la|lo|le|li)\s+prepar|istruzioni|metodo|passaggi|step|directions|method|instructions)\b/i;
const END_HEAD = /^(?:valori\s+nutrizionali|macro|kcal\s+totali|note|consigli|conservazione|tips?)\b/i;

// ── Numeri e unità ─────────────────────────────────────────────────────────────────────────

const WORD_NUM = { un: 1, uno: 1, una: 1, mezzo: 0.5, mezza: 0.5, due: 2, tre: 3, quattro: 4, cinque: 5, sei: 6, otto: 8, dieci: 10 };

function toNumber(raw) {
  const s = String(raw).trim().toLowerCase().replace(",", ".");
  if (WORD_NUM[s] !== undefined) return WORD_NUM[s];
  let m = s.match(/^(\d+)\s*(?:e|\s)\s*(\d+)\/(\d+)$/); // "1 e 1/2", "1 1/2"
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[1]) / Number(m[2]);
  if (s === "½") return 0.5;
  const n = Number(s.replace("½", ".5"));
  return Number.isFinite(n) ? n : null;
}

// unità → [nomi, grammi di un'unità (null = senza grammi, "a piacere")]
const UNITS = [
  ["kg", /^(?:kg|chili|chilo|chilogramm[oi])$/, 1000],
  ["g", /^(?:g|gr|grs|grammi|grammo|gramm)$/, 1],
  ["l", /^(?:l|lt|litro|litri)$/, 1000],
  ["dl", /^(?:dl)$/, 100],
  ["cl", /^(?:cl)$/, 10],
  ["ml", /^(?:ml|millilitri)$/, 1],
  ["cucchiaio", /^(?:cucchiai|cucchiaio|cucchiaii|c\.?|tbsp)$/, 10],
  ["cucchiaino", /^(?:cucchiaini|cucchiaino|cc\.?|tsp)$/, 5],
  ["misurino", /^(?:misurini|misurino|scoop)$/, 30],
  ["tazza", /^(?:tazze|tazza|cup|cups)$/, 200],
  ["vasetto", /^(?:vasetti|vasetto)$/, 125],
  ["scatoletta", /^(?:scatolette|scatoletta|lattina|lattine)$/, 80],
  ["fetta", /^(?:fette|fetta|fettina|fettine)$/, 30],
  ["bustina", /^(?:bustine|bustina)$/, null],
  ["pizzico", /^(?:pizzichi|pizzico|presa|prese)$/, null],
  ["spicchio", /^(?:spicchi|spicchio)$/, null],
  ["foglia", /^(?:foglie|foglia|fogliolina|foglioline)$/, null],
  ["rametto", /^(?:rametti|rametto|ciuffo|ciuffi)$/, null],
  ["manciata", /^(?:manciate|manciata)$/, 30],
];
// Cucchiaio e cucchiaino pesano diversamente se sono grassi (olio, burro) o polveri.
const OILY = /\bolio|\bburro\b|burro d|crema d/i;
const POWDER = /farina|zucchero|cacao|lievito|cannella|protein|whey|semi|sale|spezie|cocco rapè/i;
function unitGrams(unit, name) {
  if (unit.key === "cucchiaio") return OILY.test(name) ? 10 : POWDER.test(name) ? 8 : 15;
  if (unit.key === "cucchiaino") return OILY.test(name) ? 4 : POWDER.test(name) ? 3 : 5;
  return unit.grams;
}

// Pezzi senza unità ("2 uova", "1 banana"): grammi medi di un pezzo, per la prima bozza.
const PIECES = [
  [/^tuorl/i, 18], [/^album/i, 33], [/^uov/i, 55],
  [/^banan/i, 120], [/^mel[ae]\b/i, 150], [/^per[ae]\b/i, 150], [/^aranc/i, 180], [/^kiwi/i, 75], [/^pesc[ah]/i, 150],
  [/^avocad/i, 160], [/^limon/i, 100], [/^pomodor/i, 100], [/^zucchin/i, 200], [/^carot/i, 80], [/^cipoll/i, 100],
  [/^peperon/i, 160], [/^melanzan/i, 250], [/^patat/i, 170], [/^galletta|^gallette/i, 8], [/^piadin/i, 60],
  [/^tortill/i, 30], [/^panin/i, 70], [/^fett[ae] biscottat/i, 9], [/^biscott/i, 8], [/^dattero|^datteri/i, 8],
];

// Parole di "a piacere".
const QB = /\b(?:q\.?\s?b\.?|quanto\s+basta|a\s+piacere|qb)\b/i;

const NUM = String.raw`(?:\d+\s*(?:e\s+)?\d+\/\d+|\d+\/\d+|\d+(?:[.,]\d+)?|½|(?:un|uno|una|mezzo|mezza|due|tre|quattro|cinque|sei|otto|dieci)(?![a-zà-ù]))`;
const LEAD = new RegExp(String.raw`^(${NUM})\s*([a-zA-Zàèéìòù.]+)?\.?\s*(?:di\s+|d['’]\s*)?(.*)$`, "i");
const TAIL = new RegExp(String.raw`^(.*?)[\s:,–—-]+(${NUM})\s*([a-zA-Zàèéìòù.]+)?\.?\s*(?:\(.*\))?$`, "i");

function findUnit(word) {
  if (!word) return null;
  const w = word.toLowerCase().replace(/\.$/, "");
  const hit = UNITS.find(([, re]) => re.test(w));
  return hit ? { key: hit[0], grams: hit[2] } : null;
}

function tidyName(name) {
  return String(name)
    .replace(QB, " ")
    .replace(/\((?:[^)]*)\)/g, " ")
    .replace(/^(?:di|d['’])\s*/i, "")
    .replace(/\s*[,;:.–—-]+\s*$/g, "")
    .replace(/^[\s,;:.–—-]+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Grammi scritti tra parentesi: "1 vasetto di yogurt greco (150 g)".
function gramsInBrackets(text) {
  const m = String(text).match(/\((?:circa\s+)?(\d+(?:[.,]\d+)?)\s*(g|gr|grammi|ml)\b[^)]*\)/i);
  return m ? Number(m[1].replace(",", ".")) : null;
}

/**
 * Una riga di ingrediente → { raw, name, qty, unit, grams } (grams null = "a piacere" o non stimabile).
 * Restituisce null se la riga non sembra un ingrediente.
 */
export function parseIngredientLine(line) {
  const raw = cleanLine(line);
  if (!raw || raw.length > 90) return null;
  const bracket = gramsInBrackets(raw);
  const qb = QB.test(raw);
  let m = raw.match(LEAD);
  if (m && toNumber(m[1]) !== null && (m[3] || m[2])) {
    const qty = toNumber(m[1]);
    let unit = findUnit(m[2]);
    let rest = m[3] || "";
    if (!unit && m[2]) rest = `${m[2]} ${rest}`; // "2 uova": "uova" non è un'unità
    if (/^(?:[a-zà-ù]+)$/i.test(m[2] || "") && !unit && !rest.trim()) rest = m[2];
    const name = tidyName(rest);
    if (!name || /^\d/.test(name)) return null;
    const piece = PIECES.find(([re]) => re.test(name));
    // "Una cena proteica…": un numero in lettere senza unità né pezzo noto non è una dose.
    if (/^[a-z]/i.test(m[1]) && !unit && !piece) return null;
    let grams = null;
    if (bracket) grams = bracket;
    else if (unit) { const g = unitGrams(unit, name); grams = g === null ? null : qty * g; }
    else grams = piece ? qty * piece[1] : null;
    return { raw, name, qty, unit: unit?.key || null, grams: grams === null ? null : Math.round(grams) };
  }
  m = raw.match(TAIL);
  if (m && toNumber(m[2]) !== null) {
    const qty = toNumber(m[2]);
    const unit = findUnit(m[3]);
    const name = tidyName(m[1]);
    if (!name || (!unit && m[3])) return null;
    let grams = bracket;
    if (grams === null && unit) { const g = unitGrams(unit, name); grams = g === null ? null : qty * g; }
    if (grams === null && !unit) {
      const piece = PIECES.find(([re]) => re.test(name));
      grams = piece ? qty * piece[1] : null;
    }
    return { raw, name, qty, unit: unit?.key || null, grams: grams === null ? null : Math.round(grams) };
  }
  if (qb) {
    const name = tidyName(raw);
    return name && name.length <= 60 ? { raw, name, qty: null, unit: null, grams: null } : null;
  }
  return null;
}

// ── Dati della ricetta: porzioni, tempo, cottura ───────────────────────────────────────────

export function servingsOf(text) {
  const s = String(text ?? "").toLowerCase();
  const m = s.match(/(?:per|dosi\s+per|x)\s+(\d{1,2})\s*(?:persone|porzioni|pers\.?|people|servings)\b/)
    || s.match(/\b(\d{1,2})\s*(?:porzioni|persone|servings)\b/)
    || s.match(/^\s*(\d{1,2})\s*$/);
  const n = m ? Number(m[1]) : null;
  return n && n > 0 && n <= 20 ? n : null;
}

export function minutesOf(text) {
  const s = String(text ?? "").toLowerCase();
  let total = 0;
  const h = s.match(/(\d+(?:[.,]\d+)?)\s*(?:ore|ora|h)\b/);
  if (h) total += Number(h[1].replace(",", ".")) * 60;
  const m = s.match(/(\d{1,3})\s*(?:minuti|minuto|min|')(?![a-z])/);
  if (m) total += Number(m[1]);
  return total > 0 && total <= 600 ? Math.round(total) : null;
}

// Durata ISO 8601 dei siti (PT1H15M).
export function isoMinutes(iso) {
  const m = String(iso ?? "").match(/^P(?:\d+D)?T?(?:(\d+)H)?(?:(\d+)M)?/i);
  if (!m) return null;
  const n = Number(m[1] || 0) * 60 + Number(m[2] || 0);
  return n > 0 && n <= 600 ? n : null;
}

const TOOLS = [
  [/friggitrice\s+ad\s+aria|air\s*fryer/i, "Friggitrice ad aria"],
  [/microonde/i, "Microonde"],
  [/\bforno\b|\binforn/i, "Forno"],
  [/vapore|vaporiera/i, "Vapore"],
  [/griglia|piastra/i, "Piastra"],
  [/padella|saltare|soffritt/i, "Padella"],
  [/pentola|pentolino|bollire|lessare/i, "Pentola"],
  [/frullatore|frulla|mixer|minipimer/i, "Frullatore"],
];
export function toolOf(text) {
  return TOOLS.find(([re]) => re.test(text || ""))?.[1] || "";
}

const CATS = [
  [/colazion|pancake|porridge|overnight|oats|crepes?\b|french toast/i, "colazione"],
  [/spuntin|snack|barrett|merend|energy ball/i, "spuntino"],
  [/torta|dolce|biscott|muffin|brownie|cheesecake|tiramis|budino|gelato|plumcake|crema al/i, "dolce"],
  [/pasta|spaghett|penne|fusilli|risott|gnocch|lasagn|zuppa|minestr|vellutat|cous ?cous/i, "primo"],
  [/bowl|poke|insalatona|piatto unico|burger|wrap|piadin|pizza/i, "unico"],
  [/pollo|tacchino|manzo|salmone|tonno|merluzzo|polpett|frittat|uova|omelette|hamburger|filetto|tofu/i, "secondo"],
];
export function catOf(title, text = "") {
  return CATS.find(([re]) => re.test(title || ""))?.[1] || CATS.find(([re]) => re.test(text || ""))?.[1] || "unico";
}

// ── Testo libero (didascalie, descrizioni dei video) ───────────────────────────────────────

const STEP_VERB = /^(?:in\s+una?|poi|quindi|infine|intanto|nel\s+frattempo|una\s+volta|dopo|prima|aggiungi|aggiungere|cuoci|cuocere|mescola|mescolare|frulla|frullare|versa|versare|taglia|tagliare|metti|mettere|inforna|infornare|lascia|lasciare|scalda|scaldare|unisci|unire|impasta|impastare|servi|servire|condisci|condire|trasferisci|forma|formare|spennella|sbatti|sbattere|lava|lavare|sciogli|porta|portare|copri|gira|girare|rosola|rosolare|prepara|preparare|cospargi|completa|decora|spegni|amalgama|amalgamare|stendi|stendere|fai|fate|accendi|preriscalda)\b/i;

// Titoli dei social: niente MAIUSCOLO urlato né "pronto in 20 minuti" in coda.
export function tidyTitle(raw) {
  let t = cleanLine(raw).replace(/[\s,–—-]*\b(?:pront[oaie]|fatt[oaie]|in soli|in)\s+(?:in\s+)?\d+\s*(?:minuti|min)\b.*$/i, "").replace(/[!.:]+$/, "").trim();
  const letters = t.replace(/[^\p{L}]/gu, "");
  if (letters.length > 3 && letters === letters.toUpperCase()) t = t.charAt(0) + t.slice(1).toLowerCase();
  return t;
}

const isHeading = line => /:$/.test(line) && line.length <= 40;

/**
 * Testo di una ricetta (didascalia, descrizione, testo incollato) → bozza
 * { title, ingredients, steps, servings, minutes, tool, cat }.
 * Le dosi sono per porzione quando il testo dice per quante persone è.
 */
export function parseRecipeText(text, { title: given = "" } = {}) {
  const lines = String(text ?? "").replace(/\r/g, "").split("\n").map(cleanLine);
  const ingredients = [];
  const steps = [];
  let title = tidyTitle(given);
  let servings = null;
  let mode = null; // null | "ing" | "steps" | "end"
  let sawSections = false;
  const intro = [];

  const rawLines = String(text ?? "").replace(/\r/g, "").split("\n");
  const shouty = l => { const letters = l.replace(/[^\p{L}]/gu, ""); return letters.length >= 6 && letters === letters.toUpperCase(); };
  let titleFromText = false;
  for (const [n, line] of lines.entries()) {
    if (!line) continue;
    const bare = line.replace(/[:.]\s*$/, "");
    if (ING_HEAD.test(bare) || (ING_HEAD.test(line) && line.length <= 60)) {
      mode = "ing"; sawSections = true;
      servings = servings || servingsOf(line);
      const after = line.split(":").slice(1).join(":").trim();
      if (after) after.split(/\s*[,;]\s*/).forEach(part => { const ing = parseIngredientLine(part); if (ing) ingredients.push(ing); });
      continue;
    }
    if (STEP_HEAD.test(bare)) {
      mode = "steps"; sawSections = true;
      const after = line.split(":").slice(1).join(":").trim();
      if (after.length > 12) steps.push(after);
      continue;
    }
    if (END_HEAD.test(bare)) { mode = "end"; continue; }
    if (mode === "end") continue;
    servings = servings || (line.length < 50 ? servingsOf(line) : null);

    if (mode === "ing") {
      const ing = parseIngredientLine(line);
      if (ing) { ingredients.push(ing); continue; }
      if (isHeading(line)) continue; // "Per la crema:"
      // Una riga lunga dopo gli ingredienti senza intestazione: sono già i passaggi.
      if (line.length > 50 || STEP_VERB.test(line)) { mode = "steps"; steps.push(line); continue; }
      // Riga corta senza dose ("succo di 1 limone", "basilico"): resta tra gli ingredienti, a piacere.
      const name = tidyName(line);
      if (name.length >= 2) ingredients.push({ raw: line, name, qty: null, unit: null, grams: null });
      continue;
    }
    if (mode === "steps") {
      if (isHeading(line)) continue;
      if (line.length >= 8) steps.push(line);
      continue;
    }
    // Prima di ogni intestazione: titolo, presentazione oppure (didascalie senza sezioni) ingredienti e passaggi alla rinfusa.
    const ing = parseIngredientLine(line);
    if (ing) { ingredients.push(ing); continue; }
    // Il nome del piatto è spesso la riga col 📌 o in MAIUSCOLO, dopo una frase di presentazione.
    const marked = /📌|🔸|⭐/u.test(rawLines[n] || "") || shouty(line);
    if (line.length <= 80 && !STEP_VERB.test(line) && (!title || (titleFromText && marked && mode === null))) {
      if (title && titleFromText) intro.push(title);
      if (!given || !title) { title = tidyTitle(line); titleFromText = !marked; }
      continue;
    }
    intro.push(line);
  }

  // Didascalie senza intestazioni: le frasi con un verbo da cucina diventano i passaggi.
  if (!sawSections || !steps.length) {
    for (const line of intro) if (STEP_VERB.test(line) || (ingredients.length && line.length > 40)) steps.push(line);
  }
  // Passaggi scritti tutti di fila: si dividono sulle frasi.
  const split = steps.length === 1 && steps[0].length > 160
    ? steps[0].split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])/).map(s => s.trim()).filter(Boolean)
    : steps;

  const all = lines.join("\n");
  const per = servings && servings > 1 ? servings : 1;
  const perPortion = ingredients.map(i => ({ ...i, grams: i.grams === null ? null : Math.max(1, Math.round(i.grams / per)) }));
  return {
    title: title.slice(0, 120),
    ingredients: dedupe(perPortion),
    steps: split.slice(0, 30).map(s => s.slice(0, 500)),
    servings,
    minutes: minutesOf(all.match(/(?:tempo|pronto in|pronta in|in soli|cottura|preparazione)[^\n]{0,40}/i)?.[0] || "") || null,
    tool: toolOf(all),
    cat: catOf(title, all),
  };
}

function dedupe(list) {
  const seen = new Map();
  for (const i of list) {
    const k = i.name.toLowerCase();
    if (!seen.has(k)) seen.set(k, { ...i });
    else if (i.grams !== null) { const prev = seen.get(k); prev.grams = (prev.grams || 0) + i.grams; }
  }
  return [...seen.values()];
}

// ── Pagine dei blog: dati strutturati schema.org/Recipe ────────────────────────────────────

const decode = s => String(s ?? "")
  .replace(/<[^>]+>/g, " ")
  .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;|&#8217;/g, "'")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/\s+/g, " ").trim();

const isRecipe = node => node && typeof node === "object" && [].concat(node["@type"] || []).some(t => /recipe$/i.test(String(t)));

function findRecipe(node, depth = 0) {
  if (!node || depth > 6) return null;
  if (Array.isArray(node)) { for (const n of node) { const r = findRecipe(n, depth + 1); if (r) return r; } return null; }
  if (typeof node !== "object") return null;
  if (isRecipe(node)) return node;
  for (const k of ["@graph", "mainEntity", "itemListElement"]) { const r = findRecipe(node[k], depth + 1); if (r) return r; }
  return null;
}

function instructionList(node) {
  if (!node) return [];
  if (typeof node === "string") return decode(node).split(/(?<=[.!?])\s+(?=[A-ZÀ-Ú])|\n+/).map(s => s.trim()).filter(Boolean);
  if (Array.isArray(node)) return node.flatMap(instructionList);
  if (node.itemListElement) return instructionList(node.itemListElement);
  return node.text ? [decode(node.text)] : node.name ? [decode(node.name)] : [];
}

/** HTML di una pagina → ricetta schema.org (o null). */
export function recipeFromHtml(html) {
  const blocks = String(html ?? "").match(/<script[^>]+application\/ld\+json[^>]*>[\s\S]*?<\/script>/gi) || [];
  for (const block of blocks) {
    const body = block.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "").trim();
    let data;
    try { data = JSON.parse(body); } catch { try { data = JSON.parse(body.replace(/[\u0000-\u001f]+/g, " ")); } catch { continue; } }
    const r = findRecipe(data);
    if (!r) continue;
    const image = [].concat(r.image || [])[0];
    return {
      title: decode(r.name),
      ingredients: [].concat(r.recipeIngredient || r.ingredients || []).map(decode).filter(Boolean),
      steps: instructionList(r.recipeInstructions).slice(0, 30),
      servings: servingsOf([].concat(r.recipeYield || [])[0] ?? ""),
      minutes: isoMinutes(r.totalTime) || isoMinutes(r.cookTime) || null,
      image: typeof image === "string" ? image : image?.url || "",
      author: decode([].concat(r.author || [])[0]?.name || ""),
      description: decode(r.description).slice(0, 400),
    };
  }
  return null;
}

/** Titolo e descrizione Open Graph di una pagina (quando non c'è la ricetta strutturata). */
export function metaFromHtml(html) {
  const s = String(html ?? "");
  const get = prop => {
    const re = new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]*>`, "i");
    const tag = s.match(re)?.[0] || "";
    return decode(tag.match(/content=["']([^"']*)["']/i)?.[1] || "");
  };
  return {
    title: get("og:title") || decode(s.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] || ""),
    description: get("og:description") || get("description"),
    image: get("og:image"),
  };
}

/** Ricetta strutturata (da recipeFromHtml) → stessa bozza di parseRecipeText. */
export function draftFromStructured(r) {
  const per = r.servings && r.servings > 1 ? r.servings : 1;
  const ingredients = r.ingredients.map(line => parseIngredientLine(line) || { raw: line, name: tidyName(line), qty: null, unit: null, grams: null })
    .filter(i => i.name)
    .map(i => ({ ...i, grams: i.grams === null ? null : Math.max(1, Math.round(i.grams / per)) }));
  const text = [r.title, r.description, ...r.steps].join("\n");
  return {
    title: r.title.slice(0, 120),
    ingredients: dedupe(ingredients),
    steps: r.steps.map(s => s.slice(0, 500)),
    servings: r.servings,
    minutes: r.minutes,
    tool: toolOf(text),
    cat: catOf(r.title, text),
  };
}

// ── Ricettari in PDF: più ricette di fila ──────────────────────────────────────────────────

/**
 * Righe di un ricettario (pagine già ricomposte) → [{ title, page, text }], una voce per ricetta.
 * Una ricetta comincia dal suo titolo, le righe corte appena sopra "Ingredienti", e finisce dove comincia la successiva.
 * pages: [{ page, lines }].
 */
export function splitRecipes(pages) {
  const rows = [];
  for (const p of pages || []) for (const line of p.lines || []) rows.push({ page: p.page, line: cleanLine(line) });
  const heads = rows.map((r, i) => (ING_HEAD.test(r.line.replace(/[:.]\s*$/, "")) && r.line.length <= 60 ? i : -1)).filter(i => i >= 0);
  const starts = heads.map((h, k) => {
    const floor = k ? heads[k - 1] + 1 : 0;
    let s = h;
    // Risale sopra l'intestazione finché trova righe corte che non sono passaggi né ingredienti (titolo, porzioni, tempi).
    while (s - 1 >= floor && h - (s - 1) <= 4) {
      const prev = rows[s - 1].line;
      if (!prev) { s -= 1; continue; }
      if (prev.length > 70 || STEP_VERB.test(prev) || parseIngredientLine(prev) || /[.;]$/.test(prev)) break;
      s -= 1;
    }
    return s;
  });
  return heads.map((h, k) => {
    const chunk = rows.slice(starts[k], k + 1 < heads.length ? starts[k + 1] : rows.length);
    const text = chunk.map(r => r.line).join("\n");
    // Titolo: la riga più vicina sopra "Ingredienti" che non sia porzioni o tempi.
    let titleLine = "";
    for (let i = h - 1; i >= starts[k]; i--) {
      const l = rows[i].line;
      if (!l || /^\d+$/.test(l) || ((servingsOf(l) || minutesOf(l)) && /\d/.test(l) && l.length < 40)) continue;
      titleLine = l;
      break;
    }
    return { title: tidyTitle(titleLine), page: rows[h].page, text };
  }).filter(r => r.text.length > 20);
}
