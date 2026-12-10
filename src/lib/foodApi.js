import { supabase } from "./supabase.js";
import { createCatalog, idbStore, memoryStore } from "./localCatalog.js";

const unwrap = ({ data, error }) => { if (error) throw error; return data; };

// Copia del catalogo sul telefono (Nave 10/12): si cerca lì, anche offline; il database resta la fonte.
export const catalog = createCatalog({
  store: typeof indexedDB === "undefined" ? memoryStore() : idbStore(),
  fetchPage: ({ since, after }) => supabase.rpc("catalog_changes", { since, after_id: after, max_rows: 1000 }).then(unwrap),
  online: () => typeof navigator === "undefined" || navigator.onLine !== false,
});

const remoteSearch = (q, maxRows) => supabase.rpc("search_foods", { q, max_rows: maxRows }).then(unwrap);

// Stessi risultati di search_foods: dal telefono quando la copia c'è, altrimenti dal database.
export const searchFoods = async (q, maxRows = 25) => {
  await catalog.load();
  if (catalog.ready()) return catalog.search(q, maxRows);
  return remoteSearch(q, maxRows);
};

// Una voce con i valori della versione corrente, come getFood ma dalla copia locale se c'è.
// Basta per nome, macro e categoria; per tutti i valori e la storia delle versioni serve getFood.
export const getFoodLite = async id => {
  await catalog.load();
  const f = catalog.get(id);
  if (f) return { ...f, current: { id: f.version_id, kcal: f.kcal, protein_g: f.protein_g, carbs_g: f.carbs_g, fat_g: f.fat_g } };
  return getFood(id);
};

export const addFood = async (food, vals) => {
  const id = await supabase.rpc("add_food", { food, vals }).then(unwrap);
  // Subito cercabile sul telefono, poi l'aggiornamento porta la riga vera.
  catalog.sync({ force: true });
  return id;
};

export const addFoodVersion = (fid, vals) => supabase.rpc("add_food_version", { fid, vals }).then(unwrap).then(r => { catalog.sync({ force: true }); return r; });

export const verifyFood = fid => supabase.rpc("verify_food", { fid }).then(unwrap);

export const mergeFood = (duplicate, target) => supabase.rpc("merge_food", { duplicate, target }).then(unwrap);

const FOOD_COLUMNS = "id, kind, name, brand, variant, category, state, basis, edible_part_pct, unit_weight_g, portion_g, " +
  "portion_label, drained_weight_g, barcode, source, source_ref, status, merged_into, created_at, aliases, " +
  "current:food_versions!foods_current_version(*), creator:profiles!foods_created_by_fkey(full_name)";

export const getFood = id =>
  supabase.from("foods").select(FOOD_COLUMNS).eq("id", id).single().then(unwrap);

export const foodVersions = id =>
  supabase.from("food_versions").select("*").eq("food_id", id).order("version", { ascending: false }).then(unwrap);

// Voci inserite da atleti e coach che il master deve controllare (le approvate da etichetta in coda).
export const foodsToReview = () =>
  supabase.from("foods").select(FOOD_COLUMNS).neq("status", "verified").is("merged_into", null)
    .order("status", { ascending: false }).order("created_at", { ascending: true }).then(unwrap);
