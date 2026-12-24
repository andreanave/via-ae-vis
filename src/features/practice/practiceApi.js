import { supabase } from "../../lib/supabase.js";
import { prepareLogo } from "../../lib/studioLogo.js";

// Studio di un professionista: quello di cui è titolare, altrimenti il primo di cui è membro (come studio_of nel database).
export async function loadMyStudio(profileId) {
  const { data, error } = await supabase.from("studio_members").select("studio_id, role").eq("profile_id", profileId);
  if (error) throw error;
  const mine = (data || []).find(m => m.role === "owner") || data?.[0];
  if (!mine) return null;
  const { data: studio, error: err } = await supabase.from("studios").select("*").eq("id", mine.studio_id).maybeSingle();
  if (err) throw err;
  return studio ? { ...studio, owner: mine.role === "owner" } : null;
}

// Righe salvate dello studio e del coach: { studio, coach } (impostazioni, o null se non hanno cambiato niente).
export async function loadPracticeRows({ studioId, coachId }) {
  const or = [studioId && `studio_id.eq.${studioId}`, coachId && `professional_id.eq.${coachId}`].filter(Boolean).join(",");
  if (!or) return { studio: null, coach: null };
  const { data, error } = await supabase.from("practice_settings").select("studio_id, professional_id, settings").or(or);
  if (error) throw error;
  return {
    studio: data.find(r => r.studio_id)?.settings || null,
    coach: data.find(r => r.professional_id)?.settings || null,
  };
}

export async function savePracticeRow({ studioId, coachId }, settings) {
  const [column, id] = coachId ? ["professional_id", coachId] : ["studio_id", studioId];
  const { data, error } = await supabase.from("practice_settings").update({ settings }).eq(column, id).select("id");
  if (error) throw error;
  if (data.length) return;
  const { error: err } = await supabase.from("practice_settings").insert({ [column]: id, settings });
  if (err) throw err;
}

export async function saveStudioBrand(id, patch) {
  const { data, error } = await supabase.from("studios").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw error || new Error("not_allowed");
}
// Carica il logo e lo assegna allo studio; restituisce un consiglio da mostrare, se serve.
export async function uploadStudioLogo(id, field, file) {
  const { blob, type, ext, advice } = await prepareLogo(file, field);
  const path = `${id}/${field.replace("_url", "")}-${Date.now()}.${ext}`;
  const up = await supabase.storage.from("brand-assets").upload(path, blob, { contentType: type, upsert: true });
  if (up.error) throw up.error;
  await saveStudioBrand(id, { [field]: supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl });
  return advice;
}
// Il file resta nello spazio dello studio: chi ha l'app aperta con il marchio di prima continua a vederlo.
export const removeStudioLogo = (id, field) => saveStudioBrand(id, { [field]: null });
