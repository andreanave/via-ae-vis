// Rilettura di un piano Fiber per scriverlo come lo si usa nell'app (Nave 24/12: «la dieta è scritta male»).
// Gli alimenti, i grammi e i limiti restano quelli del PDF. Cambia come sono scritti:
// - "Pranzo / Cena" e "Cena / Pranzo" diventano Pranzo e Cena, che si possono scambiare;
// - "Alternative olio aggiuntivo (equivalenza per 5g): 20g avocado, ..." diventa una scelta accanto all'olio;
// - le note generali spezzate a ogni riga del PDF tornano paragrafi.
// Si applica anche alla lettura dei piani già salvati (nutritionApi): è idempotente.

const slug = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const cap = s => (s ? s[0].toUpperCase() + s.slice(1) : s);
const BULLET = "• ";

// Le note del PDF arrivano una riga alla volta: si riuniscono in paragrafi, e gli elenchi dopo i due punti in punti.
export const joinNotes = (lines = []) => {
  const out = [];
  let list = false; // dentro un elenco aperto da "...consiglio di:"
  for (const raw of lines) {
    const line = String(raw || "").trim();
    if (!line) continue;
    const prev = out[out.length - 1];
    if (prev && !line.startsWith(BULLET)) {
      const openParen = prev.lastIndexOf("(") > prev.lastIndexOf(")");
      const lower = /^[a-zà-ù]/.test(line);
      const newItem = list && lower && !openParen && /[:;]$/.test(prev);
      const goesOn = openParen || /[,;]$/.test(prev) || (!/[.!?:)\]]$/.test(prev) && /^[a-zà-ù(\d]/.test(line));
      if (!newItem && goesOn) {
        const glue = /[a-zà-ù]-$/.test(prev) && lower ? "" : " ";
        out[out.length - 1] = `${prev}${glue}${line}`.replace(/\s+([),;])/g, "$1");
        list = /:$/.test(line) || (list && !/\.$/.test(line));
        continue;
      }
      if (newItem) {
        out.push(BULLET + line);
        if (/\.$/.test(line)) list = false;
        continue;
      }
    }
    out.push(line);
    list = line.startsWith(BULLET) ? /;$/.test(line) : /:$/.test(line);
  }
  return out;
};

// "Idratazione. Cerca di..." → { title: "Idratazione", text: "Cerca di..." }: il titolo si legge in evidenza.
export const splitNote = note => {
  const m = String(note || "").match(/^(\p{Lu}[^.:;,\d]{2,28})\.\s+(\S.*)$/su);
  return m ? { title: m[1], text: m[2] } : { title: "", text: String(note || "") };
};

// Nome lungo con un elenco fra parentesi: "Pesce bianco magro (cernia, merluzzo, ...)" → nome e dettaglio.
export const shortFood = name => {
  const m = String(name || "").match(/^(.+?)\s*\(([^()]*,[^()]*)\)$/);
  return m ? { name: m[1], detail: cap(m[2]) } : { name: String(name || ""), detail: "" };
};

// "Alternative olio aggiuntivo fonte proteica (equivalenza per 5g): 20g avocado, 20g olive nere, 40g olive verdi."
const OIL_NOTE = /^alternativ[ae]\s+(?:al)?l?['’]?\s*olio\b.*?\(\s*equivalenza\s+per\s+(\d+(?:[.,]\d+)?)\s*g\s*\)\s*:\s*(.+)$/i;
const num = s => Number(String(s).replace(",", "."));
export const oilEquivalents = note => {
  const m = String(note || "").trim().match(OIL_NOTE);
  if (!m) return null;
  const items = m[2].replace(/\.$/, "").split(/,\s+/).map(p => p.trim().match(/^(\d+(?:[.,]\d+)?)\s*g\s+(?:di\s+)?(.+)$/i));
  if (!items.length || items.some(i => !i)) return null; // letta solo in parte: la nota resta com'è
  return { per: num(m[1]), items: items.map(i => ({ name: cap(i[2].trim()), qty: num(i[1]) })) };
};

const isOil = c => /^olio\b/i.test(c?.name || "") && c.unit === "g" && Number(c.qty) > 0;

// Un'opzione con l'olio aggiunto alla fonte proteica ("Tonno rosso 100g + Olio 5g") ha una gemella per ogni equivalente
// (avocado, olive...), con i grammi in proporzione. variantOf: nelle liste si vede solo l'originale.
const withOilVariants = (group, eq) => {
  if ((group.options || []).some(o => o.variantOf)) return group;
  const options = group.options.flatMap(o => {
    const at = o.components.findIndex(isOil);
    if (o.components.length < 2 || at < 0) return [o];
    return [o, ...eq.items.map(item => {
      const qty = Math.round((item.qty * o.components[at].qty) / eq.per);
      return { ...o, key: `${o.key}~${slug(item.name)}`, isDefault: false, variantOf: o.key, variantPart: at,
        components: o.components.map((c, i) => (i === at ? { name: item.name, qty, unit: "g", raw: `${item.name} ${qty}g` } : c)) };
    })];
  });
  return options.length === group.options.length ? group : { ...group, options };
};
export const mainOptions = group => (group?.options || []).filter(o => !o.variantOf);
// Gli alimenti propri di un'opzione: per una gemella solo l'equivalente, il resto è già nell'originale.
export const ownComponents = o => (o?.variantOf ? [o.components[o.variantPart]].filter(Boolean) : o?.components || []);
// Le scelte per l'olio di un'opzione: l'opzione con l'olio e le sue gemelle. Vuoto se non ce ne sono.
export const variantsOfOption = (group, option) => {
  const base = option?.variantOf || option?.key;
  const list = (group?.options || []).filter(o => o.key === base || o.variantOf === base);
  return list.length > 1 ? list : [];
};

const SWAP_NAME = /^(pranzo|cena)\s*\/\s*(pranzo|cena)$/i;
const FLEX_SNACK = /^spuntino\s+mattutino\s+o\s+pomeridiano$/i;

const tidyOption = o => {
  const notes = (o.notes || []).map(n => n.replace(/^frequenza\s+consumo\s+settimanale\s*:\s*<\s*1\s+volta\s*\/\s*/i, "Meno di 1 volta a settimana, ")
    .replace(/quest'ulitmo/g, "quest'ultimo"));
  return notes.some((n, i) => n !== o.notes[i]) ? { ...o, notes } : o;
};

const tidyMeal = (meal, day) => {
  let out = { ...meal, groups: (meal.groups || []).map(g => ({ ...g, options: (g.options || []).map(tidyOption) })) };
  const swap = meal.name.match(SWAP_NAME);
  const twin = swap && meal.swapWith && day.meals.find(m => m.key === meal.swapWith);
  if (twin && swap[1].toLowerCase() !== swap[2].toLowerCase()) out.name = cap(swap[1].toLowerCase());
  if (FLEX_SNACK.test(meal.name) && !day.meals.some(m => /^spuntino$/i.test(m.name))) {
    out.name = "Spuntino";
    out.notes = ["A metà mattina o nel pomeriggio, come preferisci.", ...(meal.notes || [])];
  }
  const found = (out.notes || []).map(oilEquivalents);
  const eq = found.find(Boolean);
  if (eq) {
    const groups = out.groups.map(g => withOilVariants(g, eq));
    // Se nessuna opzione ha l'olio aggiunto la nota resta: non c'è dove metterla.
    if (groups.some((g, i) => g !== out.groups[i])) out = { ...out, groups, notes: out.notes.filter((_, i) => !found[i]) };
  }
  return out;
};

export const tidyPlan = content => {
  if (!content?.dayTypes) return content;
  return {
    ...content,
    dayTypes: content.dayTypes.map(day => ({ ...day, meals: (day.meals || []).map(m => tidyMeal(m, day)) })),
    ...(content.notes ? { notes: joinNotes(content.notes) } : {}),
  };
};

// Pranzo e cena che si scambiano: se l'atleta li fa al contrario anche il nome segue l'orario, così quello delle 13
// si legge sempre Pranzo. timeName resta il nome del piano, che è anche la chiave dell'orario salvato.
export const mealsNamedByTime = (meals = [], minutesOf) => meals.map(m => {
  const twin = m.swapWith && meals.find(x => x.key === m.swapWith);
  if (!twin || !/^(pranzo|cena)$/i.test(m.timeName || m.name)) return m;
  const own = m.timeName || m.name;
  const other = twin.timeName || twin.name;
  const lunch = /^pranzo$/i.test(own);
  const reversed = lunch ? minutesOf(m) > minutesOf(twin) : minutesOf(m) < minutesOf(twin);
  return { ...m, timeName: own, name: reversed ? other : own };
});
