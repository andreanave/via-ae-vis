// Open Food Facts: database aperto di prodotti confezionati (licenza ODbL, citare la fonte).
// Si interroga dal browser solo quando l'utente cerca: i valori scelti entrano nel nostro catalogo
// come prodotto da verificare, con la provenienza scritta nella nota della versione.

const SEARCH = "https://search.openfoodfacts.org/search";
const PRODUCT = "https://world.openfoodfacts.org/api/v2/product";
const FIELDS = "code,product_name,product_name_it,brands,quantity,serving_size,serving_quantity,nutriments," +
  "ingredients_text_it,ingredients_text,allergens_tags,nutrition_data_per,image_nutrition_url,no_nutrition_data";

export const OFF_ATTRIBUTION = "Open Food Facts, licenza ODbL";

export const isBarcode = text => /^\d{8,14}$/.test(String(text ?? "").trim());
// Codice farmaceutico (integratori, «A» + 9 cifre): è un codice prodotto, ma Open Food Facts non lo conosce.
export const isPharmaCode = text => /^A\d{9}$/i.test(String(text ?? "").trim());
export const isProductCode = text => isBarcode(text) || isPharmaCode(text);

const ALLERGENS = {
  gluten: "glutine", milk: "latte", eggs: "uova", nuts: "frutta a guscio", peanuts: "arachidi", soybeans: "soia",
  fish: "pesce", crustaceans: "crostacei", molluscs: "molluschi", celery: "sedano", mustard: "senape",
  "sesame-seeds": "sesamo", "sulphur-dioxide-and-sulphites": "solfiti", lupin: "lupini",
};

const decode = s => String(s ?? "").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
  .replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();
const firstBrand = b => decode(Array.isArray(b) ? b[0] : String(b ?? "").split(",")[0]).replace(/^xx:/, "");
const n = v => (v === undefined || v === null || v === "" || Number.isNaN(Number(v)) ? null : Number(v));

// Ricerca per nome. Il servizio di ricerca dà già i valori: una richiesta basta (prima se ne facevano altre sei).
// Prima i prodotti venduti in Italia; se una parola è una marca («skyr milbona») il servizio non la cerca nel nome,
// quindi si riprova dicendogli che è la marca.
const SEARCH_FIELDS = "code,product_name,product_name_it,brands,quantity,serving_size,serving_quantity,nutriments,nutrition_data_per,image_nutrition_url,no_nutrition_data,unique_scans_n";
const ITALY = 'countries:"en:italy"';
const safe = w => w.replace(/["\\():]/g, "");
const cap = w => w[0].toUpperCase() + w.slice(1);

export async function searchOff(q, pageSize = 20, fetchFn = fetch) {
  const res = await fetchFn(`${SEARCH}?q=${encodeURIComponent(q)}&langs=it&page_size=${pageSize}&fields=${SEARCH_FIELDS}`);
  if (!res.ok) throw new Error(`off_search_${res.status}`);
  const data = await res.json();
  return (data.hits || []).filter(h => h.code && (h.product_name_it || h.product_name));
}
// Le ricerche da provare in ordine, finché non ci sono abbastanza prodotti.
export function offQueries(q) {
  const words = safe(q).trim().split(/\s+/).filter(Boolean);
  const text = words.join(" ");
  if (!text) return [];
  const list = [`${text} ${ITALY}`];
  if (words.length > 1) {
    // La marca di solito è in fondo o in testa. I nomi delle marche nel servizio sono scritti com'erano: provo anche con la maiuscola.
    for (const i of [words.length - 1, 0]) {
      const w = words[i].toLowerCase();
      list.push(`${words.filter((_, k) => k !== i).join(" ")} (brands:"xx:${w}" OR brands:"xx:${cap(w)}")`);
    }
  }
  return list;
}

export async function getOffProduct(code, fetchFn = fetch) {
  const res = await fetchFn(`${PRODUCT}/${encodeURIComponent(code)}?fields=${FIELDS}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`off_product_${res.status}`);
  const data = await res.json();
  return data.status === 1 || data.product ? data.product : null;
}

// Ricerca per nome tenendo solo i prodotti con energia, proteine, carboidrati e grassi dichiarati per 100 g/ml.
// withoutValues = prodotti trovati ma senza tabella nutrizionale. Al massimo tre richieste, e di solito una.
export async function searchOffWithValues(q, { enough = 3, max = 12, fetchFn = fetch } = {}) {
  const items = new Map(), empty = new Set();
  for (const query of offQueries(q)) {
    let hits;
    try { hits = await searchOff(query, 20, fetchFn); } catch (e) { if (items.size) break; throw e; }
    for (const h of hits) {
      if (items.has(h.code)) continue;
      const prefill = offToFood(h);
      if (prefill.missing.length) { empty.add(h.code); continue; }
      items.set(h.code, { code: h.code, name: prefill.food.name, brand: prefill.food.brand, quantity: h.quantity || "", scans: Number(h.unique_scans_n) || 0, prefill });
    }
    if (items.size >= enough) break;
  }
  // L'ordine del servizio conta, ma un prodotto letto da tante persone sale: ha dati più affidabili.
  const ranked = [...items.values()].map((h, i) => ({ h, s: i - 3 * Math.log2(1 + h.scans) })).sort((a, b) => a.s - b.s).map(x => x.h);
  return { items: ranked.slice(0, max), withoutValues: empty.size };
}

// Converte un prodotto Open Food Facts nei campi di add_food. Solo valori dichiarati per 100 g/ml:
// le stime di OFF (nutriments_estimated) non si usano. missing = macro assenti da completare a mano.
export function offToFood(p) {
  const nu = p.no_nutrition_data === "on" ? {} : p.nutriments || {};
  const basis = /ml/i.test(p.nutrition_data_per || "") || /\d\s*(ml|cl|l)\b/i.test(p.quantity || "") ? "ml" : "g";
  const kcal = n(nu["energy-kcal_100g"]) ?? (n(nu["energy-kj_100g"]) !== null ? Math.round(n(nu["energy-kj_100g"]) / 4.184) : null);
  const values = {
    kcal, kj: n(nu["energy-kj_100g"]), protein_g: n(nu.proteins_100g), carbs_g: n(nu.carbohydrates_100g),
    sugars_g: n(nu.sugars_100g), fat_g: n(nu.fat_100g), sat_fat_g: n(nu["saturated-fat_100g"]),
    fiber_g: n(nu.fiber_100g), polyols_g: n(nu.polyols_100g), salt_g: n(nu.salt_100g),
  };
  const allergens = (p.allergens_tags || []).map(t => t.replace(/^\w+:/, "")).map(t => ALLERGENS[t] || t);
  const servingG = n(p.serving_quantity);
  return {
    food: {
      name: decode(p.product_name_it || p.product_name), brand: firstBrand(p.brands), variant: "", basis,
      portion_g: servingG, portion_label: decode(p.serving_size) || null, barcode: p.code,
    },
    values,
    ingredients: decode(p.ingredients_text_it || p.ingredients_text) || null,
    allergens,
    note: `Valori da ${OFF_ATTRIBUTION}, codice ${p.code}`,
    missing: ["kcal", "protein_g", "carbs_g", "fat_g"].filter(k => values[k] === null),
    imageUrl: p.image_nutrition_url || null,
  };
}
