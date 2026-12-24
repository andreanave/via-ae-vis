// Prodotti confezionati più letti in Italia (Nave 23/12): file public/prodotti-it.json, ricavato da Open Food Facts
// (ODbL) con scripts/prodotti_it.py. Il telefono lo scarica una volta e lo tiene (vedi workbox in vite.config.js):
// così nomi di marca e codici a barre comuni si trovano subito, anche senza rete.
// Non è il nostro catalogo: un prodotto scelto da qui passa sempre dalla conferma con l'etichetta in mano.
import { foodNorm, searchSmart } from "./catalogSearch.js";
import { sameCode } from "./barcodeScan.js";
import { OFF_ATTRIBUTION } from "./openFoodFacts.js";

const URL_ = `${import.meta.env?.BASE_URL || "./"}prodotti-it.json`;
let rows = null; // voci cercabili, nell'ordine del file (dal più letto)
let loading = null;

export const toRows = data => (data?.prodotti || []).map(([code, name, brand, quantity, kcal, protein_g, carbs_g, fat_g, ml], i) => ({
  id: `off:${code}`, code, barcode: code, name, brand, quantity, basis: ml ? "ml" : "g", source: "off", status: "verified",
  kcal, protein_g, carbs_g, fat_g, search_text: foodNorm(`${name} ${brand} ${quantity}`), rank: i,
}));
export const setItProducts = data => { rows = toRows(data); return rows; };

export function loadItProducts(fetchFn = globalThis.fetch) {
  if (rows) return Promise.resolve(rows);
  loading ||= fetchFn(URL_).then(r => { if (!r.ok) throw new Error(`prodotti_${r.status}`); return r.json(); })
    .then(setItProducts).catch(() => { loading = null; return []; });
  return loading;
}
export const itProducts = () => rows || [];

// Stessa forma dei risultati di Open Food Facts (vedi offToFood), con i soli valori principali.
export const toHit = p => ({
  code: p.code, name: p.name, brand: p.brand, quantity: p.quantity, listed: true,
  prefill: {
    food: { name: p.name, brand: p.brand, variant: "", basis: p.basis, portion_g: null, portion_label: null, barcode: p.code },
    values: { kcal: p.kcal, kj: null, protein_g: p.protein_g, carbs_g: p.carbs_g, sugars_g: null, fat_g: p.fat_g, sat_fat_g: null, fiber_g: null, polyols_g: null, salt_g: null },
    ingredients: null, allergens: [], note: `Valori da ${OFF_ATTRIBUTION}, codice ${p.code}`, missing: [], imageUrl: null,
  },
});
export function searchItProducts(q, max = 8) {
  if (!rows) return [];
  // A parità di parole prima i più letti: fino a 15 punti in più in cima all'elenco.
  return searchSmart(rows, q, { maxRows: max, bonus: p => 15 * (1 - p.rank / rows.length) }).map(toHit);
}
export const itProductByCode = code => { const p = rows?.find(x => sameCode(x.code, code)); return p ? toHit(p) : null; };

// Una lista sola: prima quelli dell'elenco, poi quelli trovati in rete che non ci sono già.
export const mergeHits = (...lists) => {
  const out = [];
  for (const h of lists.flat()) if (!out.some(x => sameCode(x.code, h.code))) out.push(h);
  return out;
};
