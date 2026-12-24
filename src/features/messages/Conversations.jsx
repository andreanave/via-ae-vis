import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Megaphone, UsersRound } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { MODULE_LABELS } from "../../lib/format.js";
import Avatar from "../../ui/Avatar.jsx";
import Band from "../../ui/Band.jsx";
import { myCommunities } from "../community/communityApi.js";
import { keepTogether } from "../../ui/text.js";

const when = iso => {
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  today.setDate(today.getDate() - 1);
  return d.toDateString() === today.toDateString() ? "ieri" : d.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
};

const isPro = actor => actor.role === "professional" || actor.isMaster;

// Conversazioni attive, dalla più recente. live: l'elenco resta a vista accanto alla chat (computer),
// quindi si aggiorna quando arriva o si legge un messaggio.
export function useConversations(actor, live = false) {
  const [items, setItems] = useState(null);
  const [version, setVersion] = useState(0);
  const isProfessional = isPro(actor);
  useEffect(() => {
    let active = true;
    (async () => {
      const mine = isProfessional ? "professional_id" : "athlete_id";
      const other = isProfessional ? "athlete:profiles!care_links_athlete_id_fkey(id, full_name)" : "professional:profiles!care_links_professional_id_fkey(id, full_name)";
      const { data: links } = await supabase.from("care_links").select(`id, modules, ${other}`).eq(mine, actor.id).eq("status", "active");
      const ids = (links || []).map(l => l.id);
      const { data: msgs } = ids.length
        ? await supabase.from("messages").select("care_link_id, sender_id, body, created_at, read_at, is_request, done_at").in("care_link_id", ids).order("created_at", { ascending: false }).limit(500)
        : { data: [] };
      const list = (links || []).map(l => {
        const person = l.athlete || l.professional;
        const own = (msgs || []).filter(m => m.care_link_id === l.id);
        return {
          id: l.id, person, modules: l.modules,
          // Un programmato non è ancora partito: non è l'ultimo messaggio.
          last: own.find(m => new Date(m.created_at) <= new Date()) || null,
          unread: own.filter(m => m.sender_id !== actor.id && !m.read_at).length,
          // Richieste del coach non ancora segnate «Fatto» (Nave 11/12): il coach vede chi non ha risposto.
          waiting: own.filter(m => m.is_request && !m.done_at && new Date(m.created_at) <= new Date()).length,
        };
      }).sort((a, b) => (b.last?.created_at || "").localeCompare(a.last?.created_at || "") || (a.person?.full_name || "").localeCompare(b.person?.full_name || ""));
      if (active) setItems(list);
    })().catch(() => active && setItems([]));
    return () => { active = false; };
  }, [actor.id, isProfessional, version]);

  useEffect(() => {
    if (!live) return undefined;
    let t;
    const soon = () => { clearTimeout(t); t = setTimeout(() => setVersion(v => v + 1), 600); };
    const channel = supabase.channel(`convos-${actor.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, soon).subscribe();
    return () => { clearTimeout(t); supabase.removeChannel(channel); };
  }, [actor.id, live]);
  return items;
}

export const filterConversations = (items, { filter, query }) => {
  const q = query.trim().toLowerCase();
  return (items || []).filter(c => (filter !== "unread" || c.unread > 0) && (!q || (c.person?.full_name || "").toLowerCase().includes(q)));
};

// Elenco delle chat: una per ogni collegamento attivo atleta-professionista.
export default function Conversations() {
  const actor = useActor();
  const items = useConversations(actor);
  const isProfessional = isPro(actor);
  // Coach: filtro «Da leggere» e ricerca per nome, per trovare subito chi aspetta risposta (revisione 5/12 sera).
  const [filter, setFilter] = useState("all");
  const [query, setQuery] = useState("");
  // Community dello studio (7/12): una riga in cima, se il coach l'ha accesa (per i coach dello studio sempre).
  const [community, setCommunity] = useState(null);
  useEffect(() => {
    let active = true;
    (async () => {
      const list = await myCommunities();
      if (!list.length) return;
      const { count } = await supabase.from("notifications").select("id", { count: "exact", head: true })
        .eq("recipient_id", actor.id).eq("kind", "community").is("read_at", null);
      if (active) setCommunity({ ...list[0], unread: count || 0 });
    })().catch(() => {});
    return () => { active = false; };
  }, [actor.id]);

  const unreadCount = (items || []).filter(c => c.unread > 0).length;
  const shown = filterConversations(items, { filter, query });

  return (
    <section className="hf-page">
      <Band eyebrow={items ? (items.length === 1 ? "1 conversazione" : `${items.length} conversazioni`) : "Chat"} title="Messaggi">
        {isProfessional && items?.length > 1 && (
          <div className="convo-tools">
          <div className="seg sm" role="tablist" aria-label="Quali conversazioni">
            <button type="button" role="tab" className="seg-btn" aria-selected={filter === "all"} onClick={() => setFilter("all")}>Tutte</button>
            <button type="button" role="tab" className="seg-btn" aria-selected={filter === "unread"} onClick={() => setFilter("unread")}>
              Da leggere{unreadCount ? ` · ${unreadCount}` : ""}</button>
          </div>
          <input type="search" className="input" placeholder="Cerca un atleta" aria-label="Cerca un atleta" value={query} onChange={e => setQuery(e.target.value)} />
        </div>
        )}
      </Band>
      <div className="hf-cards">
      <div className={isProfessional ? "convo-quick" : "convo-quick one"}>
      {community && (
        <Link to="/community" className="hf-card tomorrow-card community-entry">
          <span className="hf-head-icon" aria-hidden="true"><UsersRound size={16} strokeWidth={2} /></span>
          <span className="ios-label"><strong>Community{isProfessional ? "" : ` · ${community.name}`}</strong>
            <small>{community.level === "staff" ? "Il canale dello studio: pubblica per tutti gli iscritti" : community.level === "poster" ? "Il canale dello studio: pubblica e commenta" : "Il canale dello studio: novità, risultati e commenti"}</small></span>
          {community.unread > 0 && <span className="badge" aria-label={`${community.unread} novità`}>{community.unread}</span>}
          <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
        </Link>
      )}
      {isProfessional && !actor.isMaster && items?.length > 0 && (
        <Link to="/comunicati" className="hf-card tomorrow-card community-entry">
          <span className="hf-head-icon" aria-hidden="true"><Megaphone size={16} strokeWidth={2} /></span>
          <span className="ios-label"><strong>Comunicato</strong>
            <small>Un messaggio importante nella chat di ogni atleta, o solo di un gruppo</small></span>
          <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
        </Link>
      )}
      </div>
      {items === null && <p className="muted">Caricamento…</p>}
      {items?.length === 0 && <div className="notice">{isProfessional ? "Nessun atleta collegato." : "Nessun professionista collegato."}</div>}
      {items?.length > 0 && shown.length === 0 && (
        <p className="muted">{filter === "unread" && !query ? "Nessun messaggio da leggere." : "Nessun atleta con questo nome."}</p>
      )}
      {shown.length > 0 && (
        <ConvoList items={shown} actorId={actor.id} />
      )}
      </div>
    </section>
  );
}

// Riga: foto, nome e ora in alto; sotto, l'ultimo messaggio e quanti sono da leggere.
export function ConvoList({ items, actorId, current }) {
  return (
    <ul className="lines convos">
      {items.map(c => (
        <li key={c.id} className={`convo${c.unread ? " unread" : ""}`}>
          <Link to={`/messaggi/${c.id}`} className="cl" aria-current={current === c.id ? "page" : undefined}>
            <Avatar id={c.person?.id} name={c.person?.full_name} className="pc-avatar lg" />
            <span className="cl-main">
              <span className="cl-top"><span className="convo-name">{c.person?.full_name || "Senza nome"}</span>{c.last && <span className="num cl-time">{when(c.last.created_at)}</span>}</span>
              <span className="cl-sub">
                <span className="cl-last">{c.last ? `${c.last.sender_id === actorId ? "Tu: " : ""}${c.last.body}` : keepTogether(c.modules.map(m => MODULE_LABELS[m]).join(" · "))}</span>
                {c.unread > 0 && <span className="cl-badge num" aria-label={`${c.unread} da leggere`}>{c.unread}</span>}
              </span>
              {c.waiting > 0 && <span className="req-badge">{c.waiting === 1 ? "1 richiesta senza «Fatto»" : `${c.waiting} richieste senza «Fatto»`}</span>}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
