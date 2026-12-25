// Ricette inserite a mano (tabella recipes): coach e suoi atleti, con i badge di chi le ha caricate o suggerite.
import { supabase } from "../../lib/supabase.js";
import { ownsModule } from "../../lib/soloState.js";

const COLS = "id, professional_id, author_id, author_name, suggested_by, suggested_name, shared, title, cat, minutes, tool, ingredients, steps, tags, source_url, created_at, updated_at, meals, proposed, collection_id";
const check = ({ data, error }) => { if (error) throw error; return data; };

// Riga del database → stessa forma delle ricette del ricettario (recipes.js), più i dati per i badge.
export const fromRow = row => ({
  key: `db:${row.id}`,
  id: row.id,
  title: row.title,
  cat: row.cat,
  minutes: row.minutes || null,
  tool: row.tool || "",
  steps: row.steps || [],
  tags: row.tags || [],
  foods: row.ingredients || [],
  ing: (row.ingredients || []).map(f => [f.name, f.grams ?? undefined]),
  sourceUrl: row.source_url || "",
  meals: row.meals || [],
  collectionId: row.collection_id || null,
  row,
});

export const loadRecipes = async () =>
  (check(await supabase.from("recipes").select(COLS).order("created_at", { ascending: false })) || []).map(fromRow);

export async function saveRecipe(id, values) {
  if (id) return fromRow(check(await supabase.from("recipes").update(values).eq("id", id).select(COLS).single()));
  return fromRow(check(await supabase.from("recipes").insert(values).select(COLS).single()));
}

export const deleteRecipe = async id => check(await supabase.from("recipes").delete().eq("id", id));
// L'atleta propone la sua ricetta al coach per il ricettario dello studio (o ritira la proposta).
export const proposeRecipe = async (id, proposed) => fromRow(check(await supabase.from("recipes").update({ proposed }).eq("id", id).select(COLS).single()));

// Raccolte del coach (categorie che suggerisce lui: "Pre-gara", "Svuota frigo"...).
export const loadCollections = async () =>
  check(await supabase.from("recipe_collections").select("id, professional_id, name, position").order("position").order("name")) || [];
export const saveCollection = async (id, name) => (id
  ? check(await supabase.from("recipe_collections").update({ name: name.trim() }).eq("id", id).select("id, professional_id, name, position").single())
  : check(await supabase.from("recipe_collections").insert({ name: name.trim() }).select("id, professional_id, name, position").single()));
export const deleteCollection = async id => check(await supabase.from("recipe_collections").delete().eq("id", id));

export const shareRecipe = async (id, shared) => fromRow(check(await supabase.from("recipes").update({ shared }).eq("id", id).select(COLS).single()));

// Ricettario in cui scrive l'utente. Professionista: il suo, con i suoi atleti (per "suggerita da").
// Atleta: quello di chi lo segue per l'alimentazione (null se nessuno).
export async function recipeHome(actor) {
  if (actor.role === "professional") {
    const links = check(await supabase.from("care_links").select("athlete:profiles!care_links_athlete_id_fkey(id, full_name, nickname)")
      .eq("professional_id", actor.id).eq("status", "active")) || [];
    const athletes = links.map(l => l.athlete).filter(Boolean)
      .map(a => ({ id: a.id, name: a.nickname || a.full_name || "Atleta" })).sort((a, b) => a.name.localeCompare(b.name, "it"));
    return { professionalId: actor.id, professionalName: "", isCoach: true, athletes };
  }
  const links = check(await supabase.from("care_links").select("modules, professional:profiles!care_links_professional_id_fkey(id, full_name, nickname)")
    .eq("athlete_id", actor.id).eq("status", "active")) || [];
  const link = links.find(l => (l.modules || []).includes("nutrition") && l.professional);
  // Chi gestisce da sé la dieta ha un ricettario suo.
  if (!link) return ownsModule("nutrition") ? { professionalId: actor.id, professionalName: "", isCoach: false, athletes: [] } : null;
  return { professionalId: link.professional.id, professionalName: link.professional.nickname || link.professional.full_name || "il coach", isCoach: false, athletes: [] };
}
