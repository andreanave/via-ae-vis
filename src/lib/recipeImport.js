// Ricetta da link o testo (Nave 10/12), senza IA: la bozza la fanno regole fisse (supabase/functions/_shared/recipeText.js),
// gli ingredienti si abbinano al catalogo come nel piano Fiber (foodMatch). Chi carica controlla tutto prima di salvare.
import { supabase } from "./supabase.js";
import { searchFoods } from "./foodApi.js";
import { matchFood } from "./foodMatch.js";
import { extractPdfPages } from "./fiber/pdfLines.js";
import { parseRecipeText, splitRecipes } from "../../supabase/functions/_shared/recipeText.js";

export { parseRecipeText };

/**
 * Ricettario in PDF (testo selezionabile, niente OCR) → [{ title, page, draft }], una voce per ricetta trovata.
 * Se non trova le intestazioni "Ingredienti", prova a leggere tutto il PDF come una sola ricetta.
 */
export async function recipesFromPdf(file) {
  const { pages, totalPages } = await extractPdfPages(file, { maxPages: 200, notPdf: "Scegli un file PDF." });
  const words = pages.reduce((n, p) => n + p.lines.join(" ").length, 0);
  if (words < 40) throw new Error("Questo PDF non ha testo selezionabile (è una scansione o sono foto): per ora si leggono solo PDF con il testo.");
  const found = splitRecipes(pages)
    .map(r => ({ title: r.title, page: r.page, draft: parseRecipeText(r.text, { title: r.title }) }))
    .filter(r => r.draft.ingredients.length);
  if (found.length) return { recipes: found, totalPages };
  const whole = parseRecipeText(pages.flatMap(p => p.lines).join("\n"));
  return { recipes: whole.ingredients.length ? [{ title: whole.title, page: 1, draft: whole }] : [], totalPages };
}

const URL_RE = /https:\/\/[^\s<>"']+/i;

/** Testo incollato → { url, text }: il primo link https e il resto (la didascalia, se c'è). */
export function splitInput(input) {
  const raw = String(input ?? "").trim();
  const url = raw.match(URL_RE)?.[0]?.replace(/[).,;!?]+$/, "") || "";
  const text = url ? raw.replace(url, " ").trim() : raw;
  return { url, text };
}

export const SOURCE_LABELS = { blog: "Sito di ricette", youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", pagina: "Pagina web", pdf: "PDF", screenshot: "screenshot con l'IA", video: "video con l'IA", ia: "testo con l'IA" };

/** Legge un link con la edge function ricetta-link. */
export async function readLink(url) {
  const { data, error } = await supabase.functions.invoke("ricetta-link", { body: { url } });
  if (error) {
    let msg = "";
    try { msg = (await error.context?.json())?.error || ""; } catch { /* */ }
    throw new Error(msg || "Non riesco a leggere il link. Copia il testo della ricetta e incollalo qui.");
  }
  return data;
}

/**
 * Ingredienti della bozza → abbinati al catalogo.
 * { name, grams, food, candidates }: food c'è solo se l'abbinamento è sicuro; gli altri li sceglie chi carica.
 */
export async function matchIngredients(ingredients, search = q => searchFoods(q, 10)) {
  const out = [];
  for (const ing of ingredients) {
    let match = null;
    try { [match] = await matchFood(ing.name, search); } catch { match = null; }
    const candidates = (match?.candidates || []).filter(c => c.score >= 0.35 && c.food.kcal !== null).slice(0, 3).map(c => c.food);
    out.push({ name: ing.name, grams: ing.grams, food: match?.confident && match.best?.kcal !== null ? match.best : null, candidates });
  }
  return out;
}

/** Condivisione da Android (share_target del manifest): ?ricetta_testo=…&ricetta_link=… → pagina Ricette con la bozza. */
export function sharedImport(search) {
  const p = new URLSearchParams(search);
  if (!p.has("ricetta_testo") && !p.has("ricetta_link") && !p.has("ricetta_titolo")) return null;
  const text = [p.get("ricetta_titolo"), p.get("ricetta_testo"), p.get("ricetta_link")].filter(Boolean).join("\n").trim();
  return text || null;
}
