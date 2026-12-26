import { supabase } from "../../lib/supabase.js";
import { NOTICE_VERSION } from "../../lib/privacyNotice.js";

const must = ({ data, error }) => { if (error) throw error; return data; };

export const acceptSoloInvite = (token, { adult, health }) =>
  supabase.rpc("accept_solo_invite", { invite_token: token, adult, health, version: NOTICE_VERSION }).then(must);
export const goSolo = ({ adult, health }) => supabase.rpc("go_solo", { adult, health, version: NOTICE_VERSION }).then(must);
export const leaveCoach = link => supabase.rpc("leave_coach", { link }).then(must);
export const allowSupport = days => supabase.rpc("solo_support", { days }).then(must);
export const loadCoaches = athleteId => supabase.from("care_links")
  .select("id, modules, started_at, professional:profiles!care_links_professional_id_fkey(id, full_name)")
  .eq("athlete_id", athleteId).eq("status", "active").order("started_at").then(must);

// Prima i file (PDF, foto, vocali), che si cancellano solo dall'archivio; poi l'account con tutti i dati.
export async function deleteMyAccount(confirmation) {
  const files = must(await supabase.rpc("my_files")) || [];
  const byBucket = files.reduce((m, f) => m.set(f.bucket, [...(m.get(f.bucket) || []), f]), new Map());
  for (const [bucket, list] of byBucket) {
    for (let i = 0; i < list.length; i += 100) must(await supabase.storage.from(bucket).remove(list.slice(i, i + 100).map(f => f.name)));
  }
  must(await supabase.rpc("delete_my_account", { confirmation }));
}
