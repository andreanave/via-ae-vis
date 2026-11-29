// Resa crudo → cotto: quanto pesa da cotto 1 g di alimento crudo (fattore = cotto / crudo).
// Valori indicativi da tabelle di cucina comuni (pesi a fine cottura, scolato). Variano con pentola, tempo
// e marca: per questo l'atleta può pesare una volta e l'app ricorda la sua resa (tabella food_yields).

// Nome confrontabile: minuscole, senza accenti, senza parole di riempimento.
export const foodKey = name => String(name || "")
  .toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
  .replace(/\(.*?\)/g, " ").replace(/[^a-z0-9 ]/g, " ")
  .replace(/\b(di|del|della|al|alla|allo|e|crud[oaie]|fresc[oaie]|secc[oaie])\b/g, " ")
  .replace(/\s+/g, " ").trim();

export const METHODS = {
  bollito: "lessato",
  padella: "in padella",
  piastra: "alla piastra",
  forno: "al forno",
  vapore: "al vapore",
};

// Ordine: dal più specifico al più generico. fridgeDays: giorni in frigo da cotto, in contenitore chiuso.
const TABLE = [
  { re: /gnocchi/, label: "Gnocchi di patate", group: "cereali", methods: { bollito: 1.0 }, fridgeDays: 2 },
  { re: /pasta.*integral|integral.*pasta/, label: "Pasta integrale", group: "cereali", methods: { bollito: 2.1 }, fridgeDays: 3 },
  { re: /pasta|spaghett|penne|fusill|maccheron|rigaton|linguine|farfalle/, label: "Pasta di semola", group: "cereali", methods: { bollito: 2.0 }, fridgeDays: 3 },
  { re: /riso.*(integral|venere|rosso|selvaggio)/, label: "Riso integrale", group: "cereali", methods: { bollito: 2.6 }, fridgeDays: 2 },
  { re: /riso.*basmati|basmati/, label: "Riso basmati", group: "cereali", methods: { bollito: 2.8, vapore: 2.6 }, fridgeDays: 2 },
  { re: /\briso\b/, label: "Riso", group: "cereali", methods: { bollito: 2.5 }, fridgeDays: 2 },
  { re: /farro/, label: "Farro", group: "cereali", methods: { bollito: 2.4 }, fridgeDays: 3 },
  { re: /orzo/, label: "Orzo perlato", group: "cereali", methods: { bollito: 2.8 }, fridgeDays: 3 },
  { re: /quinoa/, label: "Quinoa", group: "cereali", methods: { bollito: 2.7 }, fridgeDays: 3 },
  { re: /cous ?cous|couscous/, label: "Cous cous", group: "cereali", methods: { bollito: 2.5 }, fridgeDays: 3 },
  { re: /bulgur/, label: "Bulgur", group: "cereali", methods: { bollito: 2.6 }, fridgeDays: 3 },
  { re: /grano saraceno/, label: "Grano saraceno", group: "cereali", methods: { bollito: 2.5 }, fridgeDays: 3 },
  { re: /miglio/, label: "Miglio", group: "cereali", methods: { bollito: 3.0 }, fridgeDays: 3 },
  { re: /polenta|farina mais/, label: "Polenta", group: "cereali", methods: { bollito: 4.0 }, fridgeDays: 3 },
  { re: /lenticch/, label: "Lenticchie secche", group: "legumi", methods: { bollito: 2.5 }, fridgeDays: 4, soak: false },
  { re: /ceci/, label: "Ceci secchi", group: "legumi", methods: { bollito: 2.4 }, fridgeDays: 4, soak: true },
  { re: /fagiol(?!ini)/, label: "Fagioli secchi", group: "legumi", methods: { bollito: 2.5 }, fridgeDays: 4, soak: true },
  { re: /piselli secchi|cicerchie|fave secche/, label: "Legumi secchi", group: "legumi", methods: { bollito: 2.4 }, fridgeDays: 4, soak: true },
  { re: /patat/, label: "Patate", group: "verdure", methods: { bollito: 1.0, forno: 0.75, padella: 0.8, vapore: 1.0 }, fridgeDays: 3 },
  { re: /pollo|tacchino/, label: "Petto di pollo o tacchino", group: "carne", methods: { piastra: 0.75, padella: 0.75, forno: 0.7, bollito: 0.8 }, fridgeDays: 3, thaw: true },
  { re: /macinat|hamburger|polpett/, label: "Macinato", group: "carne", methods: { padella: 0.7, forno: 0.7 }, fridgeDays: 2, thaw: true },
  { re: /manzo|vitello|bovino|bistecca|fesa|tagliata|filetto di manzo|scamone|girello/, label: "Manzo o vitello", group: "carne", methods: { piastra: 0.7, padella: 0.7, forno: 0.65 }, fridgeDays: 3, thaw: true },
  { re: /maiale|lonza|arista|coniglio|agnello/, label: "Maiale, coniglio, agnello", group: "carne", methods: { piastra: 0.7, padella: 0.7, forno: 0.65 }, fridgeDays: 3, thaw: true },
  { re: /salmone|sgombro|trota/, label: "Salmone, sgombro, trota", group: "pesce", methods: { forno: 0.85, padella: 0.85, vapore: 0.9 }, fridgeDays: 2, thaw: true },
  { re: /merluzz|nasello|platessa|sogliola|orata|branzino|spigola|cernia|pesce/, label: "Pesce bianco", group: "pesce", methods: { forno: 0.8, padella: 0.8, vapore: 0.85 }, fridgeDays: 2, thaw: true },
  { re: /gamber|mazzancoll|scamp/, label: "Gamberi", group: "pesce", methods: { padella: 0.75, bollito: 0.8 }, fridgeDays: 2, thaw: true },
  { re: /seppi|calamar|totan/, label: "Seppie e calamari", group: "pesce", methods: { padella: 0.6, piastra: 0.6 }, fridgeDays: 2, thaw: true },
  { re: /polpo/, label: "Polpo", group: "pesce", methods: { bollito: 0.5 }, fridgeDays: 2, thaw: true },
  { re: /spinac|bietol|biete|cime di rapa|friariell/, label: "Spinaci e bietole", group: "verdure", methods: { bollito: 0.85, padella: 0.6, vapore: 0.85 }, fridgeDays: 2 },
  { re: /zucchin/, label: "Zucchine", group: "verdure", methods: { padella: 0.75, piastra: 0.75, forno: 0.7, vapore: 0.9 }, fridgeDays: 3 },
  { re: /melanzan/, label: "Melanzane", group: "verdure", methods: { piastra: 0.7, forno: 0.65, padella: 0.7 }, fridgeDays: 3 },
  { re: /peperon/, label: "Peperoni", group: "verdure", methods: { forno: 0.6, padella: 0.7, piastra: 0.65 }, fridgeDays: 3 },
  { re: /funghi|champignon/, label: "Funghi", group: "verdure", methods: { padella: 0.6 }, fridgeDays: 2 },
  { re: /broccol|cavolfior|cavol|verza|romanesc|cavoletti/, label: "Broccoli e cavoli", group: "verdure", methods: { bollito: 0.95, vapore: 0.95, padella: 0.85 }, fridgeDays: 3 },
  { re: /carot|fagiolin|asparag|finocch|zucca|cipoll|porri/, label: "Ortaggi", group: "verdure", methods: { bollito: 0.95, vapore: 0.95, forno: 0.75, padella: 0.85 }, fridgeDays: 3 },
];

// Alimenti che si mangiano così come sono (o si comprano già pronti): niente resa.
const NO_COOK = /yogurt|pane|frutta|mela|banana|kiwi|arancia|olio|sale|miele|marmellata|bresaola|prosciutto|tonno al naturale|tonno in|ricotta|fiocchi di latte|formagg|parmigiano|grana|mozzarella|latte|cioccolat|noci|mandorle|nocciole|burro|gallette|fette biscottate|crackers|avena|cereali|whey|proteine in polvere|olive|insalata|lattuga|rucola|pomodor|cetriol|uova|albume|sgombro in|legumi in scatola|lessat|cott[oaie]\b|gia cott/;

export const yieldInfo = name => {
  const key = foodKey(name);
  if (!key || NO_COOK.test(key)) return null;
  return TABLE.find(r => r.re.test(key)) || null;
};

// Resa da usare: prima quella pesata dall'atleta (personal: righe di food_yields), poi quella standard.
// Ritorna { factor, method, source: "tua" | "standard", label, methods, fridgeDays } oppure null.
export function yieldFor(name, method = null, personal = []) {
  const info = yieldInfo(name);
  if (!info) return null;
  const methods = Object.keys(info.methods);
  const key = foodKey(name);
  const mine = personal.filter(p => p.food_key === key);
  const chosen = method && info.methods[method] ? method
    : (mine.sort((a, b) => (b.samples || 0) - (a.samples || 0))[0]?.method || methods[0]);
  const own = mine.find(p => p.method === chosen);
  return {
    factor: own ? Number(own.factor) : info.methods[chosen],
    method: chosen, methods, label: info.label, group: info.group, fridgeDays: info.fridgeDays,
    thaw: Boolean(info.thaw), soak: Boolean(info.soak), source: own ? "tua" : "standard", samples: own?.samples || 0,
  };
}

// Arrotonda come si pesa in cucina: al grammo sotto i 50 g, a 5 g sopra.
export const kitchenRound = g => (g < 50 ? Math.max(1, Math.round(g)) : Math.round(g / 5) * 5);

export const cookedFromRaw = (raw, factor) => kitchenRound(raw * factor);
export const rawFromCooked = (cooked, factor) => kitchenRound(cooked / factor);

// Nuova resa dopo una pesata: media pesata con le precedenti (le ultime contano di più, al massimo 5 pesate).
export function learnYield(prev, raw, cooked) {
  const sample = cooked / raw;
  if (!(raw > 0) || !(cooked > 0) || sample < 0.2 || sample > 5) return null;
  const n = Math.min(prev?.samples || 0, 4);
  const factor = prev ? (Number(prev.factor) * n + sample) / (n + 1) : sample;
  return { factor: Math.round(factor * 1000) / 1000, samples: (prev?.samples || 0) + 1, last_raw: raw, last_cooked: cooked };
}

// "×2,1" in italiano.
export const formatFactor = f => `×${Number(f).toLocaleString("it-IT", { maximumFractionDigits: 2 })}`;
