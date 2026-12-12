import { useEffect, useRef, useState } from "react";
import { useDraft } from "../../lib/useDraft.js";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowUp, ChevronLeft, Clock, CornerUpLeft, Dumbbell, MessagesSquare, Pin, PinOff, Plus, Send, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { newId } from "../../lib/trainingOutbox.js";
import Menu from "../../ui/Menu.jsx";
import { initials } from "../../lib/format.js";
import { useBack } from "../../lib/backNav.js";

const dayLabel = iso => new Date(iso).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const time = iso => new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
const when = iso => new Date(iso).toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const isFuture = m => new Date(m.created_at).getTime() > Date.now();
const byTime = (a, b) => a.created_at.localeCompare(b.created_at);
const PAGE = 300;
// Unisce due elenchi per id (l'ultimo vince), in ordine di tempo e poi di id: nessun messaggio doppio.
export const mergeById = (a, b) => {
  const map = new Map();
  for (const m of [...a, ...b]) map.set(m.id, { ...map.get(m.id), ...m });
  return [...map.values()].sort((x, y) => x.created_at.localeCompare(y.created_at) || String(x.id).localeCompare(String(y.id)));
};
const gap = (a, b) => (new Date(b.created_at) - new Date(a.created_at)) / 60000;
// Data e ora tra i messaggi: «Oggi 14:41», «Ieri 18:57», «lun 7 dic 14:41».
function stampLabel(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
  const day = days === 0 ? "Oggi" : days === 1 ? "Ieri" : d.toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short", ...(days > 300 ? { year: "numeric" } : {}) }).replace(/\./g, "");
  return `${day} ${time(iso)}`;
}
// Valore per <input type="datetime-local"> nell'ora locale.
const localInput = d => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const tomorrowAt8 = () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); return localInput(d); };

// Conversazione di un collegamento: messaggi in tempo reale, segnati come letti all'apertura.
// embedded: dentro la scheda dell'atleta del coach, senza intestazione propria.
export default function Chat({ linkId: fixedLinkId, embedded = false }) {
  const params = useParams();
  const linkId = fixedLinkId || params.linkId;
  const [search] = useSearchParams();
  const focusId = search.get("m");
  const [view, setView] = useState("chat"); // chat | post
  const [replyTo, setReplyTo] = useState(null);
  const [openPost, setOpenPost] = useState(null);
  const actor = useActor();
  const [link, setLink] = useState(undefined);
  const [messages, setMessages] = useState([]);
  const [text, setText] = useDraft(linkId ? `chat.${linkId}` : null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [schedule, setSchedule] = useState(null); // valore datetime-local, o null per inviare subito
  const [, setTick] = useState(0);
  const bottom = useRef(null);
  const field = useRef(null);
  const goBack = useBack("/messaggi");
  const readOnly = actor.assisting;

  // Letti solo i messaggi davvero sulla schermata (revisione ChatGPT 12/12): prima si segnava tutta la conversazione,
  // anche quelli oltre i 300 caricati. Le notifiche chiuse sono solo quelle che portano a un messaggio mostrato.
  const markRead = async list => {
    if (readOnly || !list?.length) return;
    const ids = list.filter(m => m.sender_id !== actor.id && !m.read_at && !m.pending && !isFuture(m)).map(m => m.id);
    if (!ids.length) return;
    const now = new Date().toISOString();
    // A gruppi di 100: l'elenco degli id va nell'indirizzo della richiesta.
    const done = [];
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error: e1 } = await supabase.from("messages").update({ read_at: now }).in("id", chunk).is("read_at", null);
      if (e1) break;
      done.push(...chunk);
      await supabase.from("notifications").update({ read_at: now })
        .eq("recipient_id", actor.id).in("link", chunk.map(id => `/messaggi/${linkId}?m=${id}`)).is("read_at", null);
    }
    if (done.length) setMessages(cur => cur.map(m => (done.includes(m.id) && !m.read_at ? { ...m, read_at: now } : m)));
  };

  // Gli ultimi 300 (dal più recente, con l'id a parità di orario), poi in ordine di tempo per la schermata.
  // Prima si prendevano i primi 300 della storia: in una chat lunga i messaggi nuovi non comparivano.
  // Un errore lancia: chi chiama tiene la lista che ha e non segna nulla come letto.
  const load = async () => {
    const { data: m, error: err } = await supabase.from("messages").select("*").eq("care_link_id", linkId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE);
    if (err) throw err;
    let list = (m || []).reverse();
    // Dalla notifica (?m=id) verso un messaggio più vecchio dei 300: lo prendo a parte, con il post a cui risponde.
    if (focusId && !list.some(x => x.id === focusId)) {
      const { data: f } = await supabase.from("messages").select("*").eq("care_link_id", linkId).eq("id", focusId).maybeSingle();
      if (f) {
        const extra = [f];
        if (f.reply_to && !list.some(x => x.id === f.reply_to)) {
          const { data: p } = await supabase.from("messages").select("*").eq("care_link_id", linkId).eq("id", f.reply_to).maybeSingle();
          if (p) extra.push(p);
        }
        list = mergeById(list, extra);
      }
    }
    return list;
  };

  // I messaggi programmati compaiono alla loro ora: si ricarica al ritorno sulla pagina e ogni minuto.
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState !== "visible") return;
      setTick(t => t + 1);
      load().then(m => { setMessages(list => mergeById(m, list.filter(x => x.pending))); markRead(m); }).catch(() => {});
    };
    const t = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", refresh); };
  }, [linkId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    (async () => {
      const { data: l } = await supabase.from("care_links")
        .select("id, status, athlete_id, professional_id, athlete:profiles!care_links_athlete_id_fkey(full_name), professional:profiles!care_links_professional_id_fkey(full_name)")
        .eq("id", linkId).maybeSingle();
      let m = [];
      try { m = await load(); } catch { if (active) setError("Non riesco a caricare i messaggi. Controlla la connessione."); }
      if (!active) return;
      setLink(l || null); setMessages(m);
      markRead(m);
    })();
    const channel = supabase.channel(`chat-${linkId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `care_link_id=eq.${linkId}` }, payload => {
        setMessages(list => {
          if (payload.eventType === "DELETE") return list.filter(x => x.id !== payload.old?.id);
          const row = payload.new;
          if (!row?.id) return list;
          const i = list.findIndex(x => x.id === row.id);
          if (i === -1) return [...list, row].sort(byTime);
          const next = [...list]; next[i] = { ...next[i], ...row }; return next;
        });
        if (payload.eventType === "INSERT" && payload.new.sender_id !== actor.id) markRead([payload.new]);
      })
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [linkId, actor.id]);

  // Solo l'elenco scorre fino in fondo: scrollIntoView sul telefono spostava tutta la pagina (Nave 6/12).
  useEffect(() => {
    const log = bottom.current?.parentElement;
    if (log && log.scrollHeight > log.clientHeight) log.scrollTop = log.scrollHeight;
    else bottom.current?.scrollIntoView({ block: "end" });
  }, [messages.length, view]);

  // Il campo cresce con il testo, fino a circa sei righe.
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 150)}px`;
  }, [text]);

  const send = async (event, opts = {}) => {
    event?.preventDefault();
    const body = (opts.body ?? text).trim();
    if (!body) return;
    const reply = opts.replyTo !== undefined ? opts.replyTo : replyTo?.id || null;
    const kind = opts.kind || "chat";
    let at = null;
    if (schedule) {
      const d = new Date(schedule);
      if (!(d.getTime() > Date.now() + 60000)) { setError("Scegli un'ora futura per programmare il messaggio."); return; }
      at = d.toISOString();
    }
    const extra = { ...(reply ? { reply_to: reply } : {}), ...(kind !== "chat" ? { kind } : {}) };
    const row = { id: newId(), care_link_id: linkId, sender_id: actor.id, body, created_at: at || new Date().toISOString(), pending: true, kind, reply_to: reply };
    setMessages(list => [...list, row].sort(byTime)); if (!opts.body) setText(""); setError(""); setSchedule(null);
    if (opts.replyTo === undefined) setReplyTo(null);
    const { error: err } = await supabase.from("messages").insert({ id: row.id, care_link_id: linkId, sender_id: actor.id, body, ...extra, ...(at ? { created_at: at } : {}) });
    if (err) {
      setMessages(list => list.filter(m => m.id !== row.id));
      if (!opts.body) setText(body);
      if (at) setSchedule(localInput(new Date(at)));
      setError(at ? "Messaggio non programmato. Controlla la connessione e riprova." : "Messaggio non inviato. Controlla la connessione e riprova.");
      return;
    }
    setMessages(list => list.map(m => (m.id === row.id ? { ...m, pending: false } : m)));
    return true;
  };

  const pin = async (m, on) => {
    setSelected(null); setError("");
    const { error: err } = await supabase.rpc("pin_message", { msg: m.id, pin: on });
    if (err) { setError("Non sono riuscito a fissare il messaggio."); return; }
    setMessages(list => list.map(x => (x.id === m.id ? { ...x, pinned_at: on ? new Date().toISOString() : null, pinned_by: on ? actor.id : null } : x)));
  };
  const cancel = async m => {
    setSelected(null); setError("");
    const { error: err } = await supabase.from("messages").delete().eq("id", m.id);
    if (err) { setError("Non sono riuscito ad annullare il messaggio."); return; }
    setMessages(list => list.filter(x => x.id !== m.id));
  };
  const jump = id => document.getElementById(`msg-${id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" });

  // Dalla notifica (?m=id): apre la vista giusta (chat o post) e porta al messaggio.
  const focused = useRef(null);
  useEffect(() => {
    if (!focusId || focused.current === focusId || !messages.length) return;
    const m = messages.find(x => x.id === focusId);
    if (!m) return;
    focused.current = focusId;
    const post = m.kind === "post" ? m : messages.find(x => x.id === m.reply_to && x.kind === "post");
    if (post) { setView("post"); setOpenPost(post.id); } else setView("chat");
    setTimeout(() => {
      const el = document.getElementById(`msg-${m.id}`);
      el?.scrollIntoView({ block: "center" });
      el?.classList.add("flash");
    }, 80);
  }, [focusId, messages]);

  if (link === undefined) return <p className="muted">Caricamento…</p>;
  if (link === null) return <div className="notice">Conversazione non trovata. <Link to="/messaggi">Torna ai messaggi</Link></div>;
  const other = actor.id === link.athlete_id ? link.professional : link.athlete;
  const closed = link.status !== "active";

  const byId = Object.fromEntries(messages.map(m => [m.id, m]));
  const postIds = new Set(messages.filter(m => m.kind === "post").map(m => m.id));
  const inPosts = m => m.kind === "post" || postIds.has(m.reply_to);
  const sent = messages.filter(m => (m.pending || !isFuture(m)) && !inPosts(m));
  const scheduled = messages.filter(m => !m.pending && isFuture(m) && !inPosts(m));
  const posts = messages.filter(m => m.kind === "post" && (m.pending || !isFuture(m))).sort((a, b) => b.created_at.localeCompare(a.created_at));
  const repliesOf = id => messages.filter(m => m.reply_to === id && (m.pending || !isFuture(m)));
  const unreadPosts = posts.filter(p => [p, ...repliesOf(p.id)].some(m => m.sender_id !== actor.id && !m.read_at)).length;
  const pinned = messages.filter(m => m.pinned_at && !inPosts(m)).sort((a, b) => b.pinned_at.localeCompare(a.pinned_at));
  const startReply = m => { setReplyTo(m); setSelected(null); setTimeout(() => document.getElementById(`composer-${linkId}`)?.focus(), 0); };
  const actions = m => {
    if (readOnly || m.pending || selected !== m.id) return null;
    const future = isFuture(m);
    return (
      <div className={`msg-actions${m.sender_id === actor.id ? " mine" : ""}`}>
        {!future && !closed && <button type="button" className="btn ghost sm" onClick={() => startReply(m)}><CornerUpLeft size={16} strokeWidth={1.5} aria-hidden="true" />Rispondi</button>}
        {!future && (m.pinned_at
          ? <button type="button" className="btn ghost sm" onClick={() => pin(m, false)}><PinOff size={16} strokeWidth={1.5} aria-hidden="true" />Togli dai fissati</button>
          : <button type="button" className="btn ghost sm" onClick={() => pin(m, true)}><Pin size={16} strokeWidth={1.5} aria-hidden="true" />Fissa in alto</button>)}
        {future && m.sender_id === actor.id && (
          <button type="button" className="btn ghost sm" onClick={() => cancel(m)}><X size={16} strokeWidth={1.5} aria-hidden="true" />Annulla l'invio</button>
        )}
      </div>
    );
  };
  const quote = m => {
    const q = m.reply_to && byId[m.reply_to];
    if (!m.reply_to || postIds.has(m.reply_to)) return null;
    return <span className="msg-quote">{q ? q.body : "Messaggio non disponibile"}</span>;
  };
  const bubble = (m, cls = "") => (
    <button type="button" id={`msg-${m.id}`} aria-expanded={readOnly || m.pending ? undefined : selected === m.id}
      className={`msg${m.sender_id === actor.id ? " mine" : ""}${m.pending ? " pending" : ""}${isFuture(m) ? " scheduled" : ""}${cls}`}
      onClick={() => !readOnly && !m.pending && setSelected(selected === m.id ? null : m.id)}>
      {m.pinned_at && <Pin className="msg-pin" size={12} strokeWidth={2} aria-label="Fissato" />}
      {quote(m)}
      <span className="msg-body">{m.body}</span>
      <span className="sr-only">, {name(m.sender_id)}, {time(m.created_at)}</span>
    </button>
  );
  const name = id => (id === actor.id ? "Tu" : other?.full_name || "");
  const otherIsCoach = actor.id === link.athlete_id;
  const otherInitials = initials(other?.full_name) || "·";
  // Ultimo messaggio mio già letto: sotto compare «Letto», come su iPhone.
  const lastMine = [...sent].reverse().find(m => m.sender_id === actor.id);

  return (
    <section className={`chat chat-v3${embedded ? " chat-embedded" : " hf-page chat-page"}`}>
      {!embedded && (
        // Intestazione compatta di vetro (Nave 11/12, riferimento HubFit): indietro, nome al centro, iniziali a destra.
        <header className="chat-head">
          <Link to="/messaggi" className="chat-head-btn" onClick={goBack} aria-label="Torna ai messaggi"><ChevronLeft size={22} strokeWidth={2} aria-hidden="true" /></Link>
          <h1 className="chat-head-name"><span>{other?.full_name || "Conversazione"}</span><small>{otherIsCoach ? "Il tuo coach" : "Atleta"}</small></h1>
          <span className="chat-head-avatar" aria-hidden="true">{otherInitials}</span>
        </header>
      )}
      <div role="tablist" className="seg chat-tabs" aria-label="Vista della conversazione">
        <button type="button" role="tab" className="seg-btn" aria-selected={view === "chat"} onClick={() => setView("chat")}>Chat</button>
        <button type="button" role="tab" className="seg-btn" aria-selected={view === "post"} onClick={() => setView("post")}>
          Post{posts.length ? ` · ${posts.length}` : ""}{unreadPosts ? <span className="dot-new" aria-label={`${unreadPosts} con novità`} /> : null}
        </button>
      </div>

      {view === "post" && (
        <PostList posts={posts} repliesOf={repliesOf} openPost={openPost} setOpenPost={setOpenPost} name={name}
          canWrite={!readOnly && !closed} actorId={actor.id}
          onPost={body => send(null, { body, kind: "post", replyTo: null })}
          onReply={(post, body) => send(null, { body, replyTo: post.id })} />
      )}

      {view === "chat" && (<>
      {pinned.length > 0 && (
        <aside className="pinned" aria-label="Messaggi fissati">
          {pinned.slice(0, 3).map(m => (
            <button key={m.id} type="button" onClick={() => jump(m.id)}>
              <Pin size={14} strokeWidth={1.5} aria-hidden="true" /><span>{m.body}</span>
            </button>
          ))}
          {pinned.length > 3 && <small className="muted">Altri {pinned.length - 3} fissati più in basso.</small>}
        </aside>
      )}
      <div role="log" aria-live="polite" className="chat-log">
        {sent.length === 0 && <p className="muted chat-empty">Nessun messaggio. Scrivi il primo.</p>}
        {sent.map((m, i) => {
          const mine = m.sender_id === actor.id;
          const prev = sent[i - 1], next = sent[i + 1];
          // Data e ora al centro solo quando cambia il giorno o passa più di un'ora; i messaggi vicini
          // della stessa persona formano un gruppo (angoli uniti, iniziali solo sull'ultimo).
          const stamp = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at) || gap(prev, m) > 60;
          const joinPrev = prev && !stamp && prev.sender_id === m.sender_id && gap(prev, m) <= 10;
          const joinNext = next && next.sender_id === m.sender_id && dayLabel(next.created_at) === dayLabel(m.created_at) && gap(m, next) <= 10;
          const cls = `${joinPrev ? " join-prev" : ""}${joinNext ? " join-next" : ""}`;
          const status = mine && m.id === lastMine?.id && (m.pending ? (isFuture(m) ? "Programmo…" : "Invio…") : m.read_at ? "Letto" : "Consegnato");
          return (
            <div key={m.id} className={`msg-wrap${mine ? " mine" : ""}${joinNext ? "" : " group-end"}`}>
              {stamp && <span className="chat-day">{stampLabel(m.created_at)}</span>}
              <div className="msg-row">
                {!mine && <span className={`msg-avatar${joinNext ? " ghost" : ""}`} aria-hidden="true">{joinNext ? "" : otherInitials}</span>}
                {bubble(m, cls)}
              </div>
              {selected === m.id && <span className="msg-time num">{time(m.created_at)}{mine && m.read_at ? " · letto" : ""}</span>}
              {actions(m)}
              {status && <span className="msg-status">{status}</span>}
            </div>
          );
        })}
        {scheduled.length > 0 && (
          <>
            <span className="chat-day">Programmati</span>
            {scheduled.map(m => (
              <div key={m.id} className="msg-wrap mine group-end">
                <div className="msg-row">{bubble(m)}</div>
                <span className="msg-status">Parte {when(m.created_at)}</span>
                {actions(m)}
              </div>
            ))}
          </>
        )}
        <div ref={bottom} />
      </div>
      </>)}
      {error && <div className="notice error" role="alert">{error}</div>}
      {closed && <div className="notice">Il collegamento è chiuso: puoi leggere i messaggi ma non scriverne di nuovi.</div>}
      {view === "chat" && !readOnly && !closed && (
        <form onSubmit={send} className="composer chat-composer">
          {replyTo && (
            <div className="reply-row">
              <CornerUpLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              <span><small className="muted">Rispondi a {name(replyTo.sender_id)}</small>{replyTo.body}</span>
              <button type="button" className="icon-btn" aria-label="Annulla la risposta" onClick={() => setReplyTo(null)}><X size={18} strokeWidth={1.5} /></button>
            </div>
          )}
          {schedule !== null && (
            <div className="schedule-row">
              <label htmlFor="chat-when">Invia il</label>
              <input id="chat-when" className="input" type="datetime-local" value={schedule} min={localInput(new Date())}
                onChange={e => setSchedule(e.target.value)} />
              <button type="button" className="btn ghost sm" onClick={() => setSchedule(null)}>Subito</button>
            </div>
          )}
          <Menu label="Altro" icon={Plus} buttonClass={`composer-round${schedule !== null ? " on" : ""}`} items={[
            { label: schedule === null ? "Programma l'invio" : "Invia subito", hint: schedule === null ? "Parte all'ora che scegli" : null, icon: Clock, onSelect: () => setSchedule(schedule === null ? tomorrowAt8() : null) },
            { label: "Nuovo post", hint: "Un argomento con il suo filo di risposte", icon: MessagesSquare, onSelect: () => setView("post") },
          ]} />
          <div className="composer-field">
            <textarea ref={field} id={`composer-${linkId}`} className="input" aria-label="Scrivi un messaggio" placeholder={schedule !== null ? "Messaggio da programmare" : "Messaggio…"} rows={1} value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(e); } }} />
          </div>
          <button className={`composer-round send${text.trim() ? " ready" : ""}`} type="submit" disabled={!text.trim()} aria-label={schedule !== null ? "Programma" : "Invia"}>
            {schedule !== null ? <Clock size={20} strokeWidth={2} aria-hidden="true" /> : <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />}
          </button>
        </form>
      )}
    </section>
  );
}

// Post: un argomento (domanda, video, esercizio con le serie) con il suo filo di risposte, come un social.
function PostList({ posts, repliesOf, openPost, setOpenPost, name, canWrite, actorId, onPost, onReply }) {
  const [draft, setDraft] = useDraft(`post.${actorId}`);
  const [replies, setReplies] = useState({});
  const publish = async e => { e.preventDefault(); if (await onPost(draft)) setDraft(""); };
  return (
    <div className="posts">
      {canWrite && (
        <form className="post-new" onSubmit={publish}>
          <label htmlFor="post-new" className="sr-only">Nuovo post</label>
          <textarea id="post-new" className="input" rows={2} placeholder="Nuovo post: una domanda, un dubbio sulla tecnica, un aggiornamento"
            value={draft} onChange={e => setDraft(e.target.value)} />
          <button type="submit" className="btn" disabled={!draft.trim()}>Pubblica</button>
        </form>
      )}
      {posts.length === 0 && <p className="muted">Nessun post. I post servono per gli argomenti con un filo di risposte, per esempio un esercizio da rivedere.</p>}
      {posts.map(p => {
        const list = repliesOf(p.id);
        const isOpen = openPost === p.id || list.length <= 2;
        const shown = isOpen ? list : list.slice(-2);
        const ctx = p.context;
        return (
          <article key={p.id} id={`msg-${p.id}`} className={`post${p.sender_id === actorId ? " mine" : ""}`}>
            <header className="post-head">
              <strong>{name(p.sender_id)}</strong>
              <span className="muted num">{when(p.created_at)}</span>
            </header>
            {ctx?.type === "exercise" && (
              <div className="post-context">
                <Dumbbell size={16} strokeWidth={1.5} aria-hidden="true" />
                <span><strong>{ctx.exercise}</strong>
                  {(ctx.session || ctx.day) && <small className="muted">{[ctx.session, ctx.day && new Date(`${ctx.day}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" })].filter(Boolean).join(" · ")}</small>}
                  {ctx.sets && <span className="num post-sets">{ctx.sets}</span>}</span>
              </div>
            )}
            <p className="post-body pre">{p.body}</p>
            {list.length > shown.length && (
              <button type="button" className="btn link" onClick={() => setOpenPost(p.id)}>Mostra tutte le {list.length} risposte</button>
            )}
            {shown.length > 0 && (
              <ul className="post-replies">
                {shown.map(r => (
                  <li key={r.id} id={`msg-${r.id}`} className={r.pending ? "pending" : ""}>
                    <strong>{name(r.sender_id)}</strong> {r.body} <span className="muted num">· {time(r.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
            {canWrite && (
              <form className="post-reply" onSubmit={async e => {
                e.preventDefault();
                if (await onReply(p, replies[p.id] || "")) setReplies({ ...replies, [p.id]: "" });
              }}>
                <input className="input" aria-label="Rispondi al post" placeholder="Rispondi…" value={replies[p.id] || ""}
                  onChange={e => setReplies({ ...replies, [p.id]: e.target.value })} />
                <button type="submit" className="btn ghost" aria-label="Invia la risposta" disabled={!(replies[p.id] || "").trim()}><Send size={18} strokeWidth={1.5} aria-hidden="true" /></button>
              </form>
            )}
          </article>
        );
      })}
    </div>
  );
}
