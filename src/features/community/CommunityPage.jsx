import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChartBarBig, Check, Copy, ImagePlus, Lock, Pencil, Pin, PinOff, Send, Trash2, Trophy } from "lucide-react";
import { pollTally, votesLabel } from "../../lib/poll.js";
import "../../styles/comunicati-1112.css";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { COMMUNITY_PHOTOS, removePhotos, uploadPhotos } from "../../lib/photos.js";
import { reactionSummary } from "../../lib/chatTools.js";
import Avatar from "../../ui/Avatar.jsx";
import Band from "../../ui/Band.jsx";
import ConfirmSheet from "../../ui/ConfirmSheet.jsx";
import PostCard, { POST_WORDS, copyText } from "./PostCard.jsx";
import PostComposer, { EditTextSheet } from "./PostComposer.jsx";
import { FEED_PAGE, communityMembers, loadFeed, myCommunities, photosOf, shownName } from "./communityApi.js";

// Community dello studio (Nave 7/12): il canale dello studio. Il coach pubblica per tutti gli iscritti,
// gli atleti commentano e reagiscono. Niente chat privata tra atleti.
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
        sub={community.level === "staff" ? "Quello che pubblichi arriva a tutti gli atleti iscritti, che possono commentare e reagire." : "Il canale del tuo studio: novità del coach, risultati e commenti."}>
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

const FILTERS = [["all", "Tutti"], ["result", "Risultati"], ["poll", "Sondaggi"], ["photo", "Foto"]];

function Feed({ community, focusPost }) {
  const actor = useActor();
  const me = actor.id;
  const studioId = community.studio_id;
  const readOnly = actor.assisting;
  const isStaff = community.level === "staff";
  const canPost = !readOnly && (isStaff || community.level === "poster");
  const members = useMembers(studioId);
  const [feed, setFeed] = useState(null);
  const [size, setSize] = useState(FEED_PAGE);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [composing, setComposing] = useState(null); // null | tipo di post con cui si apre
  const [editing, setEditing] = useState(null); // { type: post | comment, row }
  const [deleting, setDeleting] = useState(null);
  const [, setTick] = useState(0);

  const reload = useCallback(() => loadFeed(studioId, size, focusPost).then(f => { setFeed(f); }).catch(() => setError("Non riesco a caricare la bacheca. Controlla la connessione.")), [studioId, size, focusPost]);
  useEffect(() => { reload(); }, [reload]);
  // Aprendo il canale, le sue notifiche si segnano come lette.
  useEffect(() => {
    if (readOnly) return;
    supabase.from("notifications").update({ read_at: new Date().toISOString() })
      .eq("recipient_id", me).eq("kind", "community").is("read_at", null).then(() => {});
  }, [me, readOnly, studioId]);
  useEffect(() => {
    let t;
    const soon = () => { clearTimeout(t); t = setTimeout(reload, 400); };
    const channel = supabase.channel(`community-${studioId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "community_posts", filter: `studio_id=eq.${studioId}` }, soon);
    for (const table of ["community_comments", "community_poll_votes", "community_cheers", "community_comment_likes"]) channel.on("postgres_changes", { event: "*", schema: "public", table }, soon);
    channel.subscribe();
    // I post programmati compaiono alla loro ora anche a pagina aperta.
    const again = () => { if (document.visibilityState === "visible") { setTick(x => x + 1); soon(); } };
    const timer = setInterval(again, 60000);
    document.addEventListener("visibilitychange", again);
    return () => { clearTimeout(t); clearInterval(timer); document.removeEventListener("visibilitychange", again); supabase.removeChannel(channel); };
  }, [studioId, reload]);

  // Dalla notifica (?post=id): porta al post.
  const focused = useRef(null);
  useEffect(() => {
    if (!focusPost || !feed || focused.current === focusPost) return;
    focused.current = focusPost;
    setFilter("all");
    setTimeout(() => {
      const el = document.getElementById(`post-${focusPost}`);
      el?.scrollIntoView({ block: "start" });
      el?.classList.add("flash");
    }, 120);
  }, [focusPost, feed]);

  const byId = useMemo(() => Object.fromEntries(members.map(m => [m.profile_id, m])), [members]);
  const nameOf = id => (id === me ? "Tu" : shownName(byId[id]));
  const fullOf = id => byId[id]?.full_name || shownName(byId[id]);
  const tagOf = id => (byId[id]?.level === "staff" ? "Coach" : null);

  const publish = async ({ body, kind, files, at, options, multi }) => {
    setError("");
    let paths = [];
    try {
      if (files.length) paths = await uploadPhotos(COMMUNITY_PHOTOS, `${studioId}/${me}`, files);
      const { error: err } = await supabase.from("community_posts").insert({
        studio_id: studioId, author_id: me, kind, body,
        ...(paths.length ? { photo_path: paths[0], ...(paths.length > 1 ? { photo_paths: paths } : {}) } : {}),
        ...(at ? { created_at: at } : {}), ...(kind === "poll" ? { poll_options: options, poll_multi: multi } : {}),
      });
      if (err) throw err;
    } catch (e) {
      removePhotos(COMMUNITY_PHOTOS, paths);
      setError(["not_image"].includes(e?.message) || ["InvalidStateError", "EncodingError"].includes(e?.name) ? "Una delle foto non si può leggere. Scegline un'altra." : "Post non pubblicato. Controlla la connessione e riprova.");
      return false;
    }
    setFilter("all");
    await reload();
    return true;
  };

  // Una reazione a testa: la stessa si toglie, un'altra la sostituisce.
  const cheer = async (post, emoji) => {
    setError("");
    const mine = feed.cheers.find(c => c.post_id === post.id && c.profile_id === me);
    const same = mine && (mine.emoji || "💪") === emoji;
    setFeed(f => ({ ...f, cheers: [...f.cheers.filter(c => !(c.post_id === post.id && c.profile_id === me)), ...(same ? [] : [{ post_id: post.id, profile_id: me, emoji }])] }));
    const q = supabase.from("community_cheers");
    const { error: err } = same ? await q.delete().eq("post_id", post.id).eq("profile_id", me)
      : mine ? await q.update({ emoji }).eq("post_id", post.id).eq("profile_id", me)
        : await q.insert({ post_id: post.id, profile_id: me, ...(emoji === "💪" ? {} : { emoji }) });
    if (err) { setError("Reazione non salvata. Riprova."); reload(); }
  };
  const comment = async (post, body, replyTo) => {
    setError("");
    const { error: err } = await supabase.from("community_comments").insert({ post_id: post.id, author_id: me, body, ...(replyTo ? { reply_to: replyTo } : {}) });
    if (err) { setError("Commento non inviato. Controlla la connessione e riprova."); return false; }
    await reload();
    return true;
  };
  const like = async c => {
    setError("");
    setFeed(f => ({ ...f, likes: c.liked ? f.likes.filter(l => !(l.comment_id === c.id && l.profile_id === me)) : [...f.likes, { comment_id: c.id, profile_id: me }] }));
    const q = supabase.from("community_comment_likes");
    const { error: err } = c.liked ? await q.delete().eq("comment_id", c.id).eq("profile_id", me) : await q.insert({ comment_id: c.id, profile_id: me });
    if (err) { setError("«Mi piace» non salvato. Riprova."); reload(); }
  };
  const saveEdit = async text => {
    setError("");
    const { type, row } = editing;
    if (text === row.body) return true;
    const { error: err } = type === "post"
      ? await supabase.rpc("community_edit_post", { post: row.id, new_body: text })
      : await supabase.rpc("community_edit_comment", { comment: row.id, new_body: text });
    if (err) { setError("Modifica non salvata. Riprova."); return false; }
    await reload();
    return true;
  };
  const remove = async () => {
    setError("");
    const { type, row } = deleting;
    const { error: err } = await supabase.from(type === "post" ? "community_posts" : "community_comments").delete().eq("id", row.id);
    if (err) { setError(type === "post" ? "Non sono riuscito a eliminare il post." : "Non sono riuscito a eliminare il commento."); return true; }
    if (type === "post") removePhotos(COMMUNITY_PHOTOS, photosOf(row));
    await reload();
    return true;
  };
  const publishNow = async post => {
    setError("");
    const { error: err } = await supabase.rpc("community_publish_now", { post: post.id });
    if (err) setError("Non sono riuscito a pubblicarlo. Riprova.");
    await reload();
  };
  // Voto a un tocco: toccare la propria risposta la toglie; con una scelta sola, un'altra risposta sostituisce.
  const vote = async (post, option, on) => {
    setFeed(f => {
      const others = f.votes.filter(v => !(v.post_id === post.id && v.profile_id === me && (v.option === option || !post.poll_multi)));
      const mineBefore = f.votes.filter(v => v.post_id === post.id && v.profile_id === me).map(v => v.option);
      const results = f.results.map(r => (r.post_id !== post.id ? r
        : { ...r, votes: r.votes - (mineBefore.includes(r.option) && (r.option === option || !post.poll_multi) ? 1 : 0) + (on && r.option === option ? 1 : 0) }));
      if (on && !results.some(r => r.post_id === post.id && r.option === option)) results.push({ post_id: post.id, option, votes: 1 });
      return { ...f, votes: on ? [...others, { post_id: post.id, profile_id: me, option }] : others, results };
    });
    const q = on
      ? supabase.from("community_poll_votes").insert({ post_id: post.id, profile_id: me, option })
      : supabase.from("community_poll_votes").delete().eq("post_id", post.id).eq("profile_id", me).eq("option", option);
    const { error: err } = await q;
    if (err) setError("Voto non registrato: il sondaggio potrebbe essere chiuso.");
    reload();
  };
  const patchPost = async (post, change, problem) => {
    setError("");
    const { error: err } = await supabase.from("community_posts").update(change).eq("id", post.id);
    if (err) { setError(problem); return; }
    reload();
  };

  const later = p => new Date(p.created_at).getTime() > Date.now();
  const all = (feed?.posts || []).slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
  const waiting = all.filter(later).reverse();
  const match = { all: () => true, result: p => p.kind === "result", poll: p => p.kind === "poll", photo: p => photosOf(p).length > 0 };
  const posts = all.filter(p => !later(p) && match[filter](p)).sort((a, b) => (filter === "all" ? b.pinned - a.pinned : 0) || b.created_at.localeCompare(a.created_at));

  const card = p => {
    const mine = p.author_id === me;
    const canModerate = !readOnly && (isStaff || mine);
    const votes = feed.votes.filter(v => v.post_id === p.id);
    const results = feed.results.filter(r => r.post_id === p.id);
    const locked = p.kind === "poll" && results.some(r => r.votes > 0);
    const closed = Boolean(p.poll_closes_at && new Date(p.poll_closes_at) <= new Date());
    const soon = later(p);
    return (
      <PostCard key={p.id} words={POST_WORDS} nested canWrite={!readOnly} startOpen={focusPost === p.id} draftKey={`comment.${p.id}`}
        post={{ id: p.id, anchor: `post-${p.id}`, author: nameOf(p.author_id), fullName: fullOf(p.author_id), authorId: p.author_id, tag: tagOf(p.author_id), at: p.created_at, edited: p.edited_at,
          pinned: p.pinned, scheduled: soon, body: p.body, photos: { bucket: COMMUNITY_PHOTOS, paths: photosOf(p) } }}
        badge={p.kind === "result" ? <span className="pc-badge"><Trophy size={14} strokeWidth={2} aria-hidden="true" />Risultato</span> : p.kind === "poll" ? <span className="pc-badge"><ChartBarBig size={14} strokeWidth={2} aria-hidden="true" />Sondaggio</span> : null}
        reactions={reactionSummary(feed.cheers.filter(c => c.post_id === p.id).map(c => ({ ...c, message_id: p.id, emoji: c.emoji || "💪" })), p.id, me)} onReact={e => cheer(p, e)}
        menu={readOnly ? [] : [
          soon && canModerate && { label: "Pubblica ora", icon: Send, onSelect: () => publishNow(p) },
          p.body && { label: "Copia il testo", icon: Copy, onSelect: () => copyText(p.body) },
          isStaff && !soon && { label: p.pinned ? "Togli dall'evidenza" : "Metti in evidenza", icon: p.pinned ? PinOff : Pin, onSelect: () => patchPost(p, { pinned: !p.pinned }, "Non sono riuscito a cambiare l'evidenza.") },
          isStaff && p.kind === "poll" && !closed && !soon && { label: "Chiudi il sondaggio", icon: Lock, onSelect: () => patchPost(p, { poll_closes_at: new Date().toISOString() }, "Non sono riuscito a chiudere il sondaggio.") },
          mine && !locked && { label: "Modifica", icon: Pencil, onSelect: () => setEditing({ type: "post", row: p }) },
          canModerate && { label: "Elimina", icon: Trash2, danger: true, onSelect: () => setDeleting({ type: "post", row: p }) },
        ]}
        comments={feed.comments.filter(c => c.post_id === p.id).map(c => {
          const likes = feed.likes.filter(l => l.comment_id === c.id);
          return { id: c.id, reply_to: c.reply_to, author: nameOf(c.author_id), fullName: fullOf(c.author_id), authorId: c.author_id, tag: tagOf(c.author_id), body: c.body, at: c.created_at, edited: c.edited_at,
            likes: likes.length, liked: likes.some(l => l.profile_id === me), canEdit: c.author_id === me, canDelete: isStaff || c.author_id === me, row: c };
        })}
        onComment={(body, replyTo) => comment(p, body, replyTo)} onLike={like}
        onEditComment={c => setEditing({ type: "comment", row: c.row })} onDeleteComment={c => setDeleting({ type: "comment", row: c.row })}>
        {p.kind === "poll" && <Poll post={p} votes={votes} results={results} actorId={me} canWrite={!readOnly && !soon} isStaff={isStaff && !readOnly} nameOf={nameOf} onVote={vote} />}
      </PostCard>
    );
  };

  return (
    <div className="community-feed">
      {canPost && (
        <div className="community-new">
          <button type="button" className="bn-main" onClick={() => setComposing("post")}><Avatar id={me} name={actor.fullName} className="pc-avatar" /><span>{isStaff ? "Scrivi a tutti gli iscritti" : "Condividi qualcosa con lo studio"}</span></button>
          <div className="bn-kinds">
            <button type="button" onClick={() => setComposing("post")}><ImagePlus size={18} strokeWidth={1.75} aria-hidden="true" />Foto</button>
            <button type="button" onClick={() => setComposing("result")}><Trophy size={18} strokeWidth={1.75} aria-hidden="true" />Risultato</button>
            {isStaff && <button type="button" onClick={() => setComposing("poll")}><ChartBarBig size={18} strokeWidth={1.75} aria-hidden="true" />Sondaggio</button>}
          </div>
        </div>
      )}
      <div className="community-posts">
        {(all.length > 3 || filter !== "all") && (
          <div className="pf-kinds" role="group" aria-label="Quali post">
            {FILTERS.map(([k, label]) => <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}>{label}</button>)}
          </div>
        )}
        {error && !composing && <div className="notice error" role="alert">{error}</div>}
        {feed === null && !error && <p className="muted">Caricamento…</p>}
        {filter === "all" && waiting.map(card)}
        {feed && posts.length === 0 && (filter !== "all" || !waiting.length) && (
          <div className="cv-empty"><strong>{filter === "all" ? "Ancora nessun post" : "Niente qui, per ora"}</strong>
            <p>{filter !== "all" ? "Nessun post di questo tipo tra quelli caricati." : canPost ? "Scrivi il primo: arriva a tutti gli iscritti." : "Quando il tuo studio pubblica qualcosa lo trovi qui."}</p></div>
        )}
        {posts.map(card)}
        {feed?.more && <button type="button" className="btn ghost" onClick={() => setSize(s => s + FEED_PAGE)}>Post più vecchi</button>}
      </div>
      <PostComposer key={composing || "chiuso"} open={Boolean(composing)} start={composing || "post"} onClose={() => { setComposing(null); setError(""); }} draftKey={`community.${studioId}`} kinds={isStaff ? ["post", "result", "poll"] : ["post", "result"]}
        hint={isStaff ? "Arriva a tutti gli atleti iscritti, con una notifica." : "Lo vedono il coach e gli atleti iscritti dello studio."} onPublish={publish} error={error} />
      <EditTextSheet open={Boolean(editing)} title={editing?.type === "post" ? "Modifica il post" : "Modifica il commento"} value={editing?.row.body || ""} allowEmpty={editing?.type === "post" && photosOf(editing.row).length > 0}
        onSave={saveEdit} onClose={() => setEditing(null)} error={error} />
      <ConfirmSheet open={Boolean(deleting)} title={deleting?.type === "post" ? "Eliminare il post?" : "Eliminare il commento?"}
        text={deleting?.type === "post" ? "Sparisce per tutti, con le sue foto, le reazioni e i commenti. Non si recupera." : "Sparisce per tutti e non si recupera."} onConfirm={remove} onClose={() => setDeleting(null)} />
    </div>
  );
}

// Il sondaggio dentro il post: le risposte sono pulsanti, la barra mostra quanti l'hanno scelta.
function Poll({ post: p, votes, results, actorId, canWrite, isStaff, nameOf, onVote }) {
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
      </p>
    </div>
  );
}
