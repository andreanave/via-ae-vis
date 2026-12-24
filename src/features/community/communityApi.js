import { assistTarget, supabase } from "../../lib/supabase.js";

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

export const FEED_PAGE = 30;
// La bacheca, dal post più recente. size: quanti post (cresce con «Post più vecchi»). I post fissati ci sono sempre.
// Le colonne nuove si leggono con «*», così l'app funziona anche nei minuti in cui il database si sta aggiornando.
export async function loadFeed(studioId, size = FEED_PAGE, focusId = null) {
  const table = () => supabase.from("community_posts").select("*").eq("studio_id", studioId);
  const [page, pins, one] = await Promise.all([
    table().order("created_at", { ascending: false }).limit(size),
    table().eq("pinned", true),
    focusId ? table().eq("id", focusId) : { data: [] },
  ]);
  if (page.error) throw page.error;
  const posts = [...new Map([...(page.data || []), ...(pins.data || []), ...(one.data || [])].map(p => [p.id, p])).values()];
  const ids = posts.map(p => p.id);
  const pollIds = posts.filter(p => p.kind === "poll").map(p => p.id);
  const none = { data: [] };
  const [c, h, v, r] = await Promise.all([
    ids.length ? supabase.from("community_comments").select("*").in("post_id", ids).order("created_at") : none,
    ids.length ? supabase.from("community_cheers").select("*").in("post_id", ids) : none,
    // Sondaggi (Nave 11/12): i miei voti (allo staff arrivano tutti, per «Chi ha votato») e i totali.
    pollIds.length ? supabase.from("community_poll_votes").select("post_id, profile_id, option").in("post_id", pollIds) : none,
    pollIds.length ? supabase.rpc("community_poll_results", { posts: pollIds }) : none,
  ]);
  const comments = c.data || [];
  const likes = [];
  for (let i = 0; i < comments.length; i += 100) {
    const { data } = await supabase.from("community_comment_likes").select("comment_id, profile_id").in("comment_id", comments.slice(i, i + 100).map(x => x.id));
    likes.push(...(data || []));
  }
  return { posts, comments, cheers: h.data || [], votes: v.data || [], results: r.data || [], likes, more: (page.data || []).length === size };
}

export const photosOf = post => (post.photo_paths?.length ? post.photo_paths : post.photo_path ? [post.photo_path] : []);

// Nome mostrato nella community: il soprannome se c'è, altrimenti il nome.
export const shownName = m => (m?.nickname || "").trim() || m?.full_name || "Qualcuno";
