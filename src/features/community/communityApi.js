import { supabase } from "../../lib/supabase.js";
import { shrinkImage } from "../../lib/labelPhoto.js";

// Community dello studio: bacheca (post, foto, risultati, commenti, 💪) e chat privata tra atleti.
// Le regole su chi vede e chi scrive stanno nel database (migrazione 20261207003000_community_studio.sql).

export const LEVEL_LABELS = { off: "Spenta", feed: "Bacheca", chat: "Bacheca e chat", staff: "Coach" };

export async function myCommunities() {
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
  return { posts: posts || [], comments: c.data || [], cheers: h.data || [] };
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

// Conversazioni private: ultimo messaggio e non letti per ogni persona.
export function conversationsOf(messages, me) {
  const by = new Map();
  for (const m of messages) {
    const other = m.sender_id === me ? m.recipient_id : m.sender_id;
    const c = by.get(other) || { other, last: null, unread: 0 };
    if (!c.last || m.created_at > c.last.created_at) c.last = m;
    if (m.recipient_id === me && !m.read_at) c.unread += 1;
    by.set(other, c);
  }
  return [...by.values()].sort((a, b) => b.last.created_at.localeCompare(a.last.created_at));
}
