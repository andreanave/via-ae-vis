import { actingFor, supabase } from "./supabase.js";
import { newId } from "./trainingOutbox.js";
import { isAlone } from "./soloState.js";

// Post nella chat con chi segue l'atleta (cambio giornata, richiesta su un appuntamento...): il coach lo
// trova in Chat › Post e, se collegato, su Telegram. module sceglie il collegamento giusto se ce ne sono più.
// professionalId: il post va a quel professionista (es. chi ha fissato l'appuntamento).
export async function postToCoach(athleteId, body, context, { module = null, professionalId = null } = {}) {
  if (actingFor()) return null; // il master non scrive al coach con il nome dell'atleta
  if (isAlone()) return null; // senza coach non c'è nessuno da avvisare
  const { data, error } = await supabase.from("care_links").select("id, modules, professional_id").eq("athlete_id", athleteId).eq("status", "active");
  if (error) throw error;
  const links = data || [];
  const link = (professionalId && links.find(l => l.professional_id === professionalId))
    || (module && links.find(l => (l.modules || []).includes(module))) || links[0];
  if (!link) throw new Error("Nessun coach collegato");
  const { error: e2 } = await supabase.from("messages").insert({ id: newId(), care_link_id: link.id, sender_id: athleteId, body, kind: "post", context });
  if (e2) throw e2;
  return link.id;
}
