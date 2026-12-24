import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Megaphone, MessageCircle, Search } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import Chat from "./Chat.jsx";
import AthleteAside from "./AthleteAside.jsx";
import Conversations, { ConvoList, filterConversations, useConversations } from "./Conversations.jsx";

// Messaggi. Sul telefono: elenco, poi la chat a tutta pagina. Per il coach da computer e tablet (Nave 21/12)
// elenco e chat stanno insieme e si passa da un atleta all'altro con un clic; sul computer c'è anche il
// riquadro con i dati dell'atleta: ultimo check-in, peso, ultima seduta e note private (Nave 11/12).
export default function ChatRoute() {
  const { linkId } = useParams();
  const actor = useActor();
  const size = useDesk();
  if (size === "phone" || actor.role !== "professional") return linkId ? <Chat key={linkId} /> : <Conversations />;
  return <Messenger actor={actor} linkId={linkId} size={size} />;
}

function Messenger({ actor, linkId, size }) {
  const items = useConversations(actor, true);
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  const shown = filterConversations(items, { filter, query });
  const unread = (items || []).filter(c => c.unread > 0).length;
  // Sul computer niente pagina vuota: si apre da sola la prima chat già letta (quelle da leggere restano da leggere).
  const navigate = useNavigate();
  const first = !linkId && size === "desk" ? (items || []).find(c => !c.unread && c.person)?.id : null;
  useEffect(() => { if (first) navigate(`/messaggi/${first}`, { replace: true }); }, [first, navigate]);
  return (
    <div className={`messenger${linkId ? " chat-open" : ""}`}>
      <aside className="messenger-list" aria-label="Conversazioni">
        <div className="messenger-head">
          <h1>Messaggi</h1>
          <Link to="/comunicati" className="icon-btn" aria-label="Comunicato a tutti" title="Comunicato a tutti"><Megaphone size={19} strokeWidth={1.6} aria-hidden="true" /></Link>
        </div>
        <label className="search-pill">
          <Search size={16} strokeWidth={1.5} aria-hidden="true" />
          <input type="search" placeholder="Cerca un atleta" aria-label="Cerca un atleta" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="desk-tabs" role="group" aria-label="Quali conversazioni">
          <button type="button" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Tutte</button>
          <button type="button" aria-pressed={filter === "unread"} onClick={() => setFilter("unread")}>Da leggere{unread > 0 && <span className="num hot">{unread}</span>}</button>
        </div>
        <div className="messenger-scroll">
          {items === null && <p className="muted">Caricamento…</p>}
          {items && !shown.length && <p className="muted">{!items.length ? "Nessun atleta collegato." : query ? "Nessun atleta con questo nome." : "Nessun messaggio da leggere."}</p>}
          {shown.length > 0 && <ConvoList items={shown} actorId={actor.id} current={linkId} />}
        </div>
      </aside>
      <div className="messenger-chat">
        {linkId ? <Chat key={linkId} /> : (
          <div className="messenger-empty"><MessageCircle size={28} strokeWidth={1.4} aria-hidden="true" /><p>Scegli una conversazione dall'elenco.</p></div>
        )}
      </div>
      {linkId && size === "desk" && <AthleteAside key={linkId} linkId={linkId} professionalId={actor.id} readOnly={actor.assisting} />}
    </div>
  );
}
