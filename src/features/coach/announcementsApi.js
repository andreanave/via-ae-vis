import { supabase } from "../../lib/supabase.js";
import { readCounts } from "../../lib/announcements.js";

// Atleti attivi del coach con l'id del percorso (care_link), che serve per i gruppi e i comunicati.
// Gli archiviati restano fuori (Nave 11/12); chi è in pausa c'è, con pauseState = "paused".
export async function loadLinks(professionalId) {
  const { data, error } = await supabase.from("care_links")
    .select("id, modules, pause_state, athlete:profiles!care_links_athlete_id_fkey(id, full_name, nickname, avatar_path)")
    .eq("professional_id", professionalId).eq("status", "active");
  if (error) throw error;
  return (data || []).filter(l => l.athlete && l.pause_state !== "archived")
    .map(l => ({ linkId: l.id, id: l.athlete.id, full_name: l.athlete.full_name, nickname: l.athlete.nickname, avatar_path: l.athlete.avatar_path ?? null, modules: l.modules || [], pauseState: l.pause_state || null }))
    .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it"));
}

// Gruppi del coach con i percorsi che contengono.
export async function loadGroups(professionalId) {
  const [g, m] = await Promise.all([
    supabase.from("athlete_groups").select("id, name, created_at").eq("professional_id", professionalId).order("name"),
    supabase.from("athlete_group_members").select("group_id, care_link_id"),
  ]);
  if (g.error) throw g.error;
  return (g.data || []).map(x => ({ ...x, links: (m.data || []).filter(r => r.group_id === x.id).map(r => r.care_link_id) }));
}

export async function saveGroup(professionalId, group, links) {
  let id = group.id;
  if (id) {
    const r = await supabase.from("athlete_groups").update({ name: group.name.trim() }).eq("id", id);
    if (r.error) throw r.error;
  } else {
    const r = await supabase.from("athlete_groups").insert({ professional_id: professionalId, name: group.name.trim() }).select("id").single();
    if (r.error) throw r.error;
    id = r.data.id;
  }
  const before = new Set(group.links || []), after = new Set(links);
  const gone = [...before].filter(x => !after.has(x));
  const added = [...after].filter(x => !before.has(x));
  if (gone.length) {
    const r = await supabase.from("athlete_group_members").delete().eq("group_id", id).in("care_link_id", gone);
    if (r.error) throw r.error;
  }
  if (added.length) {
    const r = await supabase.from("athlete_group_members").insert(added.map(care_link_id => ({ group_id: id, care_link_id })));
    if (r.error) throw r.error;
  }
  return id;
}

export const deleteGroup = async id => {
  const r = await supabase.from("athlete_groups").delete().eq("id", id);
  if (r.error) throw r.error;
};

export async function sendAnnouncement(body, links, pin) {
  const { data, error } = await supabase.rpc("send_announcement", { body, links, pin });
  if (error) throw error;
  return data;
}

// Comunicati mandati, ognuno con chi l'ha letto e chi no.
export async function loadAnnouncements(professionalId, limit = 30) {
  const { data, error } = await supabase.from("announcements").select("id, body, pinned, created_at")
    .eq("professional_id", professionalId).order("created_at", { ascending: false }).limit(limit);
  if (error) throw error;
  const ids = (data || []).map(a => a.id);
  const { data: msgs } = ids.length
    ? await supabase.from("messages").select("announcement_id, care_link_id, read_at").in("announcement_id", ids)
    : { data: [] };
  return readCounts(data || [], msgs || []);
}
