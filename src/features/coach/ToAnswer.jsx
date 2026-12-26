import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronRight, CornerUpLeft, Dumbbell, ListChecks, Salad } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { supabase } from "../../lib/supabase.js";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { repsUnit } from "../../lib/timedSets.js";
import { useDraft } from "../../lib/useDraft.js";
import { DAY_KEY } from "../../lib/dayVariations.js";
import { shortNote } from "../../lib/dayDetail.js";
import DayDetailSheet from "../nutrition/DayDetailSheet.jsx";
import { SavedRepliesButton, mergeReply, useCallName } from "../messages/SavedReplies.jsx";

const DAYS = 14;
const extraText = s => `Aggiunta in seduta: ${s.resistance ? s.resistance : s.load != null ? `${String(s.load).replace(".", ",")} kg` : "— kg"} × ${repsUnit(s)}${s.done_at ? "" : ", non completata"}`;

// Note dell'atleta degli ultimi 14 giorni (pasti, serie, sedute) che il professionista non ha ancora segnato come viste.
export async function loadToAnswer(athleteId, professionalId) {
  const from = addDays(todayIso(), -DAYS);
  const [meals, workouts, reviews] = await Promise.all([
    supabase.from("meal_logs").select("id, day, item_key, item_name, status, note, updated_at").eq("athlete_id", athleteId)
      .eq("kind", "meal").neq("note", "").gte("day", from).then(r => r.data || []),
    supabase.from("workout_logs").select("id, performed_on, session_name, status, notes").eq("athlete_id", athleteId)
      .gte("performed_on", from).then(r => r.data || []),
    supabase.from("coach_reviews").select("source, source_id").eq("professional_id", professionalId).then(r => r.data || []),
  ]);
  const byWorkout = new Map(workouts.map(w => [w.id, w]));
  const sets = workouts.length
    ? (await supabase.from("set_logs").select("id, workout_id, exercise_name, set_index, note, extra, kind, load, reps, timed, done_at").in("workout_id", workouts.map(w => w.id)).or('note.neq."",extra.is.true')).data || []
    : [];
  const seen = new Set(reviews.map(r => `${r.source}:${r.source_id}`));
  // Giornata variata: una nota sola, quella del giorno. Le stime dei singoli pasti sono già nel suo dettaglio (Nave 24/12).
  const varied = new Set(meals.filter(m => m.item_key === DAY_KEY).map(m => m.day));
  const items = [
    ...meals.filter(m => m.item_key === DAY_KEY || shortNote(m.note).own || !varied.has(m.day)).map(m => ({ source: "meal", id: m.id, day: m.day, title: `${m.item_name || "Pasto"}${m.status === "skipped" ? " · saltato" : ""}`, body: noteText(m.note) })),
    ...workouts.filter(w => w.notes).map(w => ({ source: "workout", id: w.id, day: w.performed_on, title: `${w.session_name || "Seduta"}${w.status === "skipped" ? " · saltata" : ""}`, body: w.notes })),
    // Serie aggiunte dall'atleta oltre la scheda (7/12): il coach le vede qui anche senza nota.
    ...sets.map(s => ({ source: "set", id: s.id, day: byWorkout.get(s.workout_id)?.performed_on,
      title: `${s.exercise_name} · ${s.extra ? `serie in più${s.kind === "warmup" ? " di riscaldamento" : " allenante"}` : `serie ${s.set_index + 1}`}`,
      body: [s.extra && extraText(s), s.note].filter(Boolean).join(" · ") })),
  ];
  return items.filter(i => !seen.has(`${i.source}:${i.id}`)).sort((a, b) => (b.day || "").localeCompare(a.day || ""));
}

const noteText = note => { const n = shortNote(note); return [n.own, n.summary].filter(Boolean).join("\n"); };

const dayLabel = iso => (iso === todayIso() ? "oggi" : iso === addDays(todayIso(), -1) ? "ieri" : formatDay(iso));

// Testo del messaggio in chat che risponde a una nota: cita la nota, poi la risposta.
export const replyText = (item, reply, when) => `Sulla tua nota (${item.title}, ${when}): «${item.body}»\n\n${reply.trim()}`;

// Sezione della scheda atleta da cui viene la nota.
const ICONS = { meal: Salad, workout: Dumbbell, set: ListChecks };
const SECTION = { meal: "nutrizione", workout: "allenamento", set: "allenamento" };

// Le note dell'atleta, nella linguetta «Da rispondere» della chat del coach: leggi, rispondi alla nota (arriva in chat con la citazione) o segna come vista.
export default function ToAnswer({ athleteId, professionalId, chatLinkId, readOnly = false, active: shown = true, onCount, onSent }) {
  const actor = useActor();
  const [items, setItems] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [replying, setReplying] = useState(null);
  const [mealDay, setMealDay] = useState(null); // giorno aperto nella finestra dei pasti
  const [reply, setReply] = useDraft(replying ? `reply.${replying}` : null);
  const [state, setState] = useState("");
  const athleteName = useCallName(athleteId, !readOnly);
  useEffect(() => {
    let active = true;
    loadToAnswer(athleteId, professionalId).then(r => active && setItems(r)).catch(() => active && setItems(cur => cur || []));
    return () => { active = false; };
  }, [athleteId, professionalId, shown]); // aprendo la linguetta si rileggono: l'atleta può aver scritto nel frattempo

  useEffect(() => { if (items) onCount?.(items.length); }, [items]); // eslint-disable-line react-hooks/exhaustive-deps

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
    onSent?.();
  };

  if (!items) return <p className="muted">Caricamento…</p>;
  if (items.length === 0) {
    return (
      <div className="cv-empty"><strong>Nessuna nota da leggere</strong>
        <p>{state === "sent" ? "Risposta inviata in chat. " : ""}Qui arriva quello che l'atleta scrive su pasti, serie e sedute degli ultimi {DAYS} giorni.</p></div>
    );
  }
  const visible = showAll ? items : items.slice(0, 8);
  return (
    <>
      {state === "sent" && <p className="muted" role="status">Risposta inviata in chat.</p>}
      <ul className="ta-list">
        {visible.map(item => {
          const Icon = ICONS[item.source], open = replying === keyOf(item);
          return (
            <li key={keyOf(item)} className="ta-item">
              <Link to={`/atleti/${athleteId}?sezione=${SECTION[item.source]}`} className="ta-head">
                <Icon size={18} strokeWidth={1.75} aria-hidden="true" /><strong>{item.title}</strong><small>{dayLabel(item.day)}</small>
              </Link>
              <p className="ta-body">{item.body}</p>
              {item.source === "meal" && <button type="button" className="btn link ta-day" onClick={() => setMealDay(item.day)}>Vedi i pasti del giorno<ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></button>}
              {!readOnly && !open && (
                <div className="ta-actions">
                  {chatLinkId && <button type="button" className="btn sm" onClick={() => { setReplying(keyOf(item)); setState(""); }}><CornerUpLeft size={17} strokeWidth={2} aria-hidden="true" />Rispondi</button>}
                  <button type="button" className="btn ghost sm" onClick={() => markSeen(item)}><Check size={17} strokeWidth={2} aria-hidden="true" />Segna come vista</button>
                </div>
              )}
              {open && (
                <form className="ta-form" onSubmit={e => { e.preventDefault(); send(item); }}>
                  <textarea aria-label="Risposta alla nota" placeholder="Arriva in chat con la nota citata" rows={3} value={reply} onChange={e => setReply(e.target.value)} maxLength={2000} autoFocus />
                  {state === "error" && <p className="error" role="alert">Invio non riuscito. Riprova.</p>}
                  <SavedRepliesButton draft={reply} athleteName={athleteName} onPick={t => setReply(mergeReply(reply, t))} />
                  <div className="ta-actions end">
                    <button type="button" className="btn ghost sm" onClick={() => setReplying(null)}>Annulla</button>
                    <button type="submit" className="btn sm" disabled={!reply.trim() || state === "sending"}>{state === "sending" ? "Invio…" : "Invia in chat"}</button>
                  </div>
                </form>
              )}
            </li>
          );
        })}
      </ul>
      <DayDetailSheet athleteId={athleteId} day={mealDay} onClose={() => setMealDay(null)} />
      {items.length > 8 && <button type="button" className="btn link" onClick={() => setShowAll(!showAll)}>{showAll ? "Mostra meno" : `Mostra tutte (${items.length})`}</button>}
    </>
  );
}
