import { supabase } from "../../lib/supabase.js";

const must = ({ data, error }) => { if (error) throw error; return data; };

// Invito a un atleta per un coach (sé stessi o un collega del proprio studio). Senza e-mail nasce un link aperto.
export const inviteAthlete = ({ coach, email = "", name = "", modules }) =>
  supabase.rpc("invite_athlete", { p_coach: coach, p_email: email, p_name: name, p_modules: modules }).then(must);
export const renewAthleteInvite = id => supabase.rpc("invite_renew", { invite: id }).then(must);
export const removeInvite = id => supabase.from("invites").delete().eq("id", id).is("accepted_at", null).then(must);
// Solo per il titolare: i coach del suo studio. Per gli altri l'elenco è vuoto.
export const loadStudioCoaches = () => supabase.rpc("my_studio_coaches").then(must);
// Inviti ad atleti in attesa: i propri e, per il titolare, quelli dei colleghi.
export const loadPendingInvites = coachIds => supabase.from("invites").select("id, token, email, full_name, open, invited_by, expires_at")
  .is("accepted_at", null).eq("kind", "athlete").in("invited_by", coachIds).order("created_at", { ascending: false }).then(must);
