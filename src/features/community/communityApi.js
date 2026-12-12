import { assistTarget, supabase } from "../../lib/supabase.js";
import { shrinkImage } from "../../lib/labelPhoto.js";

// Community dello studio: canale dello studio (post e foto del coach, commenti e 💪 degli iscritti).
// Le regole su chi vede e chi scrive stanno nel database (migrazione 20261207003000_community_studio.sql).

export const LEVEL_LABELS = { off: "Non iscritto", on: "Iscritto", post: "Pubblica", member: "Iscritto", poster: "Pubblica", staff: "Coach" };

// Stessa regola di community_level nel database: staff (coach dello studio), poster, member.
// Il master in "Vedi come" non è dentro la community: la si ricostruisce per la persona che sta guardando.
export function communitiesFor(who, { studios = [], members = [], links = [], profiles = [] } = {}) {
  const role = id => profiles.find(p => p.id === id)?.role;
  const studioOf = pro => members.filter(m => m.profile_id === pro)
    .sort((a, b) => (b.role === "owner") - (a.role === "owner") || String(a.studio_id).localeCompare(String(b.studio_id)))[0]?.studio_id || null;
  const level = sid => {
    if (role(who) === "professional" && members.some(m => m.studio_id === sid && m.profile_id === who)) return "staff";
    const mine = links.filter(l => l.athlete_id === who && l.status === "active" && (l.studio_id || studioOf(l.professional_id)) === sid);
    if (mine.some(l => l.community === "post")) return "poster";
    if (mine.some(l => l.community === "on")) return "member";
    return null;
  };
  return studios.map(s => ({ studio_id: s.id, name: s.name, level: level(s.id) })).filter(s => s.level)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export async function myCommunities() {
  const who = assistTarget();
  if (who) {
    const [s, m, l, p] = await Promise.all([
      supabase.from("studios").select("id, name"),
      supabase.from("studio_members").select("studio_id, profile_id, role"),
      supabase.from("care_links").select("athlete_id, professional_id, studio_id, status, community").eq("status", "active"),
      supabase.from("profiles").select("id, role").eq("id", who),
    ]);
    const err = [s, m, l, p].find(r => r.error);
    if (err) throw err.error;
    return communitiesFor(who, { studios: s.data, members: m.data, links: l.data, profiles: p.data });
  }
  const { data, error } = await supabase.rpc("my_communities");
  if (error) throw error;
  return data || [];
}

export async function communityMembers(studioId) {
  const { data, error } = await supabase.rpc("community_members", { studio: studioId });
  if (error) throw error;
  return data || [];
}

export async function loadFeed(studioId) {
  const { data: posts, error } = await supabase.from("community_posts").select("*")
    .eq("studio_id", studioId).order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  const ids = (posts || []).map(p => p.id);
  const [c, h] = ids.length
    ? await Promise.all([
      supabase.from("community_comments").select("*").in("post_id", ids).order("created_at"),
      supabase.from("community_cheers").select("post_id, profile_id").in("post_id", ids),
    ])
    : [{ data: [] }, { data: [] }];
  // Sondaggi (Nave 11/12): i miei voti (allo staff arrivano tutti, per «Chi ha votato») e i totali.
  const pollIds = (posts || []).filter(p => p.kind === "poll").map(p => p.id);
  const [v, r] = pollIds.length
    ? await Promise.all([
      supabase.from("community_poll_votes").select("post_id, profile_id, option").in("post_id", pollIds),
      supabase.rpc("community_poll_results", { posts: pollIds }),
    ])
    : [{ data: [] }, { data: [] }];
  return { posts: posts || [], comments: c.data || [], cheers: h.data || [], votes: v.data || [], results: r.data || [] };
}

export async function uploadCommunityPhoto(studioId, userId, file) {
  const body = await shrinkImage(file, 1600, 0.82);
  const ext = body.type === "image/jpeg" ? "jpg" : (file.name.split(".").pop() || "jpg").toLowerCase();
  const path = `${studioId}/${userId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from("community").upload(path, body, { contentType: body.type || file.type });
  if (error) throw error;
  return path;
}

const urlCache = new Map();
export async function communityPhotoUrl(path) {
  const hit = urlCache.get(path);
  if (hit && hit.until > Date.now()) return hit.url;
  const { data, error } = await supabase.storage.from("community").createSignedUrl(path, 3600);
  if (error) throw error;
  urlCache.set(path, { url: data.signedUrl, until: Date.now() + 50 * 60000 });
  return data.signedUrl;
}

// Nome mostrato nella community: il soprannome se c'è, altrimenti il nome.
export const shownName = m => (m?.nickname || "").trim() || m?.full_name || "Qualcuno";
