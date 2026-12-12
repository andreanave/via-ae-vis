// Filtri delle ricette (Nave 12/12): pasto (una ricetta può andare bene per più pasti), tipo di piatto,
// da chi viene (ricettario fit, coach, io, ciascun atleta che ne ha scritte), raccolta del coach, da approvare.
import { recipeMeals } from "./fit.js";

// Da dove viene una ricetta, per chi la guarda.
export function sourceOf(recipe, viewerId) {
  const row = recipe.row;
  if (!row) return "fit";
  if (row.author_id === viewerId) return "mie";
  if (row.author_id === row.professional_id) return "coach";
  return `atleta:${row.author_id}`;
}

// Voci del menu "Da chi": solo quelle che hanno ricette; un atleta compare solo se ne ha scritte.
export function sourceOptions(list, viewerId, isCoach) {
  const count = key => list.filter(r => sourceOf(r, viewerId) === key).length;
  const athletes = new Map();
  for (const r of list) {
    const s = sourceOf(r, viewerId);
    if (s.startsWith("atleta:")) athletes.set(s, { value: s, label: r.row.author_name || "Atleta", count: (athletes.get(s)?.count || 0) + 1 });
  }
  const out = [{ value: "fit", label: "Ricettario Vis Æ Vis", count: count("fit") }];
  if (count("mie")) out.push({ value: "mie", label: isCoach ? "Scritte da me" : "Scritte da me", count: count("mie") });
  if (!isCoach && count("coach")) out.push({ value: "coach", label: "Del coach", count: count("coach") });
  const people = [...athletes.values()].sort((a, b) => a.label.localeCompare(b.label, "it"));
  if (people.length) out.push("-", { label: isCoach ? "Dei tuoi atleti" : "Degli altri atleti", children: people });
  return out;
}

export const toApprove = list => list.filter(r => r.row?.proposed && !r.row.shared);

/**
 * filters: { meal: "colazione"|..., cat, source, collection, approve }. Valori vuoti = tutti.
 */
export function filterRecipes(list, { meal = "", cat = "", source = "", collection = "", approve = false } = {}, viewerId = null) {
  return list.filter(r => (!meal || recipeMeals(r).includes(meal))
    && (!cat || r.cat === cat)
    && (!source || sourceOf(r, viewerId) === source)
    && (!collection || r.collectionId === collection)
    && (!approve || (r.row?.proposed && !r.row.shared)));
}
