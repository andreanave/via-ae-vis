import { supabase } from "../../lib/supabase.js";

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

const LOGO_MAX = 2 * 1024 * 1024;
export async function saveStudioBrand(id, patch) {
  const { data, error } = await supabase.from("studios").update({ ...patch, updated_at: new Date().toISOString() }).eq("id", id).select("id");
  if (error || !data?.length) throw error || new Error("not_allowed");
}
export async function uploadStudioLogo(id, field, file) {
  if (file.size > LOGO_MAX) throw new Error("too_big");
  const ext = (file.name.split(".").pop() || "png").toLowerCase();
  const path = `${id}/${field.replace("_url", "")}-${Date.now()}.${ext}`;
  const up = await supabase.storage.from("brand-assets").upload(path, file, { contentType: file.type, upsert: true });
  if (up.error) throw up.error;
  const url = supabase.storage.from("brand-assets").getPublicUrl(path).data.publicUrl;
  await saveStudioBrand(id, { [field]: url });
  return url;
}
