import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, MessageCircle } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { supabase } from "../../lib/supabase.js";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { useDraft } from "../../lib/useDraft.js";
import { SavedRepliesButton, mergeReply, useCallName } from "../messages/SavedReplies.jsx";

const DAYS = 14;
const extraText = s => `Aggiunta in seduta: ${s.resistance ? s.resistance : s.load != null ? `${String(s.load).replace(".", ",")} kg` : "— kg"} × ${s.reps ?? "—"}${s.done_at ? "" : ", non completata"}`;

// Note dell'atleta degli ultimi 14 giorni (pasti, serie, sedute) che il professionista non ha ancora segnato come viste.
export async function loadToAnswer(athleteId, professionalId) {
  const from = addDays(todayIso(), -DAYS);
  const [meals, workouts, reviews] = await Promise.all([
    supabase.from("meal_logs").select("id, day, item_name, status, note, updated_at").eq("athlete_id", athleteId)
      .eq("kind", "meal").neq("note", "").gte("day", from).then(r => r.data || []),
    supabase.from("workout_logs").select("id, performed_on, session_name, status, notes").eq("athlete_id", athleteId)
      .gte("performed_on", from).then(r => r.data || []),
    supabase.from("coach_reviews").select("source, source_id").eq("professional_id", professionalId).then(r => r.data || []),
  ]);
  const byWorkout = new Map(workouts.map(w => [w.id, w]));
  const sets = workouts.length
    ? (await supabase.from("set_logs").select("id, workout_id, exercise_name, set_index, note, extra, kind, load, reps, done_at").in("workout_id", workouts.map(w => w.id)).or('note.neq."",extra.is.true')).data || []
    : [];
  const seen = new Set(reviews.map(r => `${r.source}:${r.source_id}`));
  const items = [
    ...meals.map(m => ({ source: "meal", id: m.id, day: m.day, title: `${m.item_name || "Pasto"}${m.status === "skipped" ? " · saltato" : ""}`, body: m.note })),
    ...workouts.filter(w => w.notes).map(w => ({ source: "workout", id: w.id, day: w.performed_on, title: `${w.session_name || "Seduta"}${w.status === "skipped" ? " · saltata" : ""}`, body: w.notes })),
    // Serie aggiunte dall'atleta oltre la scheda (7/12): il coach le vede qui anche senza nota.
    ...sets.map(s => ({ source: "set", id: s.id, day: byWorkout.get(s.workout_id)?.performed_on,
      title: `${s.exercise_name} · ${s.extra ? `serie in più${s.kind === "warmup" ? " di riscaldamento" : " allenante"}` : `serie ${s.set_index + 1}`}`,
      body: [s.extra && extraText(s), s.note].filter(Boolean).join(" · ") })),
  ];
  return items.filter(i => !seen.has(`${i.source}:${i.id}`)).sort((a, b) => (b.day || "").localeCompare(a.day || ""));
}

const dayLabel = iso => (iso === todayIso() ? "oggi" : iso === addDays(todayIso(), -1) ? "ieri" : formatDay(iso));

// Testo del messaggio in chat che risponde a una nota: cita la nota, poi la risposta.
export const replyText = (item, reply, when) => `Sulla tua nota (${item.title}, ${when}): «${item.body}»\n\n${reply.trim()}`;

// Sezione della scheda atleta da cui viene la nota.
const SECTION = { meal: "nutrizione", workout: "allenamento", set: "allenamento" };

// "Da rispondere" nella scheda atleta: leggi, rispondi alla nota (arriva in chat con la citazione) o segna come vista.
export default function ToAnswer({ athleteId, professionalId, chatLinkId, readOnly = false }) {
  const actor = useActor();
  const [items, setItems] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [replying, setReplying] = useState(null);
  const [reply, setReply] = useDraft(replying ? `reply.${replying}` : null);
  const [state, setState] = useState("");
  const athleteName = useCallName(athleteId, !readOnly);
  useEffect(() => {
    let active = true;
    loadToAnswer(athleteId, professionalId).then(r => active && setItems(r)).catch(() => active && setItems([]));
    return () => { active = false; };
  }, [athleteId, professionalId]);

  const keyOf = item => `${item.source}:${item.id}`;
  const markSeen = async item => {
    const { error } = await supabase.from("coach_reviews").insert({ professional_id: professionalId, source: item.source, source_id: item.id });
    if (!error) setItems(list => list.filter(i => i !== item));
    return !error;
  };
  const send = async item => {
    if (!reply.trim() || !chatLinkId) return;
    setState("sending");
    const { error } = await supabase.from("messages").insert({ care_link_id: chatLinkId, sender_id: actor.id, body: replyText(item, reply, dayLabel(item.day)) });
    if (error) { setState("error"); return; }
    await markSeen(item);
    setReplying(null); setReply(""); setState("sent");
  };

  if (!items) return <p className="muted">Caricamento…</p>;
  if (items.length === 0) return <p className="muted" style={{ margin: 0 }}>{state === "sent" ? "Risposta inviata in chat. " : ""}Nessuna nota nuova dell'atleta su pasti e sedute.</p>;
  const visible = showAll ? items : items.slice(0, 4);
  return (
    <div>
      {state === "sent" && <p className="muted" role="status" style={{ marginTop: 0 }}>Risposta inviata in chat.</p>}
      <ul className="lines">
        {visible.map(item => (
          <li key={keyOf(item)} style={{ alignItems: "flex-start", flexWrap: "wrap" }}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="muted" style={{ fontSize: "0.82rem" }}>
                <Link to={`/atleti/${athleteId}?sezione=${SECTION[item.source]}`} className="muted">{item.title}</Link> · {dayLabel(item.day)}
              </div>
              <div style={{ lineHeight: 1.5 }}>«{item.body}»</div>
            </div>
            {!readOnly && (
              <div style={{ display: "flex", gap: 4, flex: "none" }}>
                {chatLinkId && (
                  <button type="button" className="icon-btn" aria-expanded={replying === keyOf(item)}
                    onClick={() => { setReplying(replying === keyOf(item) ? null : keyOf(item)); setState(""); }}
                    aria-label="Rispondi a questa nota" title="Rispondi a questa nota"><MessageCircle strokeWidth={1.5} aria-hidden="true" /></button>
                )}
                <button type="button" className="icon-btn" onClick={() => markSeen(item)} aria-label="Segna come vista" title="Segna come vista"><Check strokeWidth={1.5} aria-hidden="true" /></button>
              </div>
            )}
            {replying === keyOf(item) && (
              <form style={{ flexBasis: "100%", display: "grid", gap: "0.5rem", margin: "0.5rem 0" }} onSubmit={e => { e.preventDefault(); send(item); }}>
                <label className="muted" htmlFor={`reply-${keyOf(item)}`} style={{ fontSize: "0.82rem" }}>La risposta arriva in chat con la nota citata.</label>
                <textarea id={`reply-${keyOf(item)}`} rows={3} value={reply} onChange={e => setReply(e.target.value)} maxLength={2000} autoFocus />
                <SavedRepliesButton draft={reply} athleteName={athleteName} onPick={t => setReply(mergeReply(reply, t))} />
                {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Invio non riuscito. Riprova.</p>}
                <div style={{ display: "flex", gap: "0.5rem", justifyContent: "flex-end" }}>
                  <button type="button" className="btn ghost" onClick={() => setReplying(null)}>Annulla</button>
                  <button type="submit" className="btn" disabled={!reply.trim() || state === "sending"}>{state === "sending" ? "Invio…" : "Invia"}</button>
                </div>
              </form>
            )}
          </li>
        ))}
      </ul>
      {items.length > 4 && (
        <button type="button" className="btn link" onClick={() => setShowAll(!showAll)}>{showAll ? "Mostra meno" : `Mostra tutte (${items.length})`}</button>
      )}
    </div>
  );
}
