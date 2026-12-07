import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ChevronRight, ImagePlus, MessageCircle, Pin, PinOff, Send, Trash2, Trophy, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { initials } from "../../lib/format.js";
import Band from "../../ui/Band.jsx";
import {
  communityMembers, communityPhotoUrl, conversationsOf, loadFeed, myCommunities, shownName, uploadCommunityPhoto,
} from "./communityApi.js";

const when = iso => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "ora";
  if (mins < 60) return `${mins} min fa`;
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
};

// Community dello studio (Nave 7/12): bacheca condivisa tra le persone dello stesso studio/palestra
// e, per chi ha la chat accesa dal coach, messaggi privati tra atleti.
export default function CommunityPage() {
  const actor = useActor();
  const [params, setParams] = useSearchParams();
  const [communities, setCommunities] = useState(null);
  const [studioId, setStudioId] = useState(null);
  const view = params.get("vista") === "persone" ? "persone" : "bacheca";

  useEffect(() => {
    let active = true;
    myCommunities().then(list => {
      if (!active) return;
      setCommunities(list);
      setStudioId(s => s || list[0]?.studio_id || null);
    }).catch(() => active && setCommunities([]));
    return () => { active = false; };
  }, [actor.id]);

  const community = communities?.find(c => c.studio_id === studioId);
  const setView = v => setParams(v === "bacheca" ? {} : { vista: v }, { replace: true });

  if (communities === null) return <p className="muted">Caricamento…</p>;
  if (!community) {
    return (
      <section className="hf-page">
        <Band back={{ to: "/messaggi", label: "Chat" }} eyebrow="Community" title="Community dello studio" />
        <div className="hf-cards">
          <div className="notice">
            {actor.assisting
              ? "La community non si apre in modalità assistenza."
              : "La community non è attiva per te. La accende il tuo coach: chiedigli se vuoi entrare."}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="hf-page community">
      <Band back={{ to: "/messaggi", label: "Chat" }} eyebrow="Community" title={community.name}
        sub={community.level === "staff" ? "Qui scrivono gli atleti a cui hai acceso la community. Puoi fissare e togliere i post." : "La vedono solo le persone del tuo studio."}>
        {communities.length > 1 && (
          <select className="input community-pick" aria-label="Quale community" value={studioId} onChange={e => setStudioId(e.target.value)}>
            {communities.map(c => <option key={c.studio_id} value={c.studio_id}>{c.name}</option>)}
          </select>
        )}
        <div className="seg sm community-tabs" role="tablist" aria-label="Sezione della community">
          <button type="button" role="tab" className="seg-btn" aria-selected={view === "bacheca"} onClick={() => setView("bacheca")}>Bacheca</button>
          <button type="button" role="tab" className="seg-btn" aria-selected={view === "persone"} onClick={() => setView("persone")}>Persone</button>
        </div>
      </Band>
      <div className="hf-cards">
        {view === "bacheca"
          ? <Feed community={community} focusPost={params.get("post")} />
          : <People community={community} />}
      </div>
    </section>
  );
}

function useMembers(studioId) {
  const [members, setMembers] = useState([]);
  useEffect(() => {
    let active = true;
    communityMembers(studioId).then(m => active && setMembers(m)).catch(() => {});
    return () => { active = false; };
  }, [studioId]);
  return members;
}

function Feed({ community, focusPost }) {
  const actor = useActor();
  const studioId = community.studio_id;
  const isStaff = community.level === "staff";
  const readOnly = actor.assisting;
  const members = useMembers(studioId);
  const [feed, setFeed] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useDraft(`community.${studioId}`);
  const [kind, setKind] = useState("post");
  const [photo, setPhoto] = useState(null); // File
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const reload = useCallback(() => loadFeed(studioId).then(setFeed).catch(() => setError("Non riesco a caricare la bacheca.")), [studioId]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    let t;
    const soon = () => { clearTimeout(t); t = setTimeout(reload, 400); };
    const channel = supabase.channel(`community-${studioId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts", filter: `studio_id=eq.${studioId}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_comments" }, soon)
      .subscribe();
    return () => { clearTimeout(t); supabase.removeChannel(channel); };
  }, [studioId, reload]);
  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  // Dalla notifica (?post=id): porta al post.
  const focused = useRef(null);
  useEffect(() => {
    if (!focusPost || !feed || focused.current === focusPost) return;
    focused.current = focusPost;
    setTimeout(() => {
      const el = document.getElementById(`post-${focusPost}`);
      el?.scrollIntoView({ block: "center" });
      el?.classList.add("flash");
    }, 80);
  }, [focusPost, feed]);

  const byId = Object.fromEntries(members.map(m => [m.profile_id, m]));
  const nameOf = id => (id === actor.id ? "Tu" : shownName(byId[id]));

  const publish = async e => {
    e.preventDefault();
    if (busy || (!draft.trim() && !photo)) return;
    setBusy(true); setError("");
    try {
      const photo_path = photo ? await uploadCommunityPhoto(studioId, actor.id, photo) : null;
      const { error: err } = await supabase.from("community_posts")
        .insert({ studio_id: studioId, author_id: actor.id, kind, body: draft.trim(), photo_path });
      if (err) throw err;
      setDraft(""); setPhoto(null); setKind("post");
      await reload();
    } catch {
      setError("Post non pubblicato. Controlla la connessione e riprova.");
    } finally {
      setBusy(false);
    }
  };

  const cheer = async (post, on) => {
    setFeed(f => ({ ...f, cheers: on ? [...f.cheers, { post_id: post.id, profile_id: actor.id }] : f.cheers.filter(c => !(c.post_id === post.id && c.profile_id === actor.id)) }));
    const q = on
      ? supabase.from("community_cheers").insert({ post_id: post.id, profile_id: actor.id })
      : supabase.from("community_cheers").delete().eq("post_id", post.id).eq("profile_id", actor.id);
    const { error: err } = await q;
    if (err) reload();
  };
  const comment = async (post, body) => {
    const { error: err } = await supabase.from("community_comments").insert({ post_id: post.id, author_id: actor.id, body });
    if (err) { setError("Commento non inviato. Riprova."); return false; }
    await reload();
    return true;
  };
  const remove = async post => {
    const { error: err } = await supabase.from("community_posts").delete().eq("id", post.id);
    if (err) { setError("Non sono riuscito a eliminare il post."); return; }
    if (post.photo_path) await supabase.storage.from("community").remove([post.photo_path]);
    reload();
  };
  const removeComment = async c => {
    const { error: err } = await supabase.from("community_comments").delete().eq("id", c.id);
    if (err) { setError("Non sono riuscito a eliminare il commento."); return; }
    reload();
  };
  const pin = async (post, on) => {
    const { error: err } = await supabase.from("community_posts").update({ pinned: on }).eq("id", post.id);
    if (err) { setError("Non sono riuscito a fissare il post."); return; }
    reload();
  };

  const posts = (feed?.posts || []).slice().sort((a, b) => (b.pinned - a.pinned) || b.created_at.localeCompare(a.created_at));

  return (
    <div className="posts community-feed">
      {!readOnly && (
        <form className="hf-card community-new" onSubmit={publish}>
          <label htmlFor="community-new" className="sr-only">Nuovo post nella community</label>
          <textarea id="community-new" className="input" rows={3} value={draft} onChange={e => setDraft(e.target.value)}
            placeholder={kind === "result" ? "Il tuo risultato: un record, un obiettivo raggiunto, un prima e dopo" : "Scrivi qualcosa alle persone dello studio"} />
          {preview && (
            <div className="community-preview">
              <img src={preview} alt="Foto scelta per il post" />
              <button type="button" className="icon-btn" aria-label="Togli la foto" onClick={() => setPhoto(null)}><X size={18} strokeWidth={1.75} /></button>
            </div>
          )}
          <div className="community-new-row">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { setPhoto(e.target.files?.[0] || null); e.target.value = ""; }} />
            <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>
              <ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />Foto
            </button>
            <button type="button" className={`btn ${kind === "result" ? "secondary" : "ghost"}`} aria-pressed={kind === "result"}
              onClick={() => setKind(kind === "result" ? "post" : "result")}>
              <Trophy size={20} strokeWidth={1.5} aria-hidden="true" />Risultato
            </button>
            <button type="submit" className="btn" disabled={busy || (!draft.trim() && !photo)}>{busy ? "Pubblico…" : "Pubblica"}</button>
          </div>
        </form>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {feed === null && <p className="muted">Caricamento…</p>}
      {feed && posts.length === 0 && (
        <div className="notice">Ancora niente in bacheca. Inizia tu: un allenamento, una ricetta, un risultato.</div>
      )}
      {posts.map(p => (
        <Post key={p.id} post={p} actorId={actor.id} nameOf={nameOf} isStaffOf={id => byId[id]?.level === "staff"}
          comments={feed.comments.filter(c => c.post_id === p.id)}
          cheers={feed.cheers.filter(c => c.post_id === p.id)}
          canWrite={!readOnly} canModerate={!readOnly && (isStaff || p.author_id === actor.id)} isStaff={isStaff && !readOnly}
          onCheer={cheer} onComment={comment} onRemove={remove} onRemoveComment={removeComment} onPin={pin}
          open={focusPost === p.id} />
      ))}
    </div>
  );
}

function Photo({ path }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let active = true;
    communityPhotoUrl(path).then(u => active && setUrl(u)).catch(() => {});
    return () => { active = false; };
  }, [path]);
  return <div className="community-photo">{url ? <img src={url} alt="Foto del post" loading="lazy" /> : null}</div>;
}

function Post({ post: p, actorId, nameOf, isStaffOf, comments, cheers, canWrite, canModerate, isStaff, onCheer, onComment, onRemove, onRemoveComment, onPin, open }) {
  const [showAll, setShowAll] = useState(open);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const mine = cheers.some(c => c.profile_id === actorId);
  const shown = showAll ? comments : comments.slice(-2);
  const submit = async e => {
    e.preventDefault();
    if (!reply.trim() || sending) return;
    setSending(true);
    if (await onComment(p, reply.trim())) setReply("");
    setSending(false);
  };
  return (
    <article id={`post-${p.id}`} className={`post community-post${p.kind === "result" ? " result" : ""}${p.pinned ? " pinned" : ""}`}>
      <header className="community-head">
        <span className="avatar sm" aria-hidden="true">{initials(nameOf(p.author_id))}</span>
        <span className="community-who">
          <strong>{nameOf(p.author_id)}</strong>
          {isStaffOf(p.author_id) && <span className="community-tag">Coach</span>}
          <small className="muted num">{when(p.created_at)}</small>
        </span>
        {p.pinned && <Pin size={16} strokeWidth={1.75} className="community-pin" aria-label="Fissato in alto" />}
      </header>
      {p.kind === "result" && <span className="community-result"><Trophy size={14} strokeWidth={2} aria-hidden="true" />Risultato</span>}
      {p.body && <p className="post-body pre">{p.body}</p>}
      {p.photo_path && <Photo path={p.photo_path} />}
      <div className="community-actions">
        <button type="button" className={`btn ghost sm cheer${mine ? " on" : ""}`} aria-pressed={mine} disabled={!canWrite}
          onClick={() => onCheer(p, !mine)} aria-label={`Forza${cheers.length ? `, ${cheers.length}` : ""}`}>
          <span aria-hidden="true">💪</span>{cheers.length > 0 && <span className="num">{cheers.length}</span>}
        </button>
        <span className="muted community-count"><MessageCircle size={16} strokeWidth={1.5} aria-hidden="true" />
          <span className="num">{comments.length}</span></span>
        <span className="community-spacer" />
        {isStaff && (
          <button type="button" className="btn ghost sm" onClick={() => onPin(p, !p.pinned)}>
            {p.pinned ? <><PinOff size={16} strokeWidth={1.5} aria-hidden="true" />Togli</> : <><Pin size={16} strokeWidth={1.5} aria-hidden="true" />Fissa</>}
          </button>
        )}
        {canModerate && !confirmDel && (
          <button type="button" className="icon-btn" aria-label="Elimina il post" onClick={() => setConfirmDel(true)}>
            <Trash2 size={18} strokeWidth={1.5} />
          </button>
        )}
        {canModerate && confirmDel && (
          <span className="community-confirm">
            <button type="button" className="btn ghost sm" onClick={() => setConfirmDel(false)}>Annulla</button>
            <button type="button" className="btn danger sm" onClick={() => onRemove(p)}>Elimina</button>
          </span>
        )}
      </div>
      {comments.length > shown.length && (
        <button type="button" className="btn link" onClick={() => setShowAll(true)}>Mostra tutti i {comments.length} commenti</button>
      )}
      {shown.length > 0 && (
        <ul className="post-replies">
          {shown.map(c => (
            <li key={c.id}>
              <strong>{nameOf(c.author_id)}</strong> {c.body} <span className="muted num">· {when(c.created_at)}</span>
              {canWrite && (isStaff || c.author_id === actorId) && (
                <button type="button" className="btn link community-del" onClick={() => onRemoveComment(c)}>Elimina</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {canWrite && (
        <form className="post-reply" onSubmit={submit}>
          <input className="input" aria-label="Scrivi un commento" placeholder="Commenta…" value={reply} onChange={e => setReply(e.target.value)} />
          <button type="submit" className="btn ghost" aria-label="Invia il commento" disabled={!reply.trim() || sending}>
            <Send size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </form>
      )}
    </article>
  );
}

function People({ community }) {
  const actor = useActor();
  const members = useMembers(community.studio_id);
  const [convos, setConvos] = useState([]);
  const canChat = community.level === "chat";
  useEffect(() => {
    if (!canChat) return;
    let active = true;
    supabase.from("community_messages").select("sender_id, recipient_id, body, created_at, read_at")
      .eq("studio_id", community.studio_id).order("created_at", { ascending: false }).limit(500)
      .then(({ data }) => active && setConvos(conversationsOf(data || [], actor.id)));
    return () => { active = false; };
  }, [canChat, community.studio_id, actor.id]);
  const convoOf = id => convos.find(c => c.other === id);
  const others = members.filter(m => m.profile_id !== actor.id);
  const staff = others.filter(m => m.level === "staff");
  const athletes = others.filter(m => m.level !== "staff")
    .sort((a, b) => (convoOf(b.profile_id)?.last.created_at || "").localeCompare(convoOf(a.profile_id)?.last.created_at || ""));

  const row = m => {
    const c = convoOf(m.profile_id);
    const chattable = canChat && m.level === "chat";
    const inner = (
      <>
        <span className="avatar" aria-hidden="true">{initials(shownName(m))}</span>
        <span className="convo-text">
          <span className="convo-name">{shownName(m)}</span>
          <span className="muted convo-last">
            {c ? `${c.last.sender_id === actor.id ? "Tu: " : ""}${c.last.body}` : m.level === "staff" ? "Coach dello studio" : chattable ? "Scrivi un messaggio" : "Nella bacheca"}
          </span>
        </span>
        {c?.unread > 0 && <span className="badge" aria-label={`${c.unread} da leggere`}>{c.unread}</span>}
        {chattable && <ChevronRight strokeWidth={1.5} color="var(--text-2)" aria-hidden="true" />}
      </>
    );
    return (
      <li key={m.profile_id} className={`convo${c?.unread ? " unread" : ""}`}>
        {chattable ? <Link to={`/community/chat/${m.profile_id}?studio=${community.studio_id}`}>{inner}</Link> : <div className="convo-static">{inner}</div>}
      </li>
    );
  };

  return (
    <div className="hf-card stack community-people" style={{ gap: "1rem" }}>
      {community.level === "feed" && (
        <p className="muted hint">I messaggi privati con gli altri atleti si attivano se il coach accende la chat per te.</p>
      )}
      {staff.length > 0 && (<><h2 className="panel-title">Coach</h2><ul className="lines">{staff.map(row)}</ul></>)}
      <h2 className="panel-title">Atleti{athletes.length ? ` · ${athletes.length}` : ""}</h2>
      {athletes.length === 0
        ? <p className="muted">Per ora nessun altro atleta. Il coach può accendere la community dalla scheda di ogni atleta.</p>
        : <ul className="lines">{athletes.map(row)}</ul>}
    </div>
  );
}
