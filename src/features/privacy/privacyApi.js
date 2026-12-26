import { supabase } from "../../lib/supabase.js";
import { NOTICE_VERSION } from "../../lib/privacyNotice.js";

const must = ({ data, error }) => { if (error) throw error; return data; };

export const loadPrivacy = () => supabase.rpc("privacy_state").then(must);
export const loadInvitePrivacy = token => supabase.rpc("invite_privacy", { invite_token: token }).then(must);
export const giveConsent = ({ adult, health }) => supabase.rpc("privacy_consent_give", { age_ok: adult, health, version: NOTICE_VERSION }).then(must);
export const withdrawConsent = () => supabase.rpc("privacy_consent_withdraw").then(must);
export const requestDeletion = (cancel = false) => supabase.rpc("account_deletion_request", { cancel }).then(must);

// Dati del titolare: studio, oppure null per NaveLab (solo il master).
export async function loadController(studioId) {
  const q = supabase.from("privacy_controllers").select("id, name, address, tax_id, email");
  return must(await (studioId ? q.eq("studio_id", studioId) : q.is("studio_id", null)).maybeSingle());
}
export async function saveController(studioId, row, id) {
  const q = supabase.from("privacy_controllers");
  return must(await (id ? q.update({ ...row, updated_at: new Date().toISOString() }).eq("id", id) : q.insert({ ...row, studio_id: studioId })).select("id, name, address, tax_id, email").single());
}
