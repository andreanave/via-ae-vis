import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Check, ChartBarBig, ImagePlus, Lock, MessageCircle, Pin, PinOff, Plus, Send, Trash2, Trophy, X } from "lucide-react";
import { cleanOptions, pollTally, votesLabel } from "../../lib/poll.js";
import "../../styles/comunicati-1112.css";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { initials } from "../../lib/format.js";
import Band from "../../ui/Band.jsx";
import {
  communityMembers, communityPhotoUrl, loadFeed, myCommunities, shownName, uploadCommunityPhoto,
} from "./communityApi.js";

const when = iso => {
  const d = new Date(iso);
  const mins = Math.round((Date.now() - d.getTime()) / 60000);
  if (mins < 1) return "ora";
  if (mins < 60) return `${mins} min fa`;
  if (d.toDateString() === new Date().toDateString()) return d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  return d.toLocaleDateString("it-IT", { day: "numeric", month: "short" });
};

// Community dello studio (Nave 7/12): il canale dello studio. Il coach pubblica per tutti gli iscritti,
// gli atleti commentano e mettono 💪. Niente chat privata tra atleti.
// Colore fisso per persona, come i nomi nei gruppi di Telegram (Nave 19/12).
const hueOf = id => { let h = 0; for (const ch of String(id || "")) h = (h * 31 + ch.charCodeAt(0)) % 360; return h; };

export default function CommunityPage() {
  const actor = useActor();
  const [params] = useSearchParams();
  const [communities, setCommunities] = useState(null);
  const [studioId, setStudioId] = useState(null);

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

  if (communities === null) return <p className="muted">Caricamento…</p>;
  if (!community) {
    return (
      <section className="hf-page">
        <Band back={{ to: "/messaggi", label: "Chat" }} eyebrow="Community" title="Community dello studio" />
        <div className="hf-cards">
          <div className="notice">
            {actor.assisting
              ? "La community non si apre in modalità assistenza."
              : "La community non è attiva per te. Ti iscrive il tuo coach: chiediglielo se vuoi entrare."}
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="hf-page community">
      <Band back={community.level === "staff" ? undefined : { to: "/messaggi", label: "Chat" }} eyebrow="Community" title={community.name}
        sub={community.level === "staff" ? "Quello che pubblichi arriva a tutti gli atleti iscritti, che possono commentare." : "Il canale del tuo studio: novità del coach, risultati e commenti."}>
        {communities.length > 1 && (
          <select className="input community-pick" aria-label="Quale community" value={studioId} onChange={e => setStudioId(e.target.value)}>
            {communities.map(c => <option key={c.studio_id} value={c.studio_id}>{c.name}</option>)}
          </select>
        )}
      </Band>
      <div className="hf-cards">
        <Feed community={community} focusPost={params.get("post")} />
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
  const canPost = isStaff || community.level === "poster";
  const readOnly = actor.assisting;
  const members = useMembers(studioId);
  const [feed, setFeed] = useState(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useDraft(`community.${studioId}`);
  const [kind, setKind] = useState("post");
  const [photo, setPhoto] = useState(null); // File
  const [preview, setPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState(["", ""]);
  const [multi, setMulti] = useState(false);
  const fileRef = useRef(null);
  const isPoll = kind === "poll";
  const pollOptions = cleanOptions(options);
  const ready = isPoll ? draft.trim() && pollOptions.length >= 2 : draft.trim() || photo;

  const reload = useCallback(() => loadFeed(studioId).then(setFeed).catch(() => setError("Non riesco a caricare la bacheca.")), [studioId]);
  useEffect(() => { reload(); }, [reload]);
  // Aprendo il canale, le sue notifiche si segnano come lette.
  useEffect(() => {
    if (readOnly) return;
    supabase.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("recipient_id", actor.id).eq("kind", "community").is("read_at", null).then(() => {});
  }, [actor.id, readOnly, studioId]);
  useEffect(() => {
    let t;
    const soon = () => { clearTimeout(t); t = setTimeout(reload, 400); };
    const channel = supabase.channel(`community-${studioId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts", filter: `studio_id=eq.${studioId}` }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_comments" }, soon)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_poll_votes" }, soon)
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
    if (busy || !ready) return;
    setBusy(true); setError("");
    try {
      const photo_path = photo && !isPoll ? await uploadCommunityPhoto(studioId, actor.id, photo) : null;
      const { error: err } = await supabase.from("community_posts")
        .insert({ studio_id: studioId, author_id: actor.id, kind, body: draft.trim(), photo_path,
          ...(isPoll ? { poll_options: pollOptions, poll_multi: multi } : {}) });
      if (err) throw err;
      setDraft(""); setPhoto(null); setKind("post"); setOptions(["", ""]); setMulti(false);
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
  // Voto a un tocco: toccare la propria risposta la toglie; con una scelta sola, un'altra risposta sostituisce.
  const vote = async (post, option, on) => {
    setFeed(f => {
      const others = f.votes.filter(v => !(v.post_id === post.id && v.profile_id === actor.id && (v.option === option || !post.poll_multi)));
      const mineBefore = f.votes.filter(v => v.post_id === post.id && v.profile_id === actor.id).map(v => v.option);
      const results = f.results.map(r => (r.post_id !== post.id ? r
        : { ...r, votes: r.votes - (mineBefore.includes(r.option) && (r.option === option || !post.poll_multi) ? 1 : 0) + (on && r.option === option ? 1 : 0) }));
      if (on && !results.some(r => r.post_id === post.id && r.option === option)) results.push({ post_id: post.id, option, votes: 1 });
      return { ...f, votes: on ? [...others, { post_id: post.id, profile_id: actor.id, option }] : others, results };
    });
    const q = on
      ? supabase.from("community_poll_votes").insert({ post_id: post.id, profile_id: actor.id, option })
      : supabase.from("community_poll_votes").delete().eq("post_id", post.id).eq("profile_id", actor.id).eq("option", option);
    const { error: err } = await q;
    if (err) setError("Voto non registrato: il sondaggio potrebbe essere chiuso.");
    reload();
  };
  const closePoll = async post => {
    const { error: err } = await supabase.from("community_posts").update({ poll_closes_at: new Date().toISOString() }).eq("id", post.id);
    if (err) { setError("Non sono riuscito a chiudere il sondaggio."); return; }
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
      {canPost && !readOnly && (
        <form className={`hf-card community-new${draft || kind !== "post" || photo ? " open" : ""}`} onSubmit={publish}>
          <label htmlFor="community-new" className="sr-only">Nuovo post nella community</label>
          <textarea id="community-new" className="input" rows={draft || kind !== "post" || photo ? 3 : 1} value={draft} onChange={e => setDraft(e.target.value)}
            placeholder={isPoll ? "La domanda del sondaggio, per esempio: che orario preferite domenica?" : kind === "result" ? "Il risultato da festeggiare: un record, un obiettivo raggiunto, un prima e dopo" : isStaff ? "Scrivi a tutti gli iscritti dello studio" : "Condividi qualcosa con lo studio"} />
          {isPoll && (
            <div className="poll-compose">
              {options.map((o, i) => (
                <div key={i} className="poll-compose-row">
                  <input className="input" aria-label={`Risposta ${i + 1}`} placeholder={`Risposta ${i + 1}`} maxLength={120} value={o}
                    onChange={e => setOptions(list => list.map((x, j) => (j === i ? e.target.value : x)))} />
                  {options.length > 2 && (
                    <button type="button" className="icon-btn" aria-label={`Togli la risposta ${i + 1}`} onClick={() => setOptions(list => list.filter((_, j) => j !== i))}>
                      <X size={18} strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              ))}
              <div className="poll-compose-row">
                {options.length < 6 && (
                  <button type="button" className="btn ghost sm" onClick={() => setOptions(list => [...list, ""])}><Plus size={16} aria-hidden="true" />Risposta</button>
                )}
                <label className="poll-multi"><input type="checkbox" role="switch" className="ios-switch" checked={multi} onChange={e => setMulti(e.target.checked)} />Più risposte</label>
              </div>
            </div>
          )}
          {preview && !isPoll && (
            <div className="community-preview">
              <img src={preview} alt="Foto scelta per il post" />
              <button type="button" className="icon-btn" aria-label="Togli la foto" onClick={() => setPhoto(null)}><X size={18} strokeWidth={1.75} /></button>
            </div>
          )}
          <div className="community-new-row">
            <input ref={fileRef} type="file" accept="image/*" hidden onChange={e => { setPhoto(e.target.files?.[0] || null); e.target.value = ""; }} />
            {!isPoll && (
              <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>
                <ImagePlus size={20} strokeWidth={1.5} aria-hidden="true" />Foto
              </button>
            )}
            {!isPoll && (
              <button type="button" className={`btn ${kind === "result" ? "secondary" : "ghost"}`} aria-pressed={kind === "result"}
                onClick={() => setKind(kind === "result" ? "post" : "result")}>
                <Trophy size={20} strokeWidth={1.5} aria-hidden="true" />Risultato
              </button>
            )}
            {isStaff && (
              <button type="button" className={`btn ${isPoll ? "secondary" : "ghost"}`} aria-pressed={isPoll}
                onClick={() => setKind(isPoll ? "post" : "poll")}>
                <ChartBarBig size={20} strokeWidth={1.5} aria-hidden="true" />Sondaggio
              </button>
            )}
            <button type="submit" className="btn" disabled={busy || !ready}>{busy ? "Pubblico…" : "Pubblica"}</button>
          </div>
        </form>
      )}
      <div className="community-posts">
      {error && <div className="notice error" role="alert">{error}</div>}
      {feed === null && <p className="muted">Caricamento…</p>}
      {feed && posts.length === 0 && (
        <div className="notice">{canPost ? "Ancora nessun post. Scrivi il primo: arriva a tutti gli iscritti." : "Ancora nessun post dal tuo studio."}</div>
      )}
      {posts.map(p => (
        <Post key={p.id} post={p} actorId={actor.id} nameOf={nameOf} fullOf={id => shownName(byId[id])} isStaffOf={id => byId[id]?.level === "staff"}
          comments={feed.comments.filter(c => c.post_id === p.id)}
          cheers={feed.cheers.filter(c => c.post_id === p.id)}
          votes={feed.votes.filter(v => v.post_id === p.id)} results={feed.results.filter(r => r.post_id === p.id)}
          onVote={vote} onClosePoll={closePoll}
          canWrite={!readOnly} canModerate={!readOnly && (isStaff || p.author_id === actor.id)} isStaff={isStaff && !readOnly}
          onCheer={cheer} onComment={comment} onRemove={remove} onRemoveComment={removeComment} onPin={pin}
          open={focusPost === p.id} />
      ))}
      </div>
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

// Il sondaggio dentro il post: le risposte sono pulsanti, la barra mostra quanti l'hanno scelta.
function Poll({ post: p, votes, results, actorId, canWrite, isStaff, nameOf, onVote, onClose }) {
  const [who, setWho] = useState(false);
  const closed = Boolean(p.poll_closes_at && new Date(p.poll_closes_at) <= new Date());
  const mine = votes.filter(v => v.profile_id === actorId).map(v => v.option);
  const tally = pollTally(p.poll_options, results, mine);
  const canVote = canWrite && !closed;
  return (
    <div className="poll" role="group" aria-label="Sondaggio">
      <ul className="poll-options">
        {tally.rows.map(r => (
          <li key={r.i}>
            <button type="button" className={`poll-option${r.mine ? " mine" : ""}${r.lead && closed ? " lead" : ""}`} aria-pressed={r.mine} disabled={!canVote}
              onClick={() => onVote(p, r.i, !r.mine)}>
              <span className="poll-bar" style={{ width: `${r.pct}%` }} aria-hidden="true" />
              <span className="poll-label">{r.mine && <Check size={16} strokeWidth={2.25} aria-hidden="true" />}{r.label}</span>
              <span className="poll-pct num">{tally.total ? `${r.pct}%` : ""}</span>
            </button>
            {isStaff && who && (
              <small className="poll-who muted">{votes.filter(v => v.option === r.i).map(v => nameOf(v.profile_id)).join(", ") || "Nessuno"}</small>
            )}
          </li>
        ))}
      </ul>
      <p className="poll-foot muted">
        {votesLabel(tally.total)}{p.poll_multi ? " · più risposte" : ""}
        {closed ? <> · <Lock size={13} aria-hidden="true" /> chiuso</> : canVote ? " · tocca per votare" : ""}
        {isStaff && tally.total > 0 && <> · <button type="button" className="btn link" onClick={() => setWho(w => !w)}>{who ? "Nascondi chi ha votato" : "Chi ha votato"}</button></>}
        {isStaff && !closed && <> · <button type="button" className="btn link" onClick={() => onClose(p)}>Chiudi il sondaggio</button></>}
      </p>
    </div>
  );
}

function Post({ post: p, votes = [], results = [], onVote, onClosePoll, actorId, nameOf, fullOf, isStaffOf, comments, cheers, canWrite, canModerate, isStaff, onCheer, onComment, onRemove, onRemoveComment, onPin, open }) {
  const [showAll, setShowAll] = useState(open);
  // Il campo del commento si apre toccando «Commenta»: un campo aperto sotto ogni post riempiva lo schermo (22/12).
  const [writing, setWriting] = useState(false);
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const mine = cheers.some(c => c.profile_id === actorId);
  const shown = showAll ? comments : comments.slice(-2);
  const submit = async e => {
    e.preventDefault();
    if (!reply.trim() || sending) return;
    setSending(true);
    if (await onComment(p, reply.trim())) { setReply(""); setWriting(false); }
    setSending(false);
  };
  return (
    <article id={`post-${p.id}`} className={`post community-post${p.kind === "result" ? " result" : ""}${p.pinned ? " pinned" : ""}`}>
      <header className="community-head">
        <span className="avatar sm community-avatar" aria-hidden="true" style={{ "--hue": hueOf(p.author_id) }}>{initials(fullOf(p.author_id))}</span>
        <span className="community-who">
          <strong>{nameOf(p.author_id)}</strong>
          {isStaffOf(p.author_id) && <span className="community-tag">Coach</span>}
          <small className="muted num">{when(p.created_at)}</small>
        </span>
        {p.pinned && <Pin size={16} strokeWidth={1.75} className="community-pin" aria-label="Fissato in alto" />}
      </header>
      {p.kind === "poll" && <span className="community-result poll-tag"><ChartBarBig size={14} strokeWidth={2} aria-hidden="true" />Sondaggio</span>}
      {p.kind === "result" && <span className="community-result"><Trophy size={14} strokeWidth={2} aria-hidden="true" />Risultato</span>}
      {p.body && <p className="post-body pre">{p.body}</p>}
      {p.photo_path && <Photo path={p.photo_path} />}
      {p.kind === "poll" && (
        <Poll post={p} votes={votes} results={results} actorId={actorId} canWrite={canWrite} isStaff={isStaff}
          nameOf={nameOf} onVote={onVote} onClose={onClosePoll} />
      )}
      <div className="community-actions">
        <button type="button" className={`btn ghost sm cheer${mine ? " on" : ""}`} aria-pressed={mine} disabled={!canWrite}
          onClick={() => onCheer(p, !mine)} aria-label={`Forza${cheers.length ? `, ${cheers.length}` : ""}`}>
          <span aria-hidden="true">💪</span>{cheers.length > 0 && <span className="num">{cheers.length}</span>}
        </button>
        <button type="button" className="btn ghost sm community-count" disabled={!canWrite} aria-expanded={writing}
          aria-label={`Commenta${comments.length ? `, ${comments.length} ${comments.length === 1 ? "commento" : "commenti"}` : ""}`} onClick={() => setWriting(w => !w)}>
          <MessageCircle size={16} strokeWidth={1.75} aria-hidden="true" />{comments.length > 0 ? <span className="num">{comments.length}</span> : "Commenta"}
        </button>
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
            <li key={c.id} className={`cm${c.author_id === actorId ? " mine" : ""}`}>
              <span className="cm-avatar" aria-hidden="true" style={{ "--hue": hueOf(c.author_id) }}>{initials(fullOf(c.author_id))}</span>
              <span className="cm-bubble">
                <strong style={{ "--hue": hueOf(c.author_id) }}>{nameOf(c.author_id)}</strong>
                <span className="cm-text">{c.body}</span>
                <small className="cm-foot"><span className="num">{when(c.created_at)}</span>
                  {canWrite && (isStaff || c.author_id === actorId) && (
                    <button type="button" className="btn link community-del" onClick={() => onRemoveComment(c)}>Elimina</button>
                  )}</small>
              </span>
            </li>
          ))}
        </ul>
      )}
      {canWrite && writing && (
        <form className="post-reply" onSubmit={submit}>
          <input className="input" autoFocus aria-label="Scrivi un commento" placeholder="Commenta…" value={reply} onChange={e => setReply(e.target.value)} />
          <button type="submit" className="btn ghost" aria-label="Invia il commento" disabled={!reply.trim() || sending}>
            <Send size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </form>
      )}
    </article>
  );
}
