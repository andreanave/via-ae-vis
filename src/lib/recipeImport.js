// Ricetta da link o testo (Nave 10/12), senza IA: la bozza la fanno regole fisse (supabase/functions/_shared/recipeText.js),
// gli ingredienti si abbinano al catalogo come nel piano Fiber (foodMatch). Chi carica controlla tutto prima di salvare.
import { supabase } from "./supabase.js";
import { searchFoods } from "./foodApi.js";
import { matchFood } from "./foodMatch.js";
import { parseRecipeText } from "../../supabase/functions/_shared/recipeText.js";

export { parseRecipeText };

const URL_RE = /https:\/\/[^\s<>"']+/i;

/** Testo incollato → { url, text }: il primo link https e il resto (la didascalia, se c'è). */
export function splitInput(input) {
  const raw = String(input ?? "").trim();
  const url = raw.match(URL_RE)?.[0]?.replace(/[).,;!?]+$/, "") || "";
  const text = url ? raw.replace(url, " ").trim() : raw;
  return { url, text };
}

export const SOURCE_LABELS = { blog: "Sito di ricette", youtube: "YouTube", tiktok: "TikTok", instagram: "Instagram", facebook: "Facebook", pagina: "Pagina web" };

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
