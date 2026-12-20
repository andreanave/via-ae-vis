import { supabase } from "../../lib/supabase.js";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";

// Post del report (Nave 20/12): legati ad atleta, settimana e voce, anche se l'atleta non ha ancora iniziato
// il resoconto. Il post del coach va anche in chat come riquadro che riapre il filo; le risposte restano nel filo.
export const COMMENT_FIELDS = "id, athlete_id, week_end, weekly_checkin_id, author_id, field_key, kind, reply_to, body, created_at, author:profiles!checkin_comments_author_id_fkey(full_name, nickname)";

export const loadComments = async (athleteId, fromWeek, toWeek = fromWeek) => {
  const { data } = await supabase.from("checkin_comments").select(COMMENT_FIELDS)
    .eq("athlete_id", athleteId).gte("week_end", fromWeek).lte("week_end", toWeek).order("created_at");
  return data || [];
};

export const namesOf = rows => Object.fromEntries(rows.map(c => [c.author_id, c.author?.nickname || c.author?.full_name || ""]));

// Risposta: { ok, chatFailed }. replyTo: id del post a cui si risponde (eredita settimana e voce).
export async function publishReportPost({ userId, athleteId, weekEnd, fieldKey = "", kind = "comment", body, replyTo = null, toChat = false }) {
  const text = body.trim();
  if (!text) return { ok: false };
  const row = replyTo
    ? { author_id: userId, kind, reply_to: replyTo, body: text, athlete_id: athleteId, week_end: weekEnd }
    : { author_id: userId, kind, field_key: fieldKey || null, body: text, athlete_id: athleteId, week_end: weekEnd };
  const { data: made, error } = await supabase.from("checkin_comments").insert(row).select("id").single();
  if (error || !made) return { ok: false };
  if (!toChat || replyTo) return { ok: true, id: made.id };
  const { data: l } = await supabase.from("care_links").select("id").eq("athlete_id", athleteId).eq("professional_id", userId).eq("status", "active").maybeSingle();
  const label = fieldKey ? FIELD_BY_KEY[fieldKey]?.label || "Report" : "Report della settimana";
  const { error: e2 } = l?.id
    ? await supabase.from("messages").insert({ care_link_id: l.id, sender_id: userId, body: `${label}: ${text}`.slice(0, 4000), checkin_comment_id: made.id })
    : { error: true };
  return { ok: true, id: made.id, chatFailed: Boolean(e2) };
}
