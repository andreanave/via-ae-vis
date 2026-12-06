import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";

const must = ({ data, error }) => { if (error) throw error; return data; };

// Tutto quello che serve alla console in un colpo solo. reload() rilegge dopo ogni azione.
export function useMasterData() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    const since = new Date(Date.now() - 7 * 864e5).toISOString();
    const results = await Promise.all([
      supabase.rpc("master_people"),
      supabase.from("care_links").select("id, athlete_id, professional_id, studio_id, modules, status, started_at, ended_at"),
      supabase.from("invites").select("id, token, email, full_name, kind, invited_by, expires_at, accepted_at, created_at").is("accepted_at", null).order("created_at", { ascending: false }),
      supabase.from("studios").select("*").order("name"),
      supabase.from("studio_members").select("studio_id, profile_id, role"),
      supabase.rpc("master_connections"),
      supabase.rpc("master_system_status"),
      supabase.from("telegram_groups").select("care_link_id, title, linked_at"),
      supabase.from("workout_logs").select("athlete_id, session_name, status, finished_at").gte("finished_at", since),
      supabase.from("weekly_checkins").select("athlete_id, status, confirmed_at").gte("confirmed_at", since),
      supabase.from("messages").select("created_at").gte("created_at", since),
    ]);
    const [people, links, invites, studios, members, connections, system, groups, workouts, weeklies, messages] = results.map(r => r.data);
    setError(results.some(r => r.error) ? "Una parte dei dati non si è caricata. Riprova tra poco." : "");
    setData({
      people: people || [], links: links || [], invites: invites || [], studios: studios || [], members: members || [],
      connections: Object.fromEntries((connections || []).map(c => [c.user_id, c])), system: system || null,
      groups: groups || [], workouts: workouts || [], weeklies: weeklies || [], messages: messages || [],
    });
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, reload };
}

export const renamePerson = (id, full_name) => supabase.from("profiles").update({ full_name }).eq("id", id).then(must);
export const setRole = (id, role) => supabase.rpc("set_user_role", { target: id, new_role: role }).then(must);
export const linkAthlete = (athlete, professional, mods, studio = null) =>
  supabase.rpc("master_link", { athlete, professional, mods, studio }).then(must);
export const moveLink = (link, professional) => supabase.rpc("master_move_link", { link, professional }).then(must);
export const setModules = (id, modules) => supabase.from("care_links").update({ modules }).eq("id", id).then(must);
export const endLink = id => supabase.from("care_links").update({ status: "ended", ended_at: new Date().toISOString() }).eq("id", id).then(must);
export const renewInvite = id => supabase.rpc("master_invite_renew", { invite: id }).then(must);
export const revokeInvite = id => supabase.from("invites").delete().eq("id", id).then(must);
export const addMember = (studio_id, profile_id) => supabase.from("studio_members").upsert({ studio_id, profile_id, role: "member" }).then(must);
export const removeMember = (studio_id, profile_id) => supabase.from("studio_members").delete().eq("studio_id", studio_id).eq("profile_id", profile_id).then(must);
export const deleteStudio = id => supabase.from("studios").delete().eq("id", id).then(must);
