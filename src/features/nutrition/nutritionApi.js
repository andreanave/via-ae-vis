import { saveRow } from "../../lib/saveRow.js";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { carryDietAge } from "../../lib/planAge.js";
import { cleanPlan, DIET_VERSION, hasDoubts } from "../../lib/diet/dietPlan.js";
import { splitPairedGroups } from "../../lib/fiber/parseFiber.js";
import { tidyPlan } from "../../lib/fiber/tidyPlan.js";

const BUCKET = "nutrition-pdfs";
const COLUMNS = "id, athlete_id, created_by, title, version, valid_from, status, week_pattern, content, review, source_path, created_at, activated_at";

// I piani importati prima del 10/12 tengono "Pane + Marmellata" in un solo gruppo: li separiamo alla lettura.
// Dal 24/12 anche nomi dei pasti, alternative dell'olio e note si riscrivono qui (tidyPlan), senza toccare i dati.
const normalized = plan => (plan?.content ? { ...plan, content: tidyPlan(splitPairedGroups(plan.content)) } : plan);

export const listPlans = async athleteId => {
  const { data, error } = await supabase.from("nutrition_plans").select(COLUMNS)
    .eq("athlete_id", athleteId).order("version", { ascending: false });
  if (error) throw error;
  return (data || []).map(normalized);
};

export const loadActivePlan = async athleteId => {
  const { data, error } = await supabase.from("nutrition_plans").select(COLUMNS)
    .eq("athlete_id", athleteId).eq("status", "active").maybeSingle();
  if (error) throw error;
  return data ? normalized(data) : data;
};

// Salva la bozza, poi carica il PDF originale nella cartella dell'atleta. Foto, Excel e Word non si conservano:
// l'archivio accetta solo PDF.
const isPdf = f => f.type === "application/pdf" || /\.pdf$/i.test(f.name || "");
export const saveDraft = async ({ athleteId, actorId, plan, file, title, validFrom, existing = [] }) => {
  const used = new Set(existing.map(p => p.version));
  let version = plan.version && !used.has(plan.version) ? plan.version : Math.max(0, ...used) + 1;
  const { data, error } = await supabase.from("nutrition_plans").insert({
    athlete_id: athleteId,
    created_by: actorId,
    title: title || "Piano alimentare",
    version,
    valid_from: validFrom || null,
    week_pattern: plan.weekPattern.length === 7 ? plan.weekPattern : [],
    content: plan,
    review: plan.warnings,
    parser_version: plan.parserVersion,
  }).select(COLUMNS).single();
  if (error) throw error;
  if (file && isPdf(file)) {
    const path = `${athleteId}/${data.id}.pdf`;
    const upload = await supabase.storage.from(BUCKET).upload(path, file, { contentType: "application/pdf", upsert: true });
    if (!upload.error) {
      await supabase.from("nutrition_plans").update({ source_path: path }).eq("id", data.id);
      data.source_path = path;
    }
  }
  return data;
};

export const activatePlan = async planId => {
  const { error } = await supabase.rpc("activate_nutrition_plan", { plan: planId });
  if (error) throw error;
};

// Attiva una bozza (Nave 20/12): se rispetto alla dieta attiva cambiano solo gli integratori, prima di attivarla
// le passa la data di partenza della dieta e annota il piccolo cambio, come la modifica rapida.
// Una bozza copiata da una versione nata da un piccolo cambio si porta dietro dietSince/minorChanges: se la dieta
// è cambiata li togliamo, così il contatore riparte.
export const activatePlanKeepingAge = async (plan, active) => {
  const base = active && active.id !== plan.id ? active : null;
  // Una dieta letta da un file (25/12) si attiva solo quando ogni dubbio è stato confermato.
  if (hasDoubts(plan.content)) throw new Error("Prima conferma i punti dubbi della dieta.");
  const next = carryDietAge(base, cleanPlan(plan.content || {}), { on: todayIso(), note: plan.content?.editNote || "Integrazione cambiata" });
  if (JSON.stringify(plan.content || {}) !== JSON.stringify(next)) await savePlanContent(plan.id, next);
  await activatePlan(plan.id);
};

// Una versione modificata dal coach condivide il PDF della versione da cui nasce: il file si cancella
// solo con la bozza che lo ha caricato.
export const ownsPdf = plan => Boolean(plan.source_path) && plan.source_path.endsWith(`/${plan.id}.pdf`);

// others: gli altri piani dell'atleta. Un piano archiviato (Nave 13/12) può avere dato il PDF alle versioni dopo:
// il file resta finché un altro piano lo usa.
export const deleteDraft = async (plan, others = []) => {
  if (ownsPdf(plan) && !others.some(o => o.id !== plan.id && o.source_path === plan.source_path)) await supabase.storage.from(BUCKET).remove([plan.source_path]);
  const { error } = await supabase.from("nutrition_plans").delete().eq("id", plan.id);
  if (error) throw error;
};

// "Modifica il piano": nuova versione in bozza con lo stesso contenuto, da cambiare e poi attivare.
export const duplicatePlan = async ({ plan, actorId, existing = [] }) => {
  const version = Math.max(0, ...existing.map(p => p.version)) + 1;
  const { data, error } = await supabase.from("nutrition_plans").insert({
    athlete_id: plan.athlete_id, created_by: actorId, title: plan.title, version, valid_from: plan.valid_from,
    week_pattern: plan.week_pattern || [], content: plan.content, review: plan.review || [],
    parser_version: plan.content?.parserVersion || null, source_path: plan.source_path || null,
  }).select(COLUMNS).single();
  if (error) throw error;
  return data;
};

export const savePlanContent = async (planId, content) => {
  // Nelle diete lette da un file i giorni della settimana si possono assegnare dopo aver salvato la bozza.
  const week = content?.parserVersion === DIET_VERSION && content.weekPattern?.length === 7 ? { week_pattern: content.weekPattern } : {};
  const { error } = await supabase.from("nutrition_plans").update({ content, ...week, updated_at: new Date().toISOString() }).eq("id", planId);
  if (error) throw error;
};

export const pdfUrl = async path => {
  const { data } = await supabase.storage.from(BUCKET).createSignedUrl(path, 300);
  return data?.signedUrl || null;
};

// Intolleranze e allergie dell'atleta (dato sanitario: lo scrive solo chi segue l'alimentazione).
export const loadDietNotes = async athleteId => {
  const { data, error } = await supabase.from("athlete_diet_notes")
    .select("athlete_id, lactose_intolerant, intolerances, allergens, other, updated_at").eq("athlete_id", athleteId).maybeSingle();
  if (error) throw error;
  return data;
};

export const saveDietNotes = ({ athleteId, actorId, lactose_intolerant, intolerances = [], allergens, other }) =>
  saveRow(supabase, "athlete_diet_notes", { athlete_id: athleteId }, {
    lactose_intolerant, intolerances, allergens, other: other?.trim() || null, updated_by: actorId, updated_at: new Date().toISOString(),
  }, { columns: "athlete_id, lactose_intolerant, intolerances, allergens, other, updated_at" });

// Piano attivo con copia sul telefono (Nave 10/12): "Dove lo uso?" e i suggerimenti della ricerca
// funzionano anche offline con l'ultimo piano visto.
const planKey = athleteId => `vav-piano-attivo:${athleteId}`;
export const loadActivePlanCached = async athleteId => {
  try {
    const plan = await loadActivePlan(athleteId);
    try { plan ? localStorage.setItem(planKey(athleteId), JSON.stringify(plan)) : localStorage.removeItem(planKey(athleteId)); } catch { /* */ }
    return plan;
  } catch (e) {
    try { const saved = JSON.parse(localStorage.getItem(planKey(athleteId)) || "null"); if (saved) return saved; } catch { /* */ }
    throw e;
  }
};

// Modifica rapida del piano attivo (Nave 19/12): nuova versione con le modifiche, attiva subito da oggi.
// La versione di prima resta nell'archivio, così lo storico non si perde. editNote dice cosa è cambiato
// (finisce nel segno del cambio sui grafici). Se cambiano solo gli integratori (Nave 20/12) l'età della dieta
// non riparte: la nuova versione si porta dietro la data e annota il piccolo cambio per il coach.
export const quickVersion = async ({ plan, content, actorId, existing = [], editNote = "", validFrom }) => {
  content = carryDietAge(plan, content, { on: validFrom || todayIso(), note: editNote });
  const version = Math.max(0, ...existing.map(p => p.version)) + 1;
  const { data, error } = await supabase.from("nutrition_plans").insert({
    athlete_id: plan.athlete_id, created_by: actorId, title: plan.title, version, valid_from: validFrom || plan.valid_from,
    week_pattern: plan.week_pattern || [], content: { ...content, editNote: editNote || undefined }, review: plan.review || [],
    parser_version: plan.content?.parserVersion || null, source_path: plan.source_path || null,
  }).select(COLUMNS).single();
  if (error) throw error;
  await activatePlan(data.id);
  return data;
};
