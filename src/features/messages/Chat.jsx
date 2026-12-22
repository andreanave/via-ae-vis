import { useEffect, useRef, useState } from "react";
import { useDraft } from "../../lib/useDraft.js";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowUp, ChartColumn, Check, CheckCheck, CheckCircle2, ChevronLeft, CircleDashed, ClipboardCheck, Clock, CornerUpLeft, Dumbbell, Megaphone, MessageSquareText, MessagesSquare, Mic, Pin, PinOff, Plus, Search, Send, Trash2, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { newId } from "../../lib/trainingOutbox.js";
import { enqueue, isNetworkError, queuedMessages } from "../../lib/outbox.js";
import Menu from "../../ui/Menu.jsx";
import { callName, initials } from "../../lib/format.js";
import Avatar from "../../ui/Avatar.jsx";
import { aiToolsStatus } from "../../lib/aiRead.js";
import SavedReplies, { mergeReply } from "./SavedReplies.jsx";
import RecurringMessages, { RecurringIcon } from "./RecurringMessages.jsx";
import { VoicePlayer, useVoiceRecorder } from "./Voice.jsx";
import { VOICE_BUCKET, VOICE_MAX_SECONDS, baseMime, canRecord, clock, voiceBody, voicePath, voiceSeconds } from "../../lib/voice.js";
import { REACTIONS, reactionSummary, searchMessages } from "../../lib/chatTools.js";
import { useBack } from "../../lib/backNav.js";
import "../../styles/comunicati-1112.css";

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
// Solo il giorno, per le pillole al centro come WhatsApp e Telegram (Nave 19/12): «Oggi», «Ieri», «lunedì 7 dicembre».
function dayPill(iso) {
  const d = new Date(iso), now = new Date();
  const days = Math.round((new Date(now.toDateString()) - new Date(d.toDateString())) / 86400000);
  if (days === 0) return "Oggi";
  if (days === 1) return "Ieri";
  return d.toLocaleDateString("it-IT", { weekday: days < 7 ? "long" : "short", day: "numeric", month: "long", ...(days > 300 ? { year: "numeric" } : {}) });
}
// Trascina a destra un messaggio per rispondere (come WhatsApp e Telegram).
function useSwipeReply(onReply) {
  const st = useRef(null);
  const set = (el, x) => { el.style.transform = x ? `translate3d(${x}px,0,0)` : ""; el.classList.toggle("armed", x >= 56); };
  return {
    onPointerDown: e => { if (e.pointerType === "mouse") return; st.current = { x: e.clientX, y: e.clientY, el: e.currentTarget, dx: 0, lock: null }; },
    onPointerMove: e => {
      const s = st.current; if (!s) return;
      const dx = e.clientX - s.x, dy = e.clientY - s.y;
      if (s.lock === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) s.lock = Math.abs(dx) > Math.abs(dy) * 1.2 && dx > 0 ? "x" : "y";
      if (s.lock !== "x") return;
      s.dx = Math.max(0, Math.min(84, dx * 0.7));
      s.el.classList.add("dragging");
      set(s.el, s.dx);
    },
    onPointerUp: () => { const s = st.current; st.current = null; if (!s) return; s.el.classList.remove("dragging"); if (s.dx >= 56) { navigator.vibrate?.(8); onReply(); } set(s.el, 0); },
    onPointerCancel: () => { const s = st.current; st.current = null; if (s) { s.el.classList.remove("dragging"); set(s.el, 0); } },
  };
}
function SwipeRow({ onReply, children, disabled }) {
  const h = useSwipeReply(onReply);
  return (
    <div className="msg-row" {...(disabled ? {} : h)}>
      {!disabled && <span className="swipe-reply-icon" aria-hidden="true"><CornerUpLeft size={16} strokeWidth={2} /></span>}
      {children}
    </div>
  );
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
  const [voiceAi, setVoiceAi] = useState(false); // trascrizione dei vocali attiva per chi guarda
  useEffect(() => { aiToolsStatus().then(s => setVoiceAi(Boolean(s.voice_ok))); }, []);
  const [messages, setMessages] = useState([]);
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
  const reportLink = r => (actor.id === r.athlete ? `/settimanale?settimana=${r.week}` : `/atleti/${r.athlete}?sezione=report&settimana=${r.week}${r.key ? `&voce=${r.key}` : ""}`);
  const [text, setText] = useDraft(linkId ? `chat.${linkId}` : null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState(null);
  const [schedule, setSchedule] = useState(null); // valore datetime-local, o null per inviare subito
  const [, setTick] = useState(0);
  const [reactions, setReactions] = useState([]);
  const [savedOpen, setSavedOpen] = useState(false);
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [asRequest, setAsRequest] = useState(false); // richiesta con «Fatto» (solo il coach)
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [failedVoice, setFailedVoice] = useState(null);
  const recorder = useVoiceRecorder();
  const bottom = useRef(null);
  const field = useRef(null);
  const goBack = useBack("/messaggi");
  const readOnly = actor.assisting;
  // Pagina chat a tutta altezza: scorre solo l'elenco dei messaggi (Nave 12/12, da PC scorreva tutta la pagina).
  // Su iPhone, chiusa la tastiera, la pagina torna in cima invece di restare spostata (src/lib/keyboard.js).
  useEffect(() => {
    if (embedded) return undefined;
    document.documentElement.classList.add("page-locked");
    return () => document.documentElement.classList.remove("page-locked");
  }, [embedded]);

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
    // Messaggi scritti senza rete e non ancora partiti: restano in fondo con «In coda».
    const waiting = queuedMessages(linkId).filter(q => !list.some(x => x.id === q.id)).map(q => ({ ...q, created_at: q.created_at || new Date().toISOString(), pending: true, queued: true }));
    return waiting.length ? mergeById(list, waiting) : list;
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
        .select("id, status, athlete_id, professional_id, athlete:profiles!care_links_athlete_id_fkey(id, full_name, nickname), professional:profiles!care_links_professional_id_fkey(id, full_name)")
        .eq("id", linkId).maybeSingle();
      let m = [];
      try { m = await load(); } catch { if (active) setError("Non riesco a caricare i messaggi. Controlla la connessione."); }
      const { data: r } = await supabase.from("message_reactions").select("message_id, profile_id, emoji").eq("care_link_id", linkId);
      if (!active) return;
      setLink(l || null); setMessages(m); setReactions(r || []);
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
      // Reazioni dell'altra persona in tempo reale (Nave 11/12).
      .on("postgres_changes", { event: "*", schema: "public", table: "message_reactions", filter: `care_link_id=eq.${linkId}` }, payload => {
        const row = payload.eventType === "DELETE" ? payload.old : payload.new;
        if (!row?.message_id) return;
        setReactions(list => {
          const rest = list.filter(x => !(x.message_id === row.message_id && x.profile_id === row.profile_id));
          return payload.eventType === "DELETE" ? rest : [...rest, { message_id: row.message_id, profile_id: row.profile_id, emoji: row.emoji }];
        });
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
    const request = asRequest && kind === "chat" && !opts.body;
    const extra = { ...(reply ? { reply_to: reply } : {}), ...(kind !== "chat" ? { kind } : {}), ...(request ? { is_request: true } : {}) };
    const row = { id: newId(), care_link_id: linkId, sender_id: actor.id, body, created_at: at || new Date().toISOString(), pending: true, kind, reply_to: reply, is_request: request };
    if (request) setAsRequest(false);
    setMessages(list => [...list, row].sort(byTime)); if (!opts.body) setText(""); setError(""); setSchedule(null);
    if (opts.replyTo === undefined) setReplyTo(null);
    const dbRow = { id: row.id, care_link_id: linkId, sender_id: actor.id, body, ...extra, ...(at ? { created_at: at } : {}) };
    let err = null;
    try { ({ error: err } = await supabase.from("messages").insert(dbRow)); } catch (e) { err = e; }
    // Senza rete il messaggio resta sul telefono e parte appena torna (Nave 12/12): si vede col segno «in coda».
    if (err && !at && isNetworkError(err) && enqueue({ key: `message:${row.id}`, kind: "message", args: { row: dbRow } })) {
      setMessages(list => list.map(m => (m.id === row.id ? { ...m, pending: true, queued: true } : m)));
      return true;
    }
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

  // Vocale (Nave 11/12): il file va nel bucket privato, poi parte il messaggio con la durata.
  const sendVoice = async voice => {
    if (!voice) return;
    const seconds = voiceSeconds(voice.ms);
    const id = newId();
    const path = voicePath(linkId, id, voice.mime);
    const localUrl = URL.createObjectURL(voice.blob);
    const reply = replyTo?.id || null;
    const row = { id, care_link_id: linkId, sender_id: actor.id, body: voiceBody(seconds), created_at: new Date().toISOString(), pending: true, kind: "chat", reply_to: reply, audio_path: path, audio_seconds: seconds, localUrl };
    setMessages(list => [...list, row].sort(byTime)); setError(""); setFailedVoice(null); setReplyTo(null);
    const up = await supabase.storage.from(VOICE_BUCKET).upload(path, voice.blob, { contentType: baseMime(voice.mime) });
    const { error: err } = up.error ? up : await supabase.from("messages").insert({ id, care_link_id: linkId, sender_id: actor.id, body: row.body, audio_path: path, audio_seconds: seconds, ...(reply ? { reply_to: reply } : {}) });
    if (err) {
      if (!up.error) await supabase.storage.from(VOICE_BUCKET).remove([path]);
      setMessages(list => list.filter(m => m.id !== id));
      setFailedVoice(voice);
      setError("Vocale non inviato. Controlla la connessione e riprova.");
      return;
    }
    setMessages(list => list.map(m => (m.id === id ? { ...m, pending: false } : m)));
  };
  const startVoice = async () => {
    setError("");
    try { await recorder.start(); } catch (e) {
      setError(e?.name === "NotAllowedError" ? "Per i vocali consenti l'uso del microfono (Impostazioni › Safari › Microfono)." : "Non riesco ad accendere il microfono su questo dispositivo.");
    }
  };

  // Reazione rapida: toccando la stessa si toglie, un'altra la sostituisce (una a testa).
  const react = async (m, emoji) => {
    setSelected(null); setError("");
    const mine = reactions.find(r => r.message_id === m.id && r.profile_id === actor.id);
    const before = reactions;
    const rest = reactions.filter(r => r !== mine);
    setReactions(mine?.emoji === emoji ? rest : [...rest, { message_id: m.id, profile_id: actor.id, emoji }]);
    const q = supabase.from("message_reactions");
    const { error: err } = mine?.emoji === emoji
      ? await q.delete().eq("message_id", m.id).eq("profile_id", actor.id)
      : mine
        ? await q.update({ emoji }).eq("message_id", m.id).eq("profile_id", actor.id)
        : await q.insert({ message_id: m.id, care_link_id: linkId, emoji });
    if (err) { setReactions(before); setError("Reazione non salvata. Riprova."); }
  };

  // «Fatto» dell'atleta su una richiesta del coach; un secondo tocco lo toglie.
  const markDone = async m => {
    setError("");
    const value = m.done_at ? null : new Date().toISOString();
    setMessages(list => list.map(x => (x.id === m.id ? { ...x, done_at: value } : x)));
    const { error: err } = await supabase.from("messages").update({ done_at: value }).eq("id", m.id);
    if (err) {
      setMessages(list => list.map(x => (x.id === m.id ? { ...x, done_at: m.done_at } : x)));
      setError("Non sono riuscito a segnarlo. Riprova.");
    }
  };
  const doneWhen = iso => new Date(iso).toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, "");
  const requestLine = m => {
    if (!m.is_request || isFuture(m)) return null;
    if (m.sender_id === actor.id || readOnly) {
      return (
        <span className={`req-state${m.done_at ? " done" : ""}`}>
          {m.done_at ? <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" /> : <CircleDashed size={14} strokeWidth={2} aria-hidden="true" />}
          {m.done_at ? `Fatto · ${doneWhen(m.done_at)}` : "Richiesta in attesa"}
        </span>
      );
    }
    return (
      <button type="button" className={`req-done${m.done_at ? " done" : ""}`} aria-pressed={Boolean(m.done_at)} disabled={closed} onClick={() => markDone(m)}>
        <Check size={18} strokeWidth={2.25} aria-hidden="true" />{m.done_at ? `Fatto · ${doneWhen(m.done_at)}` : "Segna come fatto"}
      </button>
    );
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
        {!future && !closed && (
          <div className="react-bar" role="group" aria-label="Reazioni rapide">
            {REACTIONS.map(e => {
              const on = reactions.some(r => r.message_id === m.id && r.profile_id === actor.id && r.emoji === e.emoji);
              return <button key={e.emoji} type="button" className="react-btn" aria-pressed={on} aria-label={on ? `Togli ${e.label}` : e.label} onClick={() => react(m, e.emoji)}>{e.emoji}</button>;
            })}
          </div>
        )}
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
    return <span className="msg-quote">{q && <strong className="msg-quote-name">{q.sender_id === actor.id ? "Tu" : other?.full_name || ""}</strong>}<span className="msg-quote-text">{q ? q.body : "Messaggio non disponibile"}</span></span>;
  };
  const chips = m => {
    const list = reactionSummary(reactions, m.id, actor.id);
    if (!list.length) return null;
    return (
      <span className="react-chips" aria-label={`Reazioni: ${list.map(x => `${x.emoji}${x.mine ? " tua" : ""}`).join(", ")}`}>
        {list.map(x => <span key={x.emoji} className={`react-chip${x.mine ? " mine" : ""}`}>{x.emoji}{x.count > 1 ? <span className="num">{x.count}</span> : null}</span>)}
      </span>
    );
  };
  const toggleSel = m => !readOnly && !m.pending && setSelected(selected === m.id ? null : m.id);
  // Ora e spunte dentro la bolla, in basso a destra (WhatsApp/Telegram, Nave 19/12).
  const meta = m => {
    const mine = m.sender_id === actor.id;
    const tick = !mine ? null : m.pending ? <Clock size={12} strokeWidth={2.25} aria-label={m.queued ? "in coda" : "invio"} />
      : m.read_at ? <CheckCheck size={15} strokeWidth={2.25} className="read" aria-label="letto" /> : <Check size={15} strokeWidth={2.25} aria-label="consegnato" />;
    return <span className="msg-meta num" aria-hidden={mine ? undefined : "true"}>{isFuture(m) ? when(m.created_at) : time(m.created_at)}{tick}</span>;
  };
  const bubble = (m, cls = "") => m.audio_path ? (
    // Vocale: il tasto play sta dentro la bolla, quindi la bolla non può essere un pulsante; si apre il menu toccando lo spazio intorno.
    <div id={`msg-${m.id}`} role="group" aria-label={`Messaggio vocale di ${clock(m.audio_seconds)}, ${name(m.sender_id)}, ${time(m.created_at)}`}
      tabIndex={readOnly || m.pending ? undefined : 0} aria-expanded={readOnly || m.pending ? undefined : selected === m.id}
      className={`msg msg-voice${m.sender_id === actor.id ? " mine" : ""}${m.pending ? " pending" : ""}${cls}`}
      onClick={() => toggleSel(m)} onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleSel(m); } }}>
      {m.pinned_at && <Pin className="msg-pin" size={12} strokeWidth={2} aria-label="Fissato" />}
      {quote(m)}
      <VoicePlayer path={m.audio_path} localUrl={m.localUrl} seconds={m.audio_seconds} mine={m.sender_id === actor.id} subject={!actor.assisting && voiceAi ? link.athlete_id : null} />
      {meta(m)}
    </div>
  ) : (
    // div con ruolo di pulsante: dentro un <button> il browser misurava male la bolla e l'ora andava a capo (19/12).
    <div role="button" tabIndex={0} id={`msg-${m.id}`} aria-expanded={readOnly || m.pending ? undefined : selected === m.id}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); toggleSel(m); } }}
      className={`msg${m.sender_id === actor.id ? " mine" : ""}${m.pending ? " pending" : ""}${isFuture(m) ? " scheduled" : ""}${m.kind === "announcement" ? " announcement" : ""}${cls}`}
      onClick={() => !readOnly && !m.pending && setSelected(selected === m.id ? null : m.id)}>
      {m.pinned_at && m.kind !== "announcement" && <Pin className="msg-pin" size={12} strokeWidth={2} aria-label="Fissato" />}
      {m.is_request && <span className="msg-req-tag"><ClipboardCheck size={13} strokeWidth={2} aria-hidden="true" />Richiesta</span>}
      {/* Comunicato del coach a tutti i suoi atleti (Nave 11/12). */}
      {m.kind === "announcement" && <span className="msg-tag"><Megaphone size={13} strokeWidth={2} aria-hidden="true" />Comunicato{m.pinned_at ? " · fissato" : ""}</span>}
      {quote(m)}
      {/* Dato del report o della seduta citato dal coach con «Rispondi in chat» (Nave 11/12). */}
      {m.context?.type === "data" && <span className="msg-quote msg-data"><strong>{m.context.label}</strong>{m.context.value ? `: ${m.context.value}` : ""}</span>}
      {/* Commento del report mandato in chat (Nave 19/12): la conversazione continua nel filo del report. */}
      {m.checkin_comment_id && <span className="msg-tag msg-report-tag"><ChartColumn size={13} strokeWidth={2} aria-hidden="true" />Commento sul report</span>}
      <span className="msg-body">{m.body}</span>
      {m.checkin_comment_id && reportRefs[m.checkin_comment_id] && (
        <Link className="msg-report-link" to={reportLink(reportRefs[m.checkin_comment_id])} onClick={e => e.stopPropagation()}>Apri il filo nel report</Link>
      )}
      {meta(m)}
      <span className="sr-only">, {name(m.sender_id)}, {time(m.created_at)}</span>
    </div>
  );
  const name = id => (id === actor.id ? "Tu" : other?.full_name || "");
  const otherIsCoach = actor.id === link.athlete_id;
  const iAmCoach = actor.id === link.professional_id;
  const athleteName = callName(link.athlete?.full_name, link.athlete?.nickname);
  const found = searchOpen ? searchMessages(messages.filter(m => m.pending || !isFuture(m) || m.sender_id === actor.id), query) : [];
  const openFound = m => {
    const post = m.kind === "post" ? m : messages.find(x => x.id === m.reply_to && x.kind === "post");
    if (post) { setView("post"); setOpenPost(post.id); } else setView("chat");
    setSearchOpen(false); setQuery("");
    setTimeout(() => {
      const el = document.getElementById(`msg-${m.id}`);
      el?.scrollIntoView({ block: "center" });
      el?.classList.remove("flash"); void el?.offsetWidth; el?.classList.add("flash");
    }, 80);
  };
  // Ultimo messaggio mio già letto: sotto compare «Letto», come su iPhone.
  const lastMine = [...sent].reverse().find(m => m.sender_id === actor.id);

  return (
    <section className={`chat chat-v3${embedded ? " chat-embedded" : " hf-page chat-page"}`}>
      {!embedded && (
        // Intestazione compatta di vetro (Nave 11/12, riferimento HubFit): indietro, nome al centro, iniziali a destra.
        // Barra in stile WhatsApp/Telegram (Nave 19/12): indietro, foto e nome a sinistra, ricerca a destra.
        <header className="chat-head chat-head-v4">
          <Link to="/messaggi" className="chat-head-btn" onClick={goBack} aria-label="Torna ai messaggi"><ChevronLeft size={24} strokeWidth={2} aria-hidden="true" /></Link>
          <Avatar id={other?.id} name={other?.full_name} className="chat-head-avatar" />
          <h1 className="chat-head-name"><span>{other?.full_name || "Conversazione"}</span><small>{otherIsCoach ? "Il tuo coach" : "Atleta"}</small></h1>
          <button type="button" className={`chat-head-btn chat-head-search${searchOpen ? " on" : ""}`} aria-expanded={searchOpen} aria-label={searchOpen ? "Chiudi la ricerca" : "Cerca nella conversazione"}
            onClick={() => { setSearchOpen(!searchOpen); setQuery(""); }}>
            {searchOpen ? <X size={22} strokeWidth={2} aria-hidden="true" /> : <Search size={22} strokeWidth={2} aria-hidden="true" />}
          </button>
        </header>
      )}
      <div className="chat-bar">
      <div role="tablist" className="seg chat-tabs" aria-label="Vista della conversazione">
        <button type="button" role="tab" className="seg-btn" aria-selected={view === "chat"} onClick={() => setView("chat")}>Chat</button>
        <button type="button" role="tab" className="seg-btn" aria-selected={view === "post"} onClick={() => setView("post")}>
          Post{posts.length ? ` · ${posts.length}` : ""}{unreadPosts ? <span className="dot-new" aria-label={`${unreadPosts} con novità`} /> : null}
        </button>
      </div>
      {/* Ricerca nella conversazione (Nave 11/12): messaggi e post, tocca un risultato per andarci. */}
      {embedded && <button type="button" className={`chat-search-btn${searchOpen ? " on" : ""}`} aria-expanded={searchOpen} aria-label={searchOpen ? "Chiudi la ricerca" : "Cerca nella conversazione"}
        onClick={() => { setSearchOpen(!searchOpen); setQuery(""); }}>
        {searchOpen ? <X size={20} strokeWidth={2} aria-hidden="true" /> : <Search size={20} strokeWidth={2} aria-hidden="true" />}
      </button>}
      </div>
      {searchOpen && (
        <div className="chat-search">
          <input className="input ios-search-input" type="search" autoFocus aria-label="Cerca nella conversazione" placeholder="Cerca nei messaggi e nei post"
            value={query} onChange={e => setQuery(e.target.value)} />
          {query.trim().length >= 2 && (
            found.length ? (
              <ul className="chat-found" aria-label={`${found.length} risultati`}>
                {found.slice(0, 40).map(({ m, before, match, after }) => (
                  <li key={m.id}>
                    <button type="button" onClick={() => openFound(m)}>
                      <small className="muted">{name(m.sender_id)} · {stampLabel(m.created_at)}{m.kind === "post" ? " · post" : ""}</small>
                      <span>{before}<mark>{match}</mark>{after}</span>
                    </button>
                  </li>
                ))}
              </ul>
            ) : <p className="muted chat-found-none">Nessun messaggio con «{query.trim()}».</p>
          )}
        </div>
      )}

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
              {m.kind === "announcement" ? <Megaphone size={14} strokeWidth={1.5} aria-label="Comunicato" /> : <Pin size={14} strokeWidth={1.5} aria-hidden="true" />}<span>{m.body}</span>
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
          const stamp = !prev || dayLabel(prev.created_at) !== dayLabel(m.created_at);
          const joinPrev = prev && !stamp && prev.sender_id === m.sender_id && gap(prev, m) <= 10;
          const joinNext = next && next.sender_id === m.sender_id && dayLabel(next.created_at) === dayLabel(m.created_at) && gap(m, next) <= 10;
          const cls = `${joinPrev ? " join-prev" : ""}${joinNext ? " join-next" : ""}`;
          // Lo stato sta nelle spunte della bolla; sotto resta solo la coda senza rete.
          const status = mine && m.id === lastMine?.id && m.pending && (isFuture(m) ? "Programmo…" : m.queued ? "In coda, parte con la rete" : null);
          return (
            <div key={m.id} className={`msg-wrap${mine ? " mine" : ""}${joinNext ? "" : " group-end"}`}>
              {stamp && <span className="chat-day">{dayPill(m.created_at)}</span>}
              <SwipeRow disabled={readOnly || closed || m.pending} onReply={() => startReply(m)}>
                {bubble(m, cls)}
              </SwipeRow>
              {chips(m)}
              {requestLine(m)}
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
                <span className="msg-status">Parte {when(m.created_at)}{m.is_request ? " · richiesta" : ""}</span>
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
      {failedVoice && (
        <div className="notice voice-retry">
          <span>Il vocale non è partito.</span>
          <button type="button" className="btn sm" onClick={() => sendVoice(failedVoice)}>Riprova</button>
          <button type="button" className="btn ghost sm" onClick={() => { setFailedVoice(null); setError(""); }}>Elimina</button>
        </div>
      )}
      {view === "chat" && !readOnly && !closed && recorder.state === "recording" && (
        // Registrazione in corso: cestino, tempo che scorre, invio.
        <div className="composer chat-composer voice-recording" role="group" aria-label="Registrazione del vocale">
          <button type="button" className="composer-round" aria-label="Elimina il vocale" onClick={recorder.cancel}><Trash2 size={20} strokeWidth={1.75} aria-hidden="true" /></button>
          <div className="composer-field voice-live" role="timer" aria-live="off">
            <span className="rec-dot" aria-hidden="true" />
            <span className="num">{clock(recorder.elapsed)}</span>
            <span className="muted">{recorder.limitReached ? `Massimo ${clock(VOICE_MAX_SECONDS)}: invialo` : "Registrazione…"}</span>
          </div>
          <button type="button" className="composer-round send ready" aria-label="Invia il vocale" onClick={async () => sendVoice(await recorder.stop())}>
            <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />
          </button>
        </div>
      )}
      {view === "chat" && !readOnly && !closed && recorder.state !== "recording" && (
        <form onSubmit={send} className="composer chat-composer">
          {replyTo && (
            <div className="reply-row">
              <CornerUpLeft size={16} strokeWidth={1.5} aria-hidden="true" />
              <span><small className="muted">Rispondi a {name(replyTo.sender_id)}</small>{replyTo.body}</span>
              <button type="button" className="icon-btn" aria-label="Annulla la risposta" onClick={() => setReplyTo(null)}><X size={18} strokeWidth={1.5} /></button>
            </div>
          )}
          {asRequest && (
            <div className="schedule-row request-row">
              <ClipboardCheck size={18} strokeWidth={1.75} aria-hidden="true" />
              <span>Richiesta: l'atleta la conferma con «Fatto» e tu vedi quando.</span>
              <button type="button" className="btn ghost sm" onClick={() => setAsRequest(false)}>Togli</button>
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
          <Menu label="Altro" icon={Plus} buttonClass={`composer-round${schedule !== null || asRequest ? " on" : ""}`} items={[
            { label: schedule === null ? "Programma l'invio" : "Invia subito", hint: schedule === null ? "Parte all'ora che scegli" : null, icon: Clock, onSelect: () => setSchedule(schedule === null ? tomorrowAt8() : null) },
            { label: "Nuovo post", hint: "Un argomento con il suo filo di risposte", icon: MessagesSquare, onSelect: () => setView("post") },
            ...(iAmCoach ? [
              { label: asRequest ? "Messaggio normale" : "Richiesta con «Fatto»", hint: asRequest ? null : "Foto, misure, video, report: vedi chi ha risposto", icon: ClipboardCheck, onSelect: () => setAsRequest(!asRequest) },
              { label: "Risposte salvate", hint: "I testi che scrivi più spesso", icon: MessageSquareText, onSelect: () => setSavedOpen(true) },
              { label: "Messaggi ricorrenti", hint: "Es. richiesta del report ogni lunedì", icon: RecurringIcon, onSelect: () => setRecurringOpen(true) },
            ] : []),
          ]} />
          <div className="composer-field">
            <textarea ref={field} id={`composer-${linkId}`} className="input" aria-label="Scrivi un messaggio" placeholder={schedule !== null ? "Da programmare…" : "Messaggio…"} rows={1} value={text}
              onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && window.matchMedia("(pointer: fine)").matches) { e.preventDefault(); send(e); } }} />
          </div>
          {/* Campo vuoto: al posto dell'invio c'è il microfono, come su WhatsApp e iMessage. */}
          {!text.trim() && schedule === null && canRecord() ? (
            <button type="button" className="composer-round mic" aria-label="Registra un vocale" onClick={startVoice}>
              <Mic size={20} strokeWidth={2} aria-hidden="true" />
            </button>
          ) : (
            <button className={`composer-round send${text.trim() ? " ready" : ""}`} type="submit" disabled={!text.trim()} aria-label={schedule !== null ? "Programma" : "Invia"}>
              {schedule !== null ? <Clock size={20} strokeWidth={2} aria-hidden="true" /> : <ArrowUp size={20} strokeWidth={2.25} aria-hidden="true" />}
            </button>
          )}
        </form>
      )}
      {iAmCoach && <RecurringMessages open={recurringOpen} onClose={() => setRecurringOpen(false)} linkId={linkId} athleteName={athleteName} />}
      {iAmCoach && (
        <SavedReplies open={savedOpen} onClose={() => setSavedOpen(false)} draft={text} athleteName={athleteName}
          onPick={t => { setText(mergeReply(text, t)); setSavedOpen(false); setTimeout(() => field.current?.focus(), 0); }} />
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
