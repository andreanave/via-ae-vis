import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Quote, Send } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { newId } from "../../lib/trainingOutbox.js";
import { dataQuote } from "../../lib/announcements.js";
import Sheet from "../../ui/Sheet.jsx";

// «Rispondi in chat» partendo da un dato del report o della seduta (Nave 11/12): il messaggio arriva nella chat
// privata con il valore già citato sopra, così l'atleta sa di cosa si parla.
// about: { label, value, source: "report" | "seduta", day? }
export default function ReplyAboutSheet({ about, onClose, athleteId, professionalId }) {
  const [link, setLink] = useState(null);
  const [text, setText] = useState("");
  const [state, setState] = useState("");
  useEffect(() => {
    if (!about) return;
    setText(""); setState("");
    supabase.from("care_links").select("id").eq("athlete_id", athleteId).eq("professional_id", professionalId).eq("status", "active")
      .maybeSingle().then(({ data }) => setLink(data?.id || null));
  }, [about, athleteId, professionalId]);

  const send = async e => {
    e.preventDefault();
    if (!text.trim() || !link) return;
    setState("sending");
    const { error } = await supabase.from("messages").insert({
      id: newId(), care_link_id: link, sender_id: professionalId, body: text.trim(), context: dataQuote(about),
    });
    setState(error ? "error" : "sent");
  };

  return (
    <Sheet open={Boolean(about)} onClose={onClose} title="Rispondi in chat">
      {about && (
        <form className="ios-form" onSubmit={send}>
          <p className="reply-about-quote"><Quote size={14} strokeWidth={2} aria-hidden="true" /><span><strong>{about.label}</strong>{about.value ? `: ${about.value}` : ""}</span></p>
          {state !== "sent" ? (
            <>
              <label htmlFor="reply-about" className="sr-only">Messaggio</label>
              <textarea id="reply-about" className="ios-area big" rows={4} autoFocus maxLength={4000} placeholder="Scrivi all'atleta…"
                value={text} onChange={e => setText(e.target.value)} />
              {state === "error" && <div className="notice error" role="alert">Non riesco a mandarlo. Riprova.</div>}
              <div className="sheet-cta">
                <button type="submit" className="btn block" disabled={!text.trim() || !link || state === "sending"}>
                  <Send size={16} strokeWidth={2} aria-hidden="true" />{state === "sending" ? "Invio…" : "Manda in chat"}
                </button>
              </div>
            </>
          ) : (
            <div className="notice" role="status">
              Mandato. <Link to={`/messaggi/${link}`}>Apri la chat</Link>
            </div>
          )}
        </form>
      )}
    </Sheet>
  );
}
