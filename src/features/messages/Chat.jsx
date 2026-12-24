import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowDown, ChevronDown, ChevronLeft, Copy, CornerUpLeft, ImagePlus, Megaphone, Pencil, Pin, PinOff, Search, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { callName } from "../../lib/format.js";
import Avatar from "../../ui/Avatar.jsx";
import { canDeleteMessage, canEditMessage, captionOf, reactionSummary, searchMessages } from "../../lib/chatTools.js";
import { previousPath, useBack } from "../../lib/backNav.js";
import { useDesk } from "../../ui/desk/useDesk.js";
import ToAnswer from "../coach/ToAnswer.jsx";
import AthleteSheet from "./AthleteSheet.jsx";
import useChat, { isFuture, mergeById } from "./useChat.js";
import Bubble, { HoverActions, RequestLine } from "./Bubble.jsx";
import MessageMenu from "./MessageMenu.jsx";
import Composer from "./Composer.jsx";
import ChatPosts from "./ChatPosts.jsx";
import { copyText } from "../community/PostCard.jsx";
import { dayPill, sameDay, stampLabel } from "./chatDates.js";
import "../../styles/comunicati-1112.css";

export { mergeById };
const gap = (a, b) => (new Date(b.created_at) - new Date(a.created_at)) / 60000;

// Gesti sulla riga di un messaggio: trascina a destra per rispondere, tieni premuto per il menu.
function useRowGestures({ onReply, onHold }) {
  const st = useRef(null);
  const last = useRef({ touch: false, fired: false });
  const set = (el, x) => { el.style.transform = x ? `translate3d(${x}px,0,0)` : ""; el.classList.toggle("armed", x >= 56); };
  const end = reply => {
    const s = st.current;
    st.current = null;
    if (!s) return;
    clearTimeout(s.timer);
    s.el.classList.remove("dragging");
    if (s.dx) last.current.fired = true; // lo scorrimento non deve anche aprire il menu
    if (reply && s.dx >= 56) { navigator.vibrate?.(8); onReply(); }
    set(s.el, 0);
  };
  return {
    press: { touch: () => last.current.touch, fired: () => last.current.fired },
    handlers: {
      onPointerDown: e => {
        last.current = { touch: e.pointerType !== "mouse", fired: false };
        if (e.pointerType === "mouse") return;
        const bubble = e.target.closest(".cv-bub");
        const s = { x: e.clientX, y: e.clientY, el: e.currentTarget, dx: 0, lock: null };
        if (bubble && onHold) s.timer = setTimeout(() => { last.current.fired = true; st.current = null; navigator.vibrate?.(10); onHold(bubble); }, 420);
        st.current = s;
      },
      onPointerMove: e => {
        const s = st.current;
        if (!s) return;
        const dx = e.clientX - s.x, dy = e.clientY - s.y;
        if (s.lock === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) { clearTimeout(s.timer); s.lock = onReply && Math.abs(dx) > Math.abs(dy) * 1.2 && dx > 0 ? "x" : "y"; }
        if (s.lock !== "x") return;
        s.dx = Math.max(0, Math.min(84, dx * 0.7));
        s.el.classList.add("dragging");
        set(s.el, s.dx);
      },
      onPointerUp: () => end(true),
      onPointerCancel: () => end(false),
    },
  };
}
function Row({ m, mine, onReply, onMenu, children }) {
  const { handlers, press } = useRowGestures({ onReply, onHold: onMenu });
  return (
    <div className={`cv-row${mine ? " mine" : ""}`} {...(onMenu ? handlers : {})}>
      {onReply && <span className="cv-swipe" aria-hidden="true"><CornerUpLeft size={16} strokeWidth={2} /></span>}
      {children(press)}
      {onMenu && !m.pending && <HoverActions onReply={onReply} onMenu={onMenu} />}
    </div>
  );
}

// Conversazione di un collegamento: chat e post, in tempo reale.
// embedded: dentro la scheda dell'atleta del coach (tablet e computer), senza intestazione propria. Sul telefono la
// chat è sempre a tutto schermo (Nave 24/12): dalla scheda si passa a /messaggi/ID e «Indietro» riporta alla scheda.
export default function Chat({ linkId: fixedLinkId, embedded = false }) {
  const params = useParams();
  const linkId = fixedLinkId || params.linkId;
  const [search] = useSearchParams();
  const focusId = search.get("m");
  const actor = useActor();
  const chat = useChat(linkId, actor);
  const { link, messages, byId, reactions, readOnly, setError } = chat;
  const [view, setView] = useState("chat"); // chat | post | note (note dell'atleta da rispondere, solo coach)
  const [composing, setComposing] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [editing, setEditing] = useState(null);
  const [openPost, setOpenPost] = useState(null);
  const [menu, setMenu] = useState(null); // { id, anchor, confirm }
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [remote, setRemote] = useState({ q: "", rows: [] });
  const [pinsOpen, setPinsOpen] = useState(false);
  const [dropping, setDropping] = useState(false);
  const dropRef = useRef(null);
  const [toAnswer, setToAnswer] = useState(0);
  const [infoOpen, setInfoOpen] = useState(false);
  const size = useDesk();
  // Il coach arriva qui dalla scheda, dall'agenda o dalla prima pagina: torna da dove è venuto.
  const upToList = useBack("/messaggi"), upToOrigin = useBack("/messaggi", true);
  const goBack = e => (link?.professional_id === actor.id && !/^\/messaggi\/./.test(previousPath() || "") ? upToOrigin : upToList)(e);

  // Pagina chat a tutta altezza: scorre solo l'elenco dei messaggi (Nave 12/12, da PC scorreva tutta la pagina).
  // Su iPhone, chiusa la tastiera, la pagina torna in cima invece di restare spostata (src/lib/keyboard.js).
  useEffect(() => {
    if (embedded) return undefined;
    document.documentElement.classList.add("page-locked");
    return () => document.documentElement.classList.remove("page-locked");
  }, [embedded]);

  // Commenti del report arrivati in chat: settimana e atleta per aprire il filo giusto (Nave 19/12).
  const [reportRefs, setReportRefs] = useState({});
  const reportIds = [...new Set(messages.map(m => m.checkin_comment_id).filter(Boolean))].sort().join(",");
  useEffect(() => {
    const missing = reportIds ? reportIds.split(",").filter(id => !reportRefs[id]) : [];
    if (!missing.length) return undefined;
    let active = true;
    supabase.from("checkin_comments").select("id, field_key, week_end, athlete_id").in("id", missing)
      .then(({ data }) => {
        if (!active || !data) return;
        setReportRefs(cur => ({ ...cur, ...Object.fromEntries(data.map(c => [c.id, { week: c.week_end, athlete: c.athlete_id, key: c.field_key || "" }])) }));
      });
    return () => { active = false; };
  }, [reportIds]); // eslint-disable-line react-hooks/exhaustive-deps
  const reportLink = r => r && (actor.id === r.athlete ? `/settimanale?settimana=${r.week}` : `/atleti/${r.athlete}?sezione=report&settimana=${r.week}${r.key ? `&voce=${r.key}` : ""}`);

  // ---- Chi sta dove: i post e le loro risposte nella vista Post, il resto nella chat.
  const inPosts = m => m.kind === "post" || byId[m.reply_to]?.kind === "post";
  const talk = messages.filter(m => !inPosts(m) && (m.pending || !chat.since || m.created_at >= chat.since));
  const sent = talk.filter(m => m.pending || !isFuture(m));
  const scheduled = talk.filter(m => !m.pending && isFuture(m));
  const repliesOf = id => messages.filter(m => m.reply_to === id && !m.deleted_at && (m.pending || !isFuture(m)));
  const posts = messages.filter(m => m.kind === "post" && (!isFuture(m) || m.sender_id === actor.id || m.pending) && (!m.deleted_at || repliesOf(m.id).length))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const unreadIn = p => [p, ...repliesOf(p.id)].some(m => m.sender_id !== actor.id && !m.read_at && !isFuture(m));
  const unreadPosts = posts.filter(unreadIn).length;
  const pinned = Object.values(byId).filter(m => m.pinned_at && !inPosts(m) && !isFuture(m)).sort((a, b) => b.pinned_at.localeCompare(a.pinned_at));

  // ---- Lettura e scorrimento
  const log = useRef(null);
  const atBottom = useRef(true);
  const [far, setFar] = useState(false); // lontano dal fondo: compare il pulsante per tornarci
  const [fresh, setFresh] = useState(0); // messaggi arrivati mentre leggevo più su
  const [divider, setDivider] = useState(null); // { id, n }: «3 messaggi nuovi», fermo finché la chat è aperta
  const edges = useRef({ first: null, last: null, height: 0 });
  const jumping = useRef(false);
  const started = useRef(false);
  const toBottom = smooth => {
    const el = log.current;
    if (!el) return;
    // Da molto lontano ci va subito: scorrere centinaia di messaggi richiederebbe secondi.
    const near = el.scrollHeight - el.scrollTop < el.clientHeight * 4;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth && near ? "smooth" : "auto" });
  };
  useEffect(() => { if (chat.loaded) chat.markRead(view === "chat" ? talk : view === "post" ? messages.filter(inPosts) : []); }); // si ferma da sola: segna solo i non letti
  useLayoutEffect(() => {
    const el = log.current;
    if (!el || view !== "chat" || !chat.loaded) return;
    const first = sent[0]?.id, last = sent[sent.length - 1], was = edges.current;
    if (!started.current) {
      // Prima apertura: dal primo messaggio non letto, altrimenti in fondo.
      started.current = true;
      const unread = sent.filter(m => m.sender_id !== actor.id && !m.read_at && !m.deleted_at);
      if (unread.length) setDivider({ id: unread[0].id, n: unread.length });
      if (!focusId) el.scrollTop = el.scrollHeight;
    } else if (first !== was.first && last?.id === was.last && el.scrollHeight > was.height) {
      if (!jumping.current) el.scrollTop += el.scrollHeight - was.height; // messaggi più vecchi in cima: resto dove stavo leggendo
    } else if (last && last.id !== was.last) {
      if (last.sender_id === actor.id || atBottom.current) toBottom(false);
      else setFresh(n => n + 1);
    } else if (atBottom.current && !jumping.current) toBottom(false);
    edges.current = { first, last: last?.id, height: el.scrollHeight };
  });
  // Aperta sul separatore dei non letti, se sono più di una schermata.
  useLayoutEffect(() => {
    if (!divider || focusId) return;
    const el = document.getElementById("cv-new"), box = log.current;
    if (el && box && box.scrollHeight - el.offsetTop > box.clientHeight) { box.scrollTop = el.offsetTop - box.offsetTop - 12; onScroll(); }
  }, [divider]); // eslint-disable-line react-hooks/exhaustive-deps
  // Tornando dalla vista Post la chat riparte dal fondo; la tastiera che si apre non nasconde l'ultimo messaggio.
  useEffect(() => {
    const el = log.current;
    if (!el || view !== "chat") return undefined;
    if (started.current && !jumping.current) { toBottom(false); atBottom.current = true; }
    const watch = new ResizeObserver(() => { if (atBottom.current) toBottom(false); });
    watch.observe(el);
    return () => watch.disconnect();
  }, [view, link === undefined]); // eslint-disable-line react-hooks/exhaustive-deps
  const olderBusy = useRef(false);
  const [olderSpin, setOlderSpin] = useState(false);
  const older = async to => {
    if (olderBusy.current) return;
    olderBusy.current = true; setOlderSpin(true);
    await chat.loadOlder(to);
    olderBusy.current = false; setOlderSpin(false);
  };
  const onScroll = () => {
    const el = log.current;
    if (!el) return;
    const left = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottom.current = left < 60;
    setFar(left > 400);
    if (left < 60) setFresh(0);
    if (el.scrollTop < 240 && chat.hasOlder && started.current && !jumping.current) older();
  };

  // ---- Vai a un messaggio: apre la vista giusta e, se è vecchio, carica fino a lì.
  const goTo = async m => {
    jumping.current = true;
    const parent = m.reply_to ? byId[m.reply_to] || await chat.fetchOne(m.reply_to) : null;
    const post = m.kind === "post" ? m : parent?.kind === "post" ? parent : null;
    if (post) {
      if (!messages.some(x => x.id === post.id)) await chat.loadPost(post.id);
      setOpenPost(post.id); setView("post");
    } else {
      setView("chat");
      if (chat.since && m.created_at < chat.since) await older(m.created_at);
    }
    setTimeout(() => {
      const el = document.getElementById(`msg-${m.id}`);
      el?.scrollIntoView({ block: "center" });
      el?.classList.remove("flash"); void el?.offsetWidth; el?.classList.add("flash");
      onScroll();
      jumping.current = false;
    }, 90);
  };
  // Dalla notifica (?m=id).
  const focused = useRef(null);
  useEffect(() => {
    if (!focusId || focused.current === focusId || !chat.loaded) return;
    focused.current = focusId;
    (async () => {
      const m = byId[focusId] || await chat.fetchOne(focusId);
      if (m) goTo(m); else toBottom(false);
    })();
  }, [focusId, chat.loaded]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ricerca: subito tra i messaggi caricati, poco dopo in tutta la conversazione.
  useEffect(() => {
    const q = query.trim();
    if (!searchOpen || q.length < 2) return undefined;
    let active = true;
    const t = setTimeout(() => chat.searchAll(q).then(rows => active && setRemote({ q, rows })).catch(() => {}), 350);
    return () => { active = false; clearTimeout(t); };
  }, [query, searchOpen]); // eslint-disable-line react-hooks/exhaustive-deps
  const found = useMemo(() => (searchOpen
    ? searchMessages(mergeById(remote.q === query.trim() ? remote.rows : [], messages).filter(m => !m.deleted_at && (m.pending || !isFuture(m) || m.sender_id === actor.id)), query)
    : []), [searchOpen, remote, messages, query, actor.id]);

  if (link === undefined) return <p className="muted">Caricamento…</p>;
  if (link === null) return <div className="notice">Conversazione non trovata. <Link to="/messaggi">Torna ai messaggi</Link></div>;
  const other = actor.id === link.athlete_id ? link.professional : link.athlete;
  const closed = link.status !== "active";
  const canWrite = !readOnly && !closed;
  const iAmCoach = actor.id === link.professional_id;
  const athleteName = callName(link.athlete?.full_name, link.athlete?.nickname);
  const fullName = id => (id === link.athlete_id ? link.athlete : link.professional)?.full_name || "";
  const name = id => (id === actor.id ? "Tu" : other?.full_name || "");

  const openMenu = (m, anchor) => { if (!readOnly && !m.pending && !m.deleted_at) setMenu({ id: m.id, anchor }); };
  const startReply = m => { setEditing(null); setReplyTo(m); };
  const startEdit = m => { setReplyTo(null); setEditing(m); };
  const menuItems = m => {
    if (menu.confirm) {
      return [
        { label: "Elimina per tutti", hint: "Non si recupera. Se usate il gruppo Telegram, la copia nel gruppo resta.", icon: Trash2, danger: true, onSelect: () => chat.remove(m) },
        { label: "Annulla", icon: X, onSelect: () => {} },
      ];
    }
    const future = isFuture(m);
    const text = m.audio_path ? "" : captionOf(m);
    return [
      !future && canWrite && { label: "Rispondi", icon: CornerUpLeft, onSelect: () => startReply(m) },
      text && { label: "Copia il testo", icon: Copy, onSelect: () => copyText(text) },
      !future && (m.pinned_at ? { label: "Togli dai fissati", icon: PinOff, onSelect: () => chat.pin(m, false) } : { label: "Fissa in alto", icon: Pin, onSelect: () => chat.pin(m, true) }),
      canWrite && canEditMessage(m, actor.id) && { label: "Modifica", icon: Pencil, onSelect: () => startEdit(m) },
      future && m.sender_id === actor.id && { label: "Annulla l'invio", icon: Trash2, danger: true, onSelect: () => chat.cancel(m) },
      !future && canWrite && canDeleteMessage(m, actor.id) && { label: "Elimina", icon: Trash2, danger: true, keepOpen: true, onSelect: () => setMenu(cur => ({ ...cur, confirm: true })) },
    ].filter(Boolean);
  };
  const menuFor = menu && byId[menu.id];

  const bubbleRow = (m, join) => {
    const mine = m.sender_id === actor.id;
    const canAct = !readOnly && !m.pending && !m.deleted_at;
    const reply = canAct && canWrite && !isFuture(m) ? () => startReply(m) : undefined;
    const quoted = m.reply_to ? byId[m.reply_to] : null;
    return (
      <Row m={m} mine={mine} onReply={reply} onMenu={canAct ? el => openMenu(m, el) : undefined}>
        {press => (
          <Bubble m={m} mine={mine} who={name(m.sender_id)} join={join} quoted={quoted} quotedWho={quoted && name(quoted.sender_id)}
            reactions={reactionSummary(reactions, m.id, actor.id)} reportTo={reportLink(reportRefs[m.checkin_comment_id])} press={press}
            canAct={canAct} onMenu={el => openMenu(m, el)} onQuote={goTo} onReact={e => chat.react(m, e)} />
        )}
      </Row>
    );
  };
  const searchButton = cls => (
    <button type="button" className={`${cls}${searchOpen ? " on" : ""}`} aria-expanded={searchOpen} aria-label={searchOpen ? "Chiudi la ricerca" : "Cerca nella conversazione"}
      onClick={() => { setSearchOpen(!searchOpen); setQuery(""); }}>
      {searchOpen ? <X size={21} strokeWidth={1.9} aria-hidden="true" /> : <Search size={21} strokeWidth={1.9} aria-hidden="true" />}
    </button>
  );
  const drag = canWrite && view === "chat" ? {
    onDragOver: e => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); setDropping(true); } },
    onDragLeave: e => { if (!e.currentTarget.contains(e.relatedTarget)) setDropping(false); },
    onDrop: e => { if (e.dataTransfer.files.length) { e.preventDefault(); dropRef.current?.([...e.dataTransfer.files]); } setDropping(false); },
  } : {};
  const who = (
    <>
      <Avatar id={other?.id} name={other?.full_name} className="chat-head-avatar" />
      <h1 className="chat-head-name"><span>{other?.full_name || "Conversazione"}</span>
        <small className={chat.typing ? "typing" : ""}>{chat.typing ? "sta scrivendo…" : iAmCoach ? (size === "desk" ? "Atleta" : <>Dati e scheda<ChevronDown size={13} strokeWidth={2.25} aria-hidden="true" /></>) : actor.id === link.athlete_id ? "Il tuo coach" : ""}</small></h1>
    </>
  );

  return (
    <section className={`chat chat-v3${embedded ? " chat-embedded" : " hf-page chat-page"}`} {...drag}>
      <div className="chat-top">
        {!embedded && (
          <header className="chat-head chat-head-v4">
            <Link to="/messaggi" className="chat-head-btn chat-head-back" onClick={goBack} aria-label="Indietro"><ChevronLeft size={24} strokeWidth={2} aria-hidden="true" /></Link>
            {!iAmCoach ? <div className="chat-head-who">{who}</div>
              : size === "desk" ? <Link to={`/atleti/${link.athlete_id}`} className="chat-head-who" aria-label={`Apri la scheda di ${other?.full_name || "questo atleta"}`}>{who}</Link>
                : <button type="button" className="chat-head-who" aria-haspopup="dialog" aria-label={`Dati e scheda di ${other?.full_name || "questo atleta"}`} onClick={() => setInfoOpen(true)}>{who}</button>}
            {searchButton("chat-head-btn chat-head-search")}
          </header>
        )}
        <div className="chat-bar">
          <div role="tablist" className="cv-tabs chat-tabs" aria-label="Vista della conversazione">
            <button type="button" role="tab" aria-selected={view === "chat"} onClick={() => setView("chat")}>Chat</button>
            <button type="button" role="tab" aria-selected={view === "post"} onClick={() => setView("post")}>
              Post{posts.length ? <span className="num">{posts.length}{chat.morePosts ? "+" : ""}</span> : null}{unreadPosts ? <i className="dot-new" role="img" aria-label={`${unreadPosts} con novità`} /> : null}
            </button>
            {iAmCoach && (
              <button type="button" role="tab" aria-selected={view === "note"} onClick={() => setView("note")}>
                Da rispondere{toAnswer > 0 && <span className="cv-tab-n num">{toAnswer > 99 ? "99+" : toAnswer}</span>}
              </button>
            )}
          </div>
          {embedded && chat.typing && <span className="cv-typing" role="status">sta scrivendo…</span>}
          {embedded && searchButton("chat-head-btn")}
        </div>
      </div>
      {/* Ricerca nella conversazione (Nave 11/12): messaggi e post, tocca un risultato per andarci. */}
      {searchOpen && (
        <div className="chat-search">
          <input className="input ios-search-input" type="search" autoFocus aria-label="Cerca nella conversazione" placeholder="Cerca nei messaggi e nei post"
            value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Escape") { setSearchOpen(false); setQuery(""); } }} />
          {query.trim().length >= 2 && (
            found.length ? (
              <ul className="chat-found" aria-label={`${found.length} risultati`}>
                {found.slice(0, 60).map(({ m, before, match, after }) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => { setSearchOpen(false); setQuery(""); goTo(m); }}>
                      <small className="muted">{name(m.sender_id)} · {stampLabel(m.created_at)}{m.kind === "post" ? " · post" : ""}</small>
                      <span>{before}<mark>{match}</mark>{after}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted chat-found-none">{remote.q === query.trim() ? `Nessun messaggio con «${query.trim()}».` : "Cerco…"}</p>
          )}
        </div>
      )}

      {view === "post" && (
        <ChatPosts chat={chat} posts={posts} repliesOf={repliesOf} openPost={openPost} name={name} fullName={fullName} canWrite={canWrite} actorId={actor.id}
          composing={composing} setComposing={setComposing} />
      )}

      {/* Quello che l'atleta ha scritto su pasti, serie e sedute: stava in un riquadro sopra la chat (Nave 24/12). */}
      {iAmCoach && (
        <div className="cv-notes" hidden={view !== "note"}>
          <ToAnswer athleteId={link.athlete_id} professionalId={link.professional_id} chatLinkId={canWrite ? linkId : null} readOnly={readOnly} active={view === "note"} onCount={setToAnswer} onSent={() => setView("chat")} />
        </div>
      )}

      {view === "chat" && (
        <>
          {pinned.length > 0 && (
            <aside className="cv-pins" aria-label="Messaggi fissati">
              {(pinsOpen ? pinned : pinned.slice(0, 1)).map(m => (
                <button key={m.id} type="button" className="cv-pin" onClick={() => goTo(m)}>
                  {m.kind === "announcement" ? <Megaphone size={15} strokeWidth={1.75} aria-label="Comunicato" /> : <Pin size={15} strokeWidth={1.75} aria-hidden="true" />}<span>{m.body}</span>
                </button>
              ))}
              {pinned.length > 1 && (
                <button type="button" className="cv-pins-more" aria-expanded={pinsOpen} aria-label={pinsOpen ? "Mostra solo l'ultimo fissato" : `Mostra tutti i ${pinned.length} fissati`} onClick={() => setPinsOpen(!pinsOpen)}>
                  {!pinsOpen && <span className="num">{pinned.length}</span>}<ChevronDown size={18} strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </aside>
          )}
          <div className="cv-stage">
            <div role="log" aria-live="polite" className="chat-log" ref={log} onScroll={onScroll}>
              {chat.hasOlder && <button type="button" className="cv-older" disabled={olderSpin} onClick={() => older()}>{olderSpin ? "Carico…" : "Messaggi precedenti"}</button>}
              {chat.loaded && sent.length === 0 && scheduled.length === 0 && (
                <div className="cv-empty"><strong>Ancora nessun messaggio</strong><p>{canWrite ? `Scrivi il primo a ${other?.full_name || "questa persona"}: testo, foto o un vocale.` : "Qui compariranno i messaggi."}</p></div>
              )}
              {sent.map((m, i) => {
                const prev = sent[i - 1], next = sent[i + 1];
                const stamp = !prev || !sameDay(prev.created_at, m.created_at);
                const isNew = divider?.id === m.id;
                // I messaggi vicini della stessa persona formano un gruppo.
                const joinPrev = prev && !stamp && !isNew && prev.sender_id === m.sender_id && gap(prev, m) <= 10;
                const joinNext = next && next.sender_id === m.sender_id && sameDay(next.created_at, m.created_at) && gap(m, next) <= 10;
                const mine = m.sender_id === actor.id;
                return (
                  <div key={m.id} className={`cv-msg${mine ? " mine" : ""}${joinPrev ? "" : " start"}`}>
                    {stamp && <span className="chat-day">{dayPill(m.created_at)}</span>}
                    {isNew && <span className="cv-new" id="cv-new">{divider.n === 1 ? "1 messaggio nuovo" : `${divider.n} messaggi nuovi`}</span>}
                    {bubbleRow(m, `${joinPrev ? "jp" : ""}${joinNext ? " jn" : ""}`)}
                    {m.is_request && !m.deleted_at && <RequestLine m={m} canMark={!mine && !readOnly} disabled={closed} onDone={() => chat.markDone(m)} />}
                    {m.queued && <span className="cv-status">In coda, parte con la rete</span>}
                  </div>
                );
              })}
              {scheduled.length > 0 && <span className="chat-day">Programmati</span>}
              {scheduled.map(m => <div key={m.id} className={`cv-msg start${m.sender_id === actor.id ? " mine" : ""}`}>{bubbleRow(m, "")}</div>)}
            </div>
            {(far || fresh > 0) && (
              <button type="button" className="cv-down" onClick={() => { setFresh(0); toBottom(true); }} aria-label={fresh ? `${fresh} messaggi nuovi, vai in fondo` : "Vai in fondo"}>
                {fresh > 0 && <span className="num">{fresh}</span>}<ArrowDown size={20} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        </>
      )}
      {chat.error && !composing && <div className="notice error" role="alert">{chat.error}</div>}
      {closed && <div className="notice">Il collegamento è chiuso: puoi leggere i messaggi ma non scriverne di nuovi.</div>}
      {view === "chat" && canWrite && (
        <Composer linkId={linkId} iAmCoach={iAmCoach} athleteName={athleteName} dropRef={dropRef}
          replyTo={replyTo} replyName={replyTo && (replyTo.sender_id === actor.id ? "te" : name(replyTo.sender_id))} onClearReply={() => setReplyTo(null)}
          editing={editing} onEditDone={() => setEditing(null)} onEdit={chat.edit} onTyping={chat.sendTyping} onError={setError}
          onSend={async payload => { const r = replyTo; setReplyTo(null); const ok = await chat.send({ ...payload, replyTo: r?.id || null }); if (!ok && r) setReplyTo(cur => cur || r); return ok; }}
          onVoice={voice => { const r = replyTo; setReplyTo(null); return chat.sendVoice(voice, r?.id || null); }}
          onNewPost={() => { setView("post"); setComposing(true); }} />
      )}
      {dropping && <div className="cv-drop" aria-hidden="true"><ImagePlus size={28} strokeWidth={1.5} />Lascia qui le foto</div>}
      {menuFor && (
        <MessageMenu anchor={menu.anchor} mine={menuFor.sender_id === actor.id} items={menuItems(menuFor)} onClose={() => setMenu(null)}
          reactions={canWrite && !isFuture(menuFor) && !menu.confirm} myEmoji={reactions.find(r => r.message_id === menuFor.id && r.profile_id === actor.id)?.emoji} onReact={e => chat.react(menuFor, e)} />
      )}
      {iAmCoach && !embedded && <AthleteSheet open={infoOpen} onClose={() => setInfoOpen(false)} link={link} linkId={linkId} name={link.athlete?.full_name} readOnly={readOnly} />}
    </section>
  );
}
