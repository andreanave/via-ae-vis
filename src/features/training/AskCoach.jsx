import { useEffect, useState } from "react";
import { Check, MessageSquarePlus, Send, Video } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { newId } from "../../lib/trainingOutbox.js";
import Sheet from "../../ui/Sheet.jsx";
import { useDraft } from "../../lib/useDraft.js";

// "Chiedi un parere" dall'esercizio (vocale 4/12): un post nella chat con esercizio, seduta e serie già scritti,
// così il coach sa subito di cosa si parla. Il video si manda su Telegram, se il coach ha dato il link.
export default function AskCoach({ athleteId, ex, workout, setsText }) {
  const [open, setOpen] = useState(false);
  const [body, setBody] = useDraft(`ask.${ex?.id || "x"}`);
  const [state, setState] = useState("idle"); // idle | sending | sent | error
  const [link, setLink] = useState(null);

  const start = async () => {
    setOpen(true); setState("idle");
    if (link) return;
    const { data } = await supabase.from("care_links").select("id, telegram_url").eq("athlete_id", athleteId)
      .eq("status", "active").contains("modules", ["training"]).limit(1).maybeSingle();
    setLink(data || false);
  };
  const send = async e => {
    e.preventDefault();
    if (!link || !body.trim()) return;
    setState("sending");
    const context = { type: "exercise", exercise: ex.name, session: workout.session_name || "", day: workout.performed_on, sets: setsText || "" };
    const { error } = await supabase.from("messages").insert({ id: newId(), care_link_id: link.id, sender_id: athleteId, body: body.trim(), kind: "post", context });
    setState(error ? "error" : "sent");
    if (!error) setBody("");
  };

  return (
    <>
      <button type="button" className="set-note-btn ex-note-btn" onClick={start}>
        <MessageSquarePlus size={14} strokeWidth={1.5} aria-hidden="true" />Chiedi un parere al coach
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title={`Parere su ${ex.name}`}>
        {link === false && <p className="notice">Non trovo il tuo coach dell'allenamento: scrivigli dalla chat.</p>}
        {state === "sent" ? (
          <div className="stack" style={{ gap: "0.75rem" }}>
            <p style={{ margin: 0 }}>Post inviato: il coach lo trova in Chat › Post, con esercizio e serie di oggi.</p>
            {link?.telegram_url && <a className="btn ghost" href={link.telegram_url} target="_blank" rel="noreferrer">Manda il video su Telegram</a>}
            <button type="button" className="btn" onClick={() => setOpen(false)}>Torna alla seduta</button>
          </div>
        ) : (
          <form className="stack" style={{ gap: "0.75rem" }} onSubmit={send}>
            <div className="post-context"><span><strong>{ex.name}</strong><small className="muted">{workout.session_name}</small>{setsText && <span className="num post-sets">{setsText}</span>}</span></div>
            <label htmlFor={`ask-${ex.id}`} className="sr-only">Domanda per il coach</label>
            <textarea id={`ask-${ex.id}`} className="input" rows={3} placeholder="Cosa vuoi chiedere? Es. la tecnica dell'ultima serie, un fastidio, il carico"
              value={body} onChange={e => setBody(e.target.value)} style={{ width: "100%", padding: "0.75rem" }} />
            {state === "error" && <p className="error" role="alert">Non inviato: serve la rete. Riprova tra poco.</p>}
            <button type="submit" className="btn lg block" disabled={!link || !body.trim() || state === "sending"}>
              <Send size={18} strokeWidth={1.5} aria-hidden="true" />{state === "sending" ? "Invio…" : "Pubblica nella chat"}
            </button>
            {link?.telegram_url && <p className="muted hint" style={{ margin: 0 }}>Il video lo mandi su Telegram dopo aver pubblicato.</p>}
          </form>
        )}
      </Sheet>
    </>
  );
}

// "Ho mandato il video" (Consegna 2/12, conferma manuale del caricamento): un post con context.type = video,
// così il coach vede il badge video sull'atleta e sa esercizio, seduta e serie senza cercarlo su Telegram.
export function VideoSent({ athleteId, ex, workout, setsText }) {
  const [state, setState] = useState("idle"); // idle | sending | sent | error
  // Il gruppo Telegram dell'atleta (Nave 10/12: per ora i video passano da lì): il link lo scrive il coach nella scheda atleta.
  const [group, setGroup] = useState(null);
  // Già segnalato dal bot (video mandato nel gruppo) o da qui in precedenza: niente secondo post. Si ricontrolla tornando da Telegram.
  useEffect(() => {
    let active = true;
    const check = () => document.visibilityState === "visible" && supabase.from("messages").select("id").eq("sender_id", athleteId).eq("kind", "post")
      .contains("context", { type: "video", exercise: ex.name, day: workout.performed_on }).limit(1)
      .then(({ data }) => { if (active && data?.length) setState("sent"); }, () => {});
    check();
    document.addEventListener("visibilitychange", check);
    return () => { active = false; document.removeEventListener("visibilitychange", check); };
  }, [athleteId, ex.name, workout.performed_on]);
  useEffect(() => {
    supabase.from("care_links").select("telegram_url").eq("athlete_id", athleteId).eq("status", "active")
      .contains("modules", ["training"]).limit(1).maybeSingle().then(({ data }) => setGroup(data?.telegram_url || null));
  }, [athleteId]);
  const send = async () => {
    setState("sending");
    const { data: link } = await supabase.from("care_links").select("id").eq("athlete_id", athleteId)
      .eq("status", "active").contains("modules", ["training"]).limit(1).maybeSingle();
    if (!link) { setState("error"); return; }
    const context = { type: "video", exercise: ex.name, session: workout.session_name || "", day: workout.performed_on, sets: setsText || "" };
    const { error } = await supabase.from("messages").insert({
      id: newId(), care_link_id: link.id, sender_id: athleteId, kind: "post", context,
      body: `Ho mandato su Telegram il video di ${ex.name}.`,
    });
    setState(error ? "error" : "sent");
  };
  const open = group && (
    <a className="set-note-btn ex-note-btn" href={group} target="_blank" rel="noreferrer"><Send size={14} strokeWidth={1.5} aria-hidden="true" />Apri il gruppo Telegram</a>
  );
  if (state === "sent") return <>{open}<span className="set-note-btn ex-note-btn" role="status"><Check size={14} strokeWidth={1.75} aria-hidden="true" />Video segnalato al coach</span></>;
  return (
    <>
      {open}
      <button type="button" className="set-note-btn ex-note-btn" onClick={send} disabled={state === "sending"}>
        <Video size={14} strokeWidth={1.5} aria-hidden="true" />{state === "error" ? "Non inviato, riprova" : "Ho mandato il video"}
      </button>
    </>
  );
}
