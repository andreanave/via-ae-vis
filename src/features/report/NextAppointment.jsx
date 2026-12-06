import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { CalendarClock, Check } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { occurrences, timeOf } from "../../lib/agenda.js";
import { postToCoach } from "../../lib/coachPost.js";
import { useDraft } from "../../lib/useDraft.js";
import Sheet from "../../ui/Sheet.jsx";

const DAY = 864e5;
const when = iso => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const relDay = iso => {
  const d = new Date(iso); const t = new Date(); t.setHours(0, 0, 0, 0);
  const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - t) / DAY);
  return diff === 0 ? "Oggi" : diff === 1 ? "Domani" : null;
};

// Richiesta al coach su un appuntamento (revisione 6/12): spostarlo (anche proponendo un'altra data) o annullarlo.
// Arriva come post nella chat: il coach decide e cambia l'agenda; l'atleta riceve l'avviso solito.
function RequestSheet({ open, onClose, appt, athleteId }) {
  const [what, setWhat] = useState("move");
  const [proposal, setProposal] = useState("");
  const [text, setText] = useDraft(`appt.${appt.id}`);
  const [state, setState] = useState("idle");
  const send = async e => {
    e.preventDefault();
    setState("sending");
    const date = proposal ? new Date(proposal) : null;
    const lines = [
      `${what === "move" ? "Posso spostare" : "Posso annullare"} «${appt.title}» di ${when(appt.start)} alle ${timeOf(appt.start)}?`,
      date ? `Proporrei ${when(date.toISOString())} alle ${timeOf(date.toISOString())}.` : "",
      text.trim(),
    ].filter(Boolean);
    try {
      await postToCoach(athleteId, lines.join("\n"), { type: "appointment_request", appointment: appt.series_id || appt.id, start: appt.start,
        request: what, proposal: date ? date.toISOString() : null }, { professionalId: appt.professional_id });
      setText(""); setState("sent");
    } catch { setState("error"); }
  };
  return (
    <Sheet open={open} onClose={() => { setState("idle"); onClose(); }} title="Chiedi al coach">
      {state === "sent" ? (
        <div className="stack">
          <p style={{ margin: 0 }}><Check size={16} strokeWidth={2.5} aria-hidden="true" /> Richiesta inviata. Se il coach cambia l'appuntamento ti arriva un avviso e lo ritrovi qui.</p>
          <button type="button" className="btn block" onClick={() => { setState("idle"); onClose(); }}>Chiudi</button>
        </div>
      ) : (
        <form className="stack" onSubmit={send}>
          <div className="post-context"><span><strong>{appt.title}</strong><small className="muted">{when(appt.start)} · {timeOf(appt.start)}</small></span></div>
          <div className="seg" role="radiogroup" aria-label="Cosa chiedi">
            <button type="button" role="radio" className="seg-btn" aria-checked={what === "move"} aria-selected={what === "move"} onClick={() => setWhat("move")}>Spostarlo</button>
            <button type="button" role="radio" className="seg-btn" aria-checked={what === "cancel"} aria-selected={what === "cancel"} onClick={() => setWhat("cancel")}>Annullarlo</button>
          </div>
          {what === "move" && (
            <label className="field">
              <span>Proponi un'altra data (facoltativo)</span>
              <input type="datetime-local" className="input" value={proposal} onChange={e => setProposal(e.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Messaggio (facoltativo)</span>
            <textarea rows={3} value={text} onChange={e => setText(e.target.value)} placeholder="Es. ho un turno di lavoro" />
          </label>
          {state === "error" && <p className="error" role="alert" style={{ margin: 0 }}>Non inviata: serve la rete. Riprova tra poco.</p>}
          <button type="submit" className="btn lg block" disabled={state === "sending"}>{state === "sending" ? "Invio…" : "Invia la richiesta"}</button>
        </form>
      )}
    </Sheet>
  );
}

// Prossimo appuntamento che il coach ha condiviso con l'atleta. Con ?a=ID (link della notifica) mostra quello.
// hero: in cima a Oggi, con la richiesta di spostamento o annullamento.
export default function NextAppointment({ athleteId, hero = false, readOnly = false }) {
  const [rows, setRows] = useState(null);
  const [asking, setAsking] = useState(false);
  const focus = new URLSearchParams(useLocation().search).get("a");

  useEffect(() => {
    let active = true;
    supabase.from("appointments").select("*").eq("athlete_id", athleteId).eq("shared", true)
      .then(({ data }) => active && setRows(data || []));
    return () => { active = false; };
  }, [athleteId]);

  if (!rows?.length) return null;
  const list = occurrences(rows, new Date(Date.now() - 2 * 36e5), new Date(Date.now() + 60 * DAY));
  const o = (focus && list.find(x => x.id === focus || x.series_id === focus)) || list[0];
  if (!o) return null;
  if (!hero) {
    return (
      <section className="panel next-appt" aria-label="Prossimo appuntamento">
        <CalendarClock size={22} strokeWidth={1.5} aria-hidden="true" />
        <span className="appt-main">
          <span className="eyebrow">Prossimo appuntamento</span>
          <strong>{o.title}</strong>
          <small className="muted"><span className="num">{timeOf(o.start)}</span> · {when(o.start)} · {o.duration_min} min</small>
        </span>
      </section>
    );
  }
  const d = new Date(o.start);
  const rel = relDay(o.start);
  return (
    <section className="hf-card appt-hero" aria-label="Prossimo appuntamento">
      <div className="appt-hero-top">
        <span className="appt-hero-text">
          <span className="eyebrow">Prossimo appuntamento</span>
          <strong>{o.title}</strong>
          <small className="muted">{rel ? `${rel}, ` : ""}{when(o.start)} · <span className="num">{timeOf(o.start)}</span>{o.duration_min ? ` · ${o.duration_min} min` : ""}</small>
        </span>
        <span className="appt-hero-date" aria-hidden="true">
          <small>{d.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "")}</small>
          <span className="num">{d.getDate()}</span>
        </span>
      </div>
      {!readOnly && (
        <button type="button" className="btn ghost block appt-ask" onClick={() => setAsking(true)}>
          <CalendarClock size={18} strokeWidth={1.75} aria-hidden="true" />Chiedi di spostarlo o annullarlo
        </button>
      )}
      <RequestSheet open={asking} onClose={() => setAsking(false)} appt={o} athleteId={athleteId} />
    </section>
  );
}
