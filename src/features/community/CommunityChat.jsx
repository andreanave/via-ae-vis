import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Send } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { newId } from "../../lib/trainingOutbox.js";
import Band from "../../ui/Band.jsx";
import { communityMembers, myCommunities, shownName } from "./communityApi.js";

const dayLabel = iso => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const time = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const byTime = (a, b) => a.created_at.localeCompare(b.created_at);

// Chat privata tra due atleti dello stesso studio (community con la chat accesa dal coach).
export default function CommunityChat() {
  const { otherId } = useParams();
  const [search] = useSearchParams();
  const actor = useActor();
  const readOnly = actor.assisting;
  const [studio, setStudio] = useState(undefined); // { studio_id, name, level } | null
  const [other, setOther] = useState(null);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useDraft(`community-chat.${otherId}`);
  const [error, setError] = useState("");
  const bottom = useRef(null);

  const markRead = async () => {
    if (readOnly) return;
    await supabase.from("community_messages").update({ read_at: new Date().toISOString() })
      .eq("sender_id", otherId).eq("recipient_id", actor.id).is("read_at", null);
    await supabase.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("recipient_id", actor.id).eq("link", `/community/chat/${otherId}`).is("read_at", null);
  };

  useEffect(() => {
    let active = true;
    (async () => {
      const list = await myCommunities();
      const { data: m } = await supabase.from("community_messages").select("*")
        .or(`and(sender_id.eq.${actor.id},recipient_id.eq.${otherId}),and(sender_id.eq.${otherId},recipient_id.eq.${actor.id})`)
        .order("created_at").limit(300);
      const wanted = search.get("studio") || m?.[m.length - 1]?.studio_id;
      const s = list.find(c => c.studio_id === wanted) || list.find(c => c.level === "chat") || null;
      const members = s ? await communityMembers(s.studio_id) : [];
      if (!active) return;
      setStudio(s);
      setOther(members.find(x => x.profile_id === otherId) || null);
      setMessages(m || []);
      markRead();
    })().catch(() => active && setStudio(null));
    const channel = supabase.channel(`community-chat-${otherId}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "community_messages", filter: `sender_id=eq.${otherId}` }, payload => {
        if (payload.new.recipient_id !== actor.id) return;
        setMessages(list => (list.some(x => x.id === payload.new.id) ? list : [...list, payload.new].sort(byTime)));
        markRead();
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [otherId, actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const log = bottom.current?.parentElement;
    if (log && log.scrollHeight > log.clientHeight) log.scrollTop = log.scrollHeight;
    else bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length]);

  const send = async e => {
    e?.preventDefault();
    const body = text.trim();
    if (!body || !studio) return;
    const row = { id: newId(), studio_id: studio.studio_id, sender_id: actor.id, recipient_id: otherId, body, created_at: new Date().toISOString(), pending: true };
    setMessages(list => [...list, row]); setText(""); setError("");
    const { pending, ...insert } = row; // eslint-disable-line no-unused-vars
    const { error: err } = await supabase.from("community_messages").insert(insert);
    if (err) {
      setMessages(list => list.filter(m => m.id !== row.id));
      setText(body);
      setError("Messaggio non inviato. La chat funziona solo se il coach l'ha accesa per entrambi.");
      return;
    }
    setMessages(list => list.map(m => (m.id === row.id ? { ...m, pending: false } : m)));
  };

  if (studio === undefined) return <p className="muted">Caricamento…</p>;
  const canWrite = !readOnly && studio?.level === "chat" && other?.level === "chat";
  let lastDay = "";
  return (
    <section className="chat hf-page chat-page">
      <Band flat back={{ to: "/community?vista=persone", label: "Community" }} eyebrow={studio ? `Community · ${studio.name}` : "Community"}
        title={other ? shownName(other) : "Conversazione"} />
      <div role="log" aria-live="polite" className="chat-log">
        {messages.length === 0 && <p className="muted">Nessun messaggio. Scrivi il primo.</p>}
        {messages.map(m => {
          const mine = m.sender_id === actor.id;
          const day = dayLabel(m.created_at);
          const showDay = day !== lastDay;
          lastDay = day;
          return (
            <div key={m.id} className="msg-wrap">
              {showDay && <span className="eyebrow chat-day">{day}</span>}
              <div className={`msg${mine ? " mine" : ""}${m.pending ? " pending" : ""}`}>
                {m.body}
                <span className="msg-meta num">{m.pending ? "Invio…" : time(m.created_at)}{mine && m.read_at ? " · letto" : ""}</span>
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}
      {!canWrite && !readOnly && (
        <div className="notice">Non puoi scrivere in questa chat: il coach ha spento la chat della community per te o per questa persona. <Link to="/community">Torna alla community</Link></div>
      )}
      {canWrite && (
        <form onSubmit={send} className="composer">
          <textarea className="input" aria-label="Scrivi un messaggio" placeholder="Scrivi un messaggio" rows={1} value={text}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(e); } }} />
          <button className="btn" type="submit" disabled={!text.trim()} aria-label="Invia"><Send size={20} strokeWidth={1.5} aria-hidden="true" /></button>
        </form>
      )}
    </section>
  );
}
