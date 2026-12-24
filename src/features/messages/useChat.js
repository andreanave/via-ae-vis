import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { newId } from "../../lib/trainingOutbox.js";
import { enqueue, isNetworkError, queuedMessages } from "../../lib/outbox.js";
import { VOICE_BUCKET, baseMime, voiceBody, voicePath, voiceSeconds } from "../../lib/voice.js";
import { CHAT_PHOTOS, removePhotos, uploadPhotos } from "../../lib/photos.js";
import { photoBody } from "../../lib/chatTools.js";

const PAGE = 200;
const POSTS = 40;
const TYPING_MS = 5000;
export const isFuture = m => new Date(m.created_at).getTime() > Date.now();

// Unisce due elenchi per id (l'ultimo vince), in ordine di tempo e poi di id: nessun messaggio doppio.
export const mergeById = (a, b) => {
  const map = new Map();
  for (const m of [...a, ...b]) map.set(m.id, { ...map.get(m.id), ...m });
  return [...map.values()].sort((x, y) => x.created_at.localeCompare(y.created_at) || String(x.id).localeCompare(String(y.id)));
};

// Dati di una conversazione: messaggi in tempo reale, pagine più vecchie, post con le risposte, reazioni, invio.
// messages contiene gli ultimi messaggi senza buchi, più i post con le loro risposte; extra i messaggi più vecchi
// che servono solo da mostrare (citati o fissati).
export default function useChat(linkId, actor) {
  const [link, setLink] = useState(undefined);
  const [messages, setMessages] = useState([]);
  const [extra, setExtra] = useState({});
  const [reactions, setReactions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [hasOlder, setHasOlder] = useState(false);
  const [morePosts, setMorePosts] = useState(false);
  const [error, setError] = useState("");
  const [typing, setTyping] = useState(false);
  const [, setTick] = useState(0);
  const oldest = useRef(null); // data del messaggio più vecchio caricato senza buchi
  const [since, setSince] = useState(null);
  const channel = useRef(null);
  const typingOff = useRef(null);
  const lastTyping = useRef(0);
  const urls = useRef([]);
  const readOnly = actor.assisting;
  const setOldest = iso => { oldest.current = iso; setSince(iso); };

  const table = useCallback(() => supabase.from("messages").select("*").eq("care_link_id", linkId), [linkId]);

  // Post con le loro risposte, a parte: in una chat lunga i post vecchi restano raggiungibili.
  const fetchPosts = useCallback(async before => {
    let q = table().eq("kind", "post").order("created_at", { ascending: false }).limit(POSTS);
    if (before) q = q.lt("created_at", before);
    const { data: posts, error: e1 } = await q;
    if (e1) throw e1;
    if (!posts?.length) return { rows: [], more: false };
    const { data: replies, error: e2 } = await table().in("reply_to", posts.map(p => p.id)).order("created_at", { ascending: false }).limit(1000);
    if (e2) throw e2;
    return { rows: [...posts, ...(replies || [])], more: posts.length === POSTS };
  }, [table]);

  // I messaggi citati o fissati che non sono tra quelli caricati.
  const fetchExtra = useCallback(async rows => {
    const have = new Set(rows.map(m => m.id));
    const missing = [...new Set(rows.map(m => m.reply_to).filter(id => id && !have.has(id)))].slice(0, 100);
    const [a, b] = await Promise.all([
      missing.length ? table().in("id", missing) : { data: [] },
      table().not("pinned_at", "is", null).order("pinned_at", { ascending: false }).limit(20),
    ]);
    const list = [...(a.data || []), ...(b.data || [])];
    if (list.length) setExtra(cur => ({ ...cur, ...Object.fromEntries(list.map(m => [m.id, m])) }));
  }, [table]);

  // Gli ultimi messaggi, dal più recente. Un errore lancia: chi chiama tiene la lista che ha.
  const refresh = useCallback(async (first = false) => {
    const began = Date.now();
    const [page, posts] = await Promise.all([
      table().order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE),
      fetchPosts(),
    ]);
    if (page.error) throw page.error;
    const rows = page.data || [];
    const from = rows.length === PAGE ? rows[rows.length - 1].created_at : "";
    if (first || oldest.current === null) { setOldest(from); setHasOlder(rows.length === PAGE); setMorePosts(posts.more); }
    // Messaggi scritti senza rete e non ancora partiti: restano in fondo con «In coda».
    const waiting = queuedMessages(linkId).filter(q => !rows.some(x => x.id === q.id))
      .map(q => ({ ...q, created_at: q.created_at || new Date().toISOString(), pending: true, queued: true }));
    const fresh = mergeById(posts.rows, rows).map(m => ({ ...m, pending: false, queued: false }));
    // Quello che ho già e che non è più nell'ultima pagina è stato tolto (es. un programmato annullato altrove);
    // seen: arrivato o partito mentre la pagina si stava leggendo, quindi va tenuto.
    const ids = new Set(fresh.map(m => m.id));
    setMessages(list => mergeById(first ? [] : list.filter(m => ids.has(m.id) || (m.pending && !m.queued) || m.seen > began - 5000 || m.created_at < from), [...fresh, ...waiting]));
    await fetchExtra(fresh);
  }, [table, fetchPosts, fetchExtra, linkId]);

  // Pagine più vecchie: la successiva, oppure tutto fino a una data (per saltare a un messaggio cercato o fissato).
  const loadOlder = useCallback(async to => {
    if (!oldest.current) return false;
    let more = true;
    try {
      do {
        const { data, error: err } = await table().lte("created_at", oldest.current)
          .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(PAGE);
        if (err) throw err;
        const rows = data || [];
        more = rows.length === PAGE && rows[rows.length - 1].created_at < oldest.current;
        setMessages(list => mergeById(rows, list));
        setOldest(more ? rows[rows.length - 1].created_at : "");
        await fetchExtra(rows);
      } while (more && to && oldest.current > to);
      setHasOlder(more);
      return true;
    } catch {
      setError("Non riesco a caricare i messaggi più vecchi. Controlla la connessione.");
      return false;
    }
  }, [table, fetchExtra]);

  const loadOlderPosts = async before => {
    try {
      const { rows, more } = await fetchPosts(before);
      setMessages(list => mergeById(rows, list)); setMorePosts(more);
    } catch { setError("Non riesco a caricare i post più vecchi. Controlla la connessione."); }
  };
  const fetchOne = async id => (await table().eq("id", id).maybeSingle()).data || null;
  // Porta in elenco un post che non è tra quelli caricati, con le sue risposte.
  const loadPost = async id => {
    const [p, r] = await Promise.all([fetchOne(id), table().eq("reply_to", id).order("created_at").limit(1000)]);
    if (p) setMessages(list => mergeById([p, ...(r.data || [])], list));
    return p;
  };
  // Ricerca in tutta la conversazione, anche nei messaggi non ancora caricati.
  const searchAll = async text => {
    const like = `%${text.replace(/[\\%_]/g, c => `\\${c}`)}%`;
    const { data } = await table().ilike("body", like).is("audio_path", null).order("created_at", { ascending: false }).limit(60);
    return data || [];
  };

  // I messaggi programmati compaiono alla loro ora: si ricarica al ritorno sulla pagina e ogni minuto.
  useEffect(() => {
    const again = () => {
      if (document.visibilityState !== "visible") return;
      setTick(t => t + 1);
      refresh().catch(() => {});
    };
    const t = setInterval(again, 60000);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("online", again);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", again); window.removeEventListener("online", again); };
  }, [refresh]);

  useEffect(() => {
    let active = true;
    (async () => {
      const [l, r] = await Promise.all([
        supabase.from("care_links")
          .select("id, status, athlete_id, professional_id, modules, athlete:profiles!care_links_athlete_id_fkey(id, full_name, nickname), professional:profiles!care_links_professional_id_fkey(id, full_name)")
          .eq("id", linkId).maybeSingle(),
        supabase.from("message_reactions").select("message_id, profile_id, emoji").eq("care_link_id", linkId),
        refresh(true).catch(() => active && setError("Non riesco a caricare i messaggi. Controlla la connessione.")),
      ]);
      if (!active) return;
      setLink(l.data || null); setReactions(r.data || []); setLoaded(true);
    })();
    const ch = supabase.channel(`chat-${linkId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages", filter: `care_link_id=eq.${linkId}` }, payload => {
        if (payload.eventType === "DELETE") { setMessages(list => list.filter(x => x.id !== payload.old?.id)); return; }
        const row = payload.new;
        if (!row?.id) return;
        if (row.sender_id !== actor.id && payload.eventType === "INSERT") setTyping(false);
        // Un aggiornamento a un messaggio vecchio non caricato non deve creare un buco nell'elenco.
        setMessages(list => (list.some(x => x.id === row.id) || !oldest.current || row.created_at >= oldest.current ? mergeById(list, [{ ...row, seen: Date.now() }]) : list));
        setExtra(cur => (cur[row.id] ? { ...cur, [row.id]: { ...cur[row.id], ...row } } : cur));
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
      // «Sta scrivendo»: un segnale senza testo, non passa dal database.
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!payload?.who || payload.who === actor.id) return;
        setTyping(true);
        clearTimeout(typingOff.current);
        typingOff.current = setTimeout(() => setTyping(false), TYPING_MS);
      })
      .subscribe();
    channel.current = ch;
    return () => { active = false; channel.current = null; clearTimeout(typingOff.current); supabase.removeChannel(ch); };
  }, [linkId, actor.id, refresh]);
  useEffect(() => () => urls.current.forEach(u => URL.revokeObjectURL(u)), []);

  const sendTyping = () => {
    if (readOnly || Date.now() - lastTyping.current < 3000) return;
    lastTyping.current = Date.now();
    channel.current?.send({ type: "broadcast", event: "typing", payload: { who: actor.id } });
  };

  // Letti solo i messaggi davvero mostrati (revisione ChatGPT 12/12) e con la pagina in vista.
  const reading = useRef(new Set());
  const markRead = useCallback(async list => {
    if (readOnly || document.visibilityState !== "visible") return;
    const ids = list.filter(m => m.sender_id !== actor.id && !m.read_at && !m.pending && !isFuture(m) && !reading.current.has(m.id)).map(m => m.id);
    if (!ids.length) return;
    ids.forEach(id => reading.current.add(id));
    const now = new Date().toISOString();
    // A gruppi di 100: l'elenco degli id va nell'indirizzo della richiesta.
    for (let i = 0; i < ids.length; i += 100) {
      const chunk = ids.slice(i, i + 100);
      const { error: err } = await supabase.from("messages").update({ read_at: now }).in("id", chunk).is("read_at", null);
      if (err) { ids.slice(i).forEach(id => reading.current.delete(id)); return; }
      setMessages(cur => cur.map(m => (chunk.includes(m.id) && !m.read_at ? { ...m, read_at: now } : m)));
      await supabase.from("notifications").update({ read_at: now })
        .eq("recipient_id", actor.id).in("link", chunk.map(id => `/messaggi/${linkId}?m=${id}`)).is("read_at", null);
    }
  }, [actor.id, linkId, readOnly]);

  const patch = (id, change) => {
    setMessages(list => list.map(m => (m.id === id ? { ...m, ...change } : m)));
    setExtra(cur => (cur[id] ? { ...cur, [id]: { ...cur[id], ...change } } : cur));
  };
  const drop = id => setMessages(list => list.filter(m => m.id !== id));

  // Invia un messaggio o un post. files: foto (al massimo 6). at: ora di partenza, o null per inviare subito.
  // Torna false se non è partito: chi chiama rimette testo e foto nella casella.
  const send = async ({ body = "", files = [], replyTo = null, kind = "chat", at = null, request = false }) => {
    const id = newId();
    const text = files.length ? photoBody(files.length, body) : body.trim();
    if (!text) return false;
    setError("");
    const localPhotos = files.map(f => { const u = URL.createObjectURL(f); urls.current.push(u); return u; });
    const base = { id, care_link_id: linkId, sender_id: actor.id, body: text, ...(replyTo ? { reply_to: replyTo } : {}), ...(kind !== "chat" ? { kind } : {}), ...(request ? { is_request: true } : {}) };
    setMessages(list => mergeById(list, [{ kind: "chat", reply_to: null, ...base, created_at: at || new Date().toISOString(), pending: true, ...(localPhotos.length ? { localPhotos } : {}) }]));
    let paths = [];
    let err = null;
    try {
      if (files.length) paths = await uploadPhotos(CHAT_PHOTOS, `${linkId}/${id}`, files, i => `${i + 1}`);
      const row = { ...base, ...(at ? { created_at: at } : {}), ...(paths.length ? { photo_paths: paths } : {}) };
      ({ error: err } = await supabase.from("messages").insert(row));
      // Senza rete il messaggio resta sul telefono e parte appena torna (Nave 12/12): si vede col segno «in coda».
      if (err && !at && !files.length && isNetworkError(err) && enqueue({ key: `message:${id}`, kind: "message", args: { row } })) {
        patch(id, { queued: true });
        return true;
      }
    } catch (e) { err = e; }
    if (err) {
      removePhotos(CHAT_PHOTOS, paths);
      drop(id);
      setError(err.message === "not_image" || err.name === "InvalidStateError" || err.name === "EncodingError" ? "Una delle foto non si può leggere. Scegline un'altra."
        : `${kind === "post" ? "Post non pubblicato" : at ? "Messaggio non programmato" : "Messaggio non inviato"}. Controlla la connessione e riprova.`);
      return false;
    }
    patch(id, { pending: false, queued: false, seen: Date.now(), ...(paths.length ? { photo_paths: paths } : {}) });
    return true;
  };

  // Vocale (Nave 11/12): il file va nel bucket privato, poi parte il messaggio con la durata.
  const sendVoice = async (voice, replyTo = null) => {
    const seconds = voiceSeconds(voice.ms);
    const id = newId();
    const path = voicePath(linkId, id, voice.mime);
    const localUrl = URL.createObjectURL(voice.blob);
    urls.current.push(localUrl);
    const base = { id, care_link_id: linkId, sender_id: actor.id, body: voiceBody(seconds), audio_path: path, audio_seconds: seconds, ...(replyTo ? { reply_to: replyTo } : {}) };
    setError("");
    setMessages(list => mergeById(list, [{ kind: "chat", reply_to: null, ...base, created_at: new Date().toISOString(), pending: true, localUrl }]));
    let up = null, err = null;
    try {
      up = await supabase.storage.from(VOICE_BUCKET).upload(path, voice.blob, { contentType: baseMime(voice.mime) });
      ({ error: err } = up.error ? up : await supabase.from("messages").insert(base));
    } catch (e) { err = e; }
    if (err) {
      if (up && !up.error) removePhotos(VOICE_BUCKET, [path]);
      drop(id);
      setError("Vocale non inviato. Controlla la connessione e riprova.");
      return false;
    }
    patch(id, { pending: false, seen: Date.now() });
    return true;
  };

  // Reazione rapida: toccando la stessa si toglie, un'altra la sostituisce (una a testa).
  const react = async (m, emoji) => {
    setError("");
    const mine = reactions.find(r => r.message_id === m.id && r.profile_id === actor.id);
    const same = mine?.emoji === emoji;
    const put = row => setReactions(list => [...list.filter(r => !(r.message_id === m.id && r.profile_id === actor.id)), ...(row ? [row] : [])]);
    put(same ? null : { message_id: m.id, profile_id: actor.id, emoji });
    const q = supabase.from("message_reactions");
    const { error: err } = same
      ? await q.delete().eq("message_id", m.id).eq("profile_id", actor.id)
      : mine
        ? await q.update({ emoji }).eq("message_id", m.id).eq("profile_id", actor.id)
        : await q.insert({ message_id: m.id, care_link_id: linkId, emoji });
    if (err) { put(mine || null); setError("Reazione non salvata. Riprova."); }
  };

  // «Fatto» dell'atleta su una richiesta del coach; un secondo tocco lo toglie.
  const markDone = async m => {
    setError("");
    const value = m.done_at ? null : new Date().toISOString();
    patch(m.id, { done_at: value });
    const { error: err } = await supabase.from("messages").update({ done_at: value }).eq("id", m.id);
    if (err) { patch(m.id, { done_at: m.done_at }); setError("Non sono riuscito a segnarlo. Riprova."); }
  };
  const pin = async (m, on) => {
    setError("");
    const { error: err } = await supabase.rpc("pin_message", { msg: m.id, pin: on });
    if (err) { setError("Non sono riuscito a fissare il messaggio."); return; }
    const change = { pinned_at: on ? new Date().toISOString() : null, pinned_by: on ? actor.id : null };
    patch(m.id, change);
  };
  const cancel = async m => {
    setError("");
    const { error: err } = await supabase.from("messages").delete().eq("id", m.id);
    if (err) { setError("Non sono riuscito ad annullare l'invio."); return; }
    removePhotos(CHAT_PHOTOS, m.photo_paths);
    drop(m.id);
  };
  const edit = async (m, text) => {
    setError("");
    const body = m.photo_paths?.length ? photoBody(m.photo_paths.length, text) : text.trim();
    if (!body) return false;
    if (body === m.body) return true;
    const { error: err } = await supabase.rpc("edit_message", { msg: m.id, new_body: body });
    if (err) { setError("Modifica non salvata. Un messaggio si corregge entro 15 minuti dall'invio."); return false; }
    patch(m.id, { body, edited_at: isFuture(m) ? null : new Date().toISOString() });
    return true;
  };
  const remove = async m => {
    setError("");
    const { error: err } = await supabase.rpc("delete_message", { msg: m.id });
    if (err) { setError("Messaggio non eliminato. Si può fare entro 24 ore dall'invio."); return false; }
    removePhotos(CHAT_PHOTOS, m.photo_paths);
    if (m.audio_path) removePhotos(VOICE_BUCKET, [m.audio_path]);
    if (isFuture(m)) { drop(m.id); return true; }
    patch(m.id, { body: "Messaggio eliminato", deleted_at: new Date().toISOString(), edited_at: null, photo_paths: null, localPhotos: null, audio_path: null, audio_seconds: null, context: null, pinned_at: null, is_request: false });
    setReactions(list => list.filter(r => r.message_id !== m.id));
    return true;
  };

  const byId = useMemo(() => ({ ...extra, ...Object.fromEntries(messages.map(m => [m.id, m])) }), [extra, messages]);
  return {
    link, messages, byId, since, reactions, loaded, hasOlder, morePosts, error, setError, typing, readOnly,
    loadOlder, loadOlderPosts, loadPost, fetchOne, searchAll, markRead, sendTyping, send, sendVoice, react, markDone, pin, cancel, edit, remove,
  };
}
