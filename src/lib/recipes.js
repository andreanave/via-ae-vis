// Idee di ricetta per un pasto del piano: partono dagli alimenti scelti (con le loro grammature)
// e propongono cotture adatte. Niente ingredienti nuovi che cambiano i macro: solo spezie, erbe, aceto, limone.
// Le porzioni moltiplicano grammi e valori, per cucinare più pasti in una volta.

const ROLES = [
  ["oats", /avena|porridge|corn ?flakes|muesli|cereali/i],
  ["pasta", /pasta|spaghetti|penne|fusilli|gnocchi|cous ?cous|orzo|farro/i],
  ["rice", /riso|quinoa|grano saraceno|miglio|bulgur/i],
  ["potato", /patat/i],
  ["bread", /pane|piadin|gallett|fett[ae] biscottat|tortill|crackers?/i],
  ["egg", /uov|albume/i],
  ["fish", /merluzzo|salmone|tonno|sgombro|pesce|orata|branzino|gamber|platessa|nasello|spada/i],
  ["meat", /pollo|tacchino|manzo|vitello|maiale|lonza|bresaola|prosciutto|macinat|hamburger|carne/i],
  ["dairy", /yogurt|skyr|ricotta|fiocchi di latte|kefir|latte|mozzarella|parmigiano|grana|formaggio/i],
  ["legume", /ceci|lenticchie|fagioli|piselli|edamame|tofu|tempeh|legum/i],
  ["veg", /verdur|zucchin|insalat|broccol|spinac|melanzan|peperon|pomodor|carot|cavol|asparag|funghi|fagiolini|finocchi|lattuga|rucola/i],
  ["fruit", /frutta(?! secca| a guscio)|banana|mela|pera|frutti di bosco|mirtill|fragol|kiwi|arancia|ananas/i],
  ["sweet", /miele|marmellata|cioccolat|zucchero|sciroppo|cacao/i],
  ["fat", /olio|frutta (secca|a guscio)|burro|avocado|noci|mandorl|nocciol|arachid|semi|olive/i],
];

export const foodRole = name => ROLES.find(([, re]) => re.test(name || ""))?.[0] || "other";

// Ricette: "needs" = ruoli che devono esserci tutti (una lista = almeno uno di quelli).
const RECIPES = [
  { key: "porridge", title: "Porridge cremoso", method: "Pentolino", minutes: 8, needs: [["oats"]],
    steps: ["Scalda l'avena con acqua (o il latte del piano) a fuoco basso, mescolando, per 4-5 minuti.", "Togli dal fuoco e unisci yogurt o ricotta per renderlo cremoso.", "Completa con frutta, miele o cacao se sono nel pasto. Cannella a piacere."] },
  { key: "overnight", title: "Overnight oats", method: "Frigo, senza cottura", minutes: 5, needs: [["oats"], ["dairy"]],
    steps: ["La sera mescola in un barattolo avena e yogurt (aggiungi un po' d'acqua se serve).", "Chiudi e lascia in frigo tutta la notte.", "Al mattino aggiungi il resto degli ingredienti del pasto."] },
  { key: "pancake", title: "Pancake proteici", method: "Padella antiaderente", minutes: 12, needs: [["oats"], ["egg", "dairy"]],
    steps: ["Frulla avena, uova o albume (o yogurt) fino a una pastella liscia. Un pizzico di lievito se vuoi.", "Cuoci a cucchiaiate in padella antiaderente calda, 1-2 minuti per lato.", "Servi con il resto del pasto sopra."] },
  { key: "bowl", title: "Bowl saltata in padella", method: "Padella / wok", minutes: 15, needs: [["rice", "pasta"], ["meat", "fish", "egg", "legume"]],
    steps: ["Cuoci il cereale e scolalo al dente.", "Taglia la proteina a straccetti e rosolala in padella con l'olio del pasto, spezie e un goccio di salsa di soia.", "Aggiungi le verdure, salta 3-4 minuti, poi unisci il cereale e mescola a fuoco vivo."] },
  { key: "poke", title: "Poke fredda", method: "Senza cottura della proteina", minutes: 15, needs: [["rice"], ["fish", "legume"]],
    steps: ["Cuoci il riso, lascialo raffreddare e condiscilo con aceto di riso.", "Disponi in una ciotola la proteina a cubetti e le verdure crude.", "Condisci con l'olio del pasto, limone e semi di sesamo se previsti."] },
  { key: "pasta-fredda", title: "Pasta fredda da portare via", method: "Lunch box", minutes: 15, needs: [["pasta"], ["meat", "fish", "legume", "dairy"]],
    steps: ["Cuoci la pasta, scolala e raffreddala sotto l'acqua.", "Unisci la proteina, le verdure a pezzi, basilico e pepe.", "Condisci con l'olio del pasto solo al momento di mangiare."] },
  { key: "cartoccio", title: "Al cartoccio con contorno", method: "Forno 180°", minutes: 25, needs: [["fish", "meat"]],
    steps: ["Metti la proteina su carta forno con limone, erbe, aglio e pepe.", "Chiudi a pacchetto e cuoci a 180° per 15-20 minuti.", "Intanto prepara il contorno del pasto; l'olio a crudo alla fine."] },
  { key: "airfryer", title: "Croccante in friggitrice ad aria", method: "Friggitrice ad aria 190°", minutes: 20, needs: [["meat", "fish", "potato"]],
    steps: ["Taglia a pezzi e insaporisci con paprika, rosmarino, sale e metà dell'olio del pasto.", "Cuoci a 190° per 12-18 minuti, scuotendo a metà.", "Il resto dell'olio va a crudo sul piatto."] },
  { key: "frittata", title: "Frittata al forno", method: "Forno 180°", minutes: 20, needs: [["egg"]],
    steps: ["Sbatti le uova con sale, pepe ed erbe.", "Unisci le verdure tagliate sottili (e il formaggio se è nel pasto).", "Versa in una teglia piccola con carta forno e cuoci a 180° per 15 minuti."] },
  { key: "polpette", title: "Polpette al forno", method: "Forno 200°", minutes: 30, needs: [["meat", "fish", "legume"], ["potato", "bread", "oats"]],
    steps: ["Trita la proteina e uniscila al carboidrato (patate schiacciate, pane o avena) con spezie.", "Forma le polpette e mettile su carta forno.", "Cuoci a 200° per 18-20 minuti, girandole a metà."] },
  { key: "patate-forno", title: "Teglia unica patate e proteina", method: "Forno 200°", minutes: 40, needs: [["potato"], ["meat", "fish", "egg"]],
    steps: ["Taglia le patate a spicchi e cuocile 20 minuti a 200° con rosmarino e metà olio.", "Aggiungi la proteina nella stessa teglia e prosegui 15-20 minuti.", "Completa con il resto dell'olio a crudo."] },
  { key: "toast", title: "Toast o tartina", method: "Tostiera / padella", minutes: 6, needs: [["bread"]],
    steps: ["Tosta il pane.", "Spalma o farcisci con gli altri ingredienti del pasto.", "Pepe, origano o cannella a seconda del gusto."] },
  { key: "vapore", title: "Tutto al vapore", method: "Vapore", minutes: 20, needs: [["fish", "meat", "veg"]],
    steps: ["Cuoci al vapore proteina e verdure (12-15 minuti, il pesce meno).", "Prepara a parte il carboidrato.", "Condisci tutto con l'olio a crudo, limone ed erbe aromatiche."] },
  { key: "yogurt-bowl", title: "Bowl di yogurt", method: "Senza cottura", minutes: 3, needs: [["dairy"], ["fruit", "oats", "sweet"]],
    steps: ["Metti lo yogurt (o la ricotta) in una ciotola.", "Aggiungi frutta, cereali o miele del pasto.", "Cannella o scorza di limone per profumare."] },
];

// Ingredienti del pasto con le grammature: [{ name, qty, unit, role }].
export const mealIngredients = components => components.map(c => ({ ...c, role: foodRole(c.name) }));

// Ricette possibili per questi ingredienti, dalla più completa (usa più ingredienti del pasto).
export function recipeIdeas(components, limit = 4) {
  const ingredients = mealIngredients(components);
  const roles = new Set(ingredients.map(i => i.role));
  return RECIPES
    .filter(r => r.needs.every(alts => alts.some(a => roles.has(a))))
    .map(r => ({ ...r, uses: ingredients.filter(i => r.needs.flat().includes(i.role)).length }))
    .sort((a, b) => b.uses - a.uses || a.minutes - b.minutes)
    .slice(0, limit)
    .map(({ needs, uses, ...r }) => ({ ...r, ingredients }));
}

// Grammi e valori per N porzioni.
export const scaleQty = (qty, portions) => (typeof qty === "number" ? Math.round(qty * portions * 10) / 10 : qty);
export function scaleMacros(macros, portions) {
  if (!macros) return null;
  const out = {};
  for (const k of ["kcal", "carbs", "protein", "fat"]) out[k] = macros[k] === undefined || macros[k] === null ? null : Math.round(macros[k] * portions);
  return out;
}
