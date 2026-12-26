import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";

const must = ({ data, error }) => { if (error) throw error; return data; };
const DAY = 864e5;

// Tutto quello che serve al gestionale in un colpo solo. reload() rilegge dopo ogni azione.
export function useMasterData() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    const week = new Date(Date.now() - 7 * DAY).toISOString();
    const month = new Date(Date.now() - 30 * DAY).toISOString();
    // [nome, richiesta]: quelle in "need" devono riuscire, le altre restano vuote se manca la tabella o la rete.
    const need = {
      people: supabase.rpc("master_people"),
      links: supabase.from("care_links").select("*"),
      invites: supabase.from("invites").select("*").is("accepted_at", null).order("created_at", { ascending: false }),
      studios: supabase.from("studios").select("*").order("name"),
      members: supabase.from("studio_members").select("studio_id, profile_id, role"),
      connections: supabase.rpc("master_connections"),
      system: supabase.rpc("master_system_status"),
      groups: supabase.from("telegram_groups").select("care_link_id, title, linked_at"),
      workouts: supabase.from("workout_logs").select("athlete_id, session_name, status, finished_at").gte("finished_at", week),
      weeklies: supabase.from("weekly_checkins").select("athlete_id, status, confirmed_at").gte("confirmed_at", week),
      messages: supabase.from("messages").select("created_at").gte("created_at", week),
    };
    const more = {
      activity: supabase.rpc("master_activity"),
      usage: supabase.rpc("master_usage"),
      checks: supabase.rpc("master_checks"),
      fees: supabase.from("athlete_fees").select("*").order("due_on"),
      profiles: supabase.from("profiles").select("*"),
      gyms: supabase.from("gyms").select("id, owner_id, name, city"),
      intakes: supabase.from("athlete_intakes").select("athlete_id, professional_id, status, sent_at, submitted_at"),
      solos: supabase.from("solo_athletes").select("athlete_id").eq("active", true),
      deletions: supabase.from("deletion_requests").select("athlete_id, created_at").is("closed_at", null),
      consents: supabase.from("privacy_consents").select("athlete_id, studio_id, professional_id, version, health_at").is("revoked_at", null),
      controllers: supabase.from("privacy_controllers").select("studio_id, name, address, email"),
      programs: supabase.from("programs").select("*").eq("status", "active"),
      plans: supabase.from("nutrition_plans").select("id, athlete_id, status, valid_from, activated_at").eq("status", "active"),
      exercises: supabase.from("exercises").select("*"),
      recipes: supabase.from("recipes").select("id, professional_id, author_id, suggested_by, shared, title, created_at"),
      posts: supabase.from("community_posts").select("id, studio_id, author_id, kind, created_at").gte("created_at", month),
      gymMarks: supabase.from("gym_exercises").select("gym_id, available"),
      coachGroups: supabase.from("athlete_groups").select("id, professional_id, name"),
      groupMembers: supabase.from("athlete_group_members").select("group_id, care_link_id"),
      announcements: supabase.from("announcements").select("id, professional_id, created_at").order("created_at", { ascending: false }).limit(200),
      recurring: supabase.from("recurring_messages").select("id, care_link_id, owner_id, active"),
    };
    const keys = [...Object.keys(need), ...Object.keys(more)];
    const results = await Promise.all([...Object.values(need), ...Object.values(more)]);
    const res = Object.fromEntries(keys.map((k, i) => [k, results[i]]));
    const list = k => (res[k].error ? [] : res[k].data || []);

    let announcementMessages = [];
    if (list("announcements").length) {
      const r = await supabase.from("messages").select("announcement_id, read_at").in("announcement_id", list("announcements").slice(0, 50).map(a => a.id));
      announcementMessages = r.error ? [] : r.data || [];
    }
    const extra = Object.fromEntries(list("profiles").map(p => [p.id, p]));
    const solos = new Set(list("solos").map(s => s.athlete_id));
    const act = Object.fromEntries(list("activity").map(a => [a.user_id, a]));
    setError(Object.keys(need).some(k => res[k].error) ? "Una parte dei dati non si è caricata. Riprova tra poco." : "");
    setData({
      people: list("people").map(p => ({ ...p, nickname: extra[p.id]?.nickname || "", suspended_at: extra[p.id]?.suspended_at || null,
        is_demo: Boolean(extra[p.id]?.is_demo), solo: solos.has(p.id), ...(act[p.id] || {}), id: p.id })),
      links: list("links"), invites: list("invites"), studios: list("studios"), members: list("members"),
      connections: Object.fromEntries(list("connections").map(c => [c.user_id, c])),
      system: res.system.error ? null : res.system.data, usage: res.usage.error ? null : res.usage.data,
      checks: res.checks.error ? null : res.checks.data || [],
      deletions: list("deletions"), consents: list("consents"), controllers: res.controllers.error ? null : list("controllers"),
      groups: list("groups"), workouts: list("workouts"), weeklies: list("weeklies"), messages: list("messages"), fees: list("fees"),
      x: { gyms: list("gyms"), intakes: list("intakes"), programs: list("programs"), plans: list("plans"), exercises: list("exercises"),
        recipes: list("recipes"), posts: list("posts"), gymMarks: list("gymMarks"), groups: list("coachGroups"), groupMembers: list("groupMembers"),
        announcements: list("announcements"), announcementsAvailable: !res.announcements.error, announcementMessages, recurring: list("recurring") },
    });
  }, []);
  useEffect(() => { reload(); }, [reload]);
  // Tornando sulla finestra dopo un po' i dati si rileggono: intanto qualcuno può aver accettato un invito.
  useEffect(() => {
    let left = 0;
    const seen = () => { if (document.hidden) left = Date.now(); else if (left && Date.now() - left > 30_000) { left = 0; reload(); } };
    document.addEventListener("visibilitychange", seen);
    return () => document.removeEventListener("visibilitychange", seen);
  }, [reload]);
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
// Il coach sta in uno studio solo (o in nessuno, con null) e porta con sé i suoi atleti. Restituisce quanti sono passati con lui.
export const setCoachStudio = (coach, studio, owner = false) => supabase.rpc("master_set_studio", { p_coach: coach, p_studio: studio, p_owner: owner }).then(must);
export const suspendStudio = (studio, suspend, athletes = false, reason = "") =>
  supabase.rpc("master_suspend_studio", { p_studio: studio, p_suspend: suspend, p_athletes: athletes, p_reason: reason }).then(must);
export const createStudio = (name, created_by) => supabase.from("studios").insert({ name, created_by }).select("id").single().then(must).then(r => r.id);
export const deleteStudio = id => supabase.from("studios").delete().eq("id", id).then(must);

// Restituisce il codice del link: se c'era già un invito aperto uguale è lo stesso, rinnovato.
// Atleta senza coach né studio: non ci sono moduli né coach da scegliere.
export const createSoloInvite = ({ email, name }) => supabase.rpc("master_invite_solo", { p_email: email, p_name: name }).then(must);
export const createSoloLink = ({ name }) => supabase.rpc("master_solo_link", { p_name: name }).then(must);
export const setSoloOpen = open => supabase.from("solo_config").update({ open, updated_at: new Date().toISOString() }).eq("id", true).select("open").single().then(must);
export const createInvite = ({ kind, email, name, coach = null, modules = ["training", "checkin"], studio = null, demo = false, owner = false }) =>
  supabase.rpc("master_invite", { p_kind: kind, p_email: email, p_name: name, p_coach: coach, p_modules: modules, p_studio: studio, p_demo: demo, p_owner: owner }).then(must);
export const suspendPerson = (target, suspend, reason = "") => supabase.rpc("master_suspend", { target, suspend, reason }).then(must);
export const signOutPerson = target => supabase.rpc("master_sign_out", { target }).then(must);
// La password provvisoria torna una volta sola: si mostra e non si salva da nessuna parte.
export const tempPassword = target => supabase.rpc("master_temp_password", { target }).then(must);
export const setEmail = (target, email) => supabase.rpc("master_set_email", { target, new_email: email }).then(must);
// Il codice del link torna una volta sola: nel database resta solo l'impronta.
export const createClaim = (target, email) => supabase.rpc("master_claim_link", { target, new_email: email }).then(must);
export const resetMfa = target => supabase.rpc("master_reset_mfa", { target }).then(must);
// Controlli e correzioni.
export const fixCheck = (kind, id) => supabase.rpc("master_fix", { p_kind: kind, p_id: id }).then(must);
// Cancellazione chiesta dall'atleta: prima i file, che si tolgono solo dall'archivio, poi l'account con tutti i dati.
export async function deleteAccount(target, confirmation) {
  const files = must(await supabase.rpc("master_deletion_files", { target })) || [];
  const byBucket = files.reduce((m, f) => m.set(f.bucket, [...(m.get(f.bucket) || []), f.name]), new Map());
  for (const [bucket, names] of byBucket) for (let i = 0; i < names.length; i += 100) must(await supabase.storage.from(bucket).remove(names.slice(i, i + 100)));
  must(await supabase.rpc("master_delete_account", { target, confirmation }));
}
export const loadPerson = target => supabase.rpc("master_person", { target }).then(must);
export const closeAccess = (kind, id) => supabase.rpc("master_close_access", { p_kind: kind, p_id: id }).then(must);
export const loadRecords = target => supabase.rpc("master_records", { target }).then(must);
export const fixRecord = (kind, id, action, day = null) => supabase.rpc("master_record_fix", { p_kind: kind, p_id: id, p_action: action, p_day: day }).then(must);
export const mergeAccounts = (keep, dup) => supabase.rpc("master_merge_access", { keep, dup }).then(must);
export const createDemo = coach => supabase.rpc("demo_athlete_create", { coach }).then(must);
export const removeDemo = athlete => supabase.rpc("demo_athlete_remove", { athlete }).then(must);
export const logViewAs = target => supabase.rpc("master_view_as", { target }).then(must);
export const sendNotice = ({ title, body, audience }) => supabase.rpc("master_notice", { p_title: title, p_body: body, p_audience: audience }).then(must);
export const loadNotices = () => supabase.rpc("master_notices").then(must);
export const LOG_PAGE = 100;
export const loadLog = ({ actions = null, before = null } = {}) => {
  let q = supabase.from("master_log").select("*").order("id", { ascending: false }).limit(LOG_PAGE);
  if (actions) q = q.in("action", actions);
  if (before) q = q.lt("id", before);
  return q.then(must);
};
