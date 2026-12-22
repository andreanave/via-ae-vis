import { supabase } from "../../lib/supabase.js";

const must = ({ data, error }) => { if (error) throw error; return data; };

// Il coach legge solo le quote dei suoi atleti, il master tutte: lo decide il database.
export async function loadFees() {
  const [fees, links] = await Promise.all([
    supabase.from("athlete_fees").select("*").order("due_on").then(must),
    supabase.from("care_links").select("id, athlete_id, professional_id, status, athlete:profiles!care_links_athlete_id_fkey(full_name, nickname, is_demo), coach:profiles!care_links_professional_id_fkey(full_name)").then(must),
  ]);
  return { fees, links };
}
export const saveFee = ({ id, ...row }) => (id
  ? supabase.from("athlete_fees").update(row).eq("id", id).then(must)
  : supabase.from("athlete_fees").insert(row).then(must));
export const removeFee = id => supabase.from("athlete_fees").delete().eq("id", id).then(must);
export const setPaid = (fee, paid) => supabase.rpc("fee_set_paid", { fee, paid }).then(must);
