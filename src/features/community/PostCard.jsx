import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Clock, Copy, Heart, MessageCircle, Pencil, Pin, Trash2, X } from "lucide-react";
import Avatar from "../../ui/Avatar.jsx";
import Menu from "../../ui/Menu.jsx";
import PhotoGrid from "../../ui/Photos.jsx";
import ReactionBar from "../../ui/ReactionBar.jsx";
import RichText from "../../ui/RichText.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { commentThreads } from "../../lib/chatTools.js";
import { agoLabel, whenOf } from "../messages/chatDates.js";

const copyText = text => navigator.clipboard?.writeText(text).catch(() => {});

// Testo lungo: si ferma a otto righe con «Leggi tutto».
function LongText({ text }) {
  const el = useRef(null);
  const [open, setOpen] = useState(false);
  const [cut, setCut] = useState(false);
  useLayoutEffect(() => { if (!open && el.current) setCut(el.current.scrollHeight > el.current.clientHeight + 4); }, [text, open]);
  return (
    <>
      <p ref={el} className={`pc-text${open ? "" : " clamp"}`}><RichText text={text} /></p>
      {cut && !open && <button type="button" className="pc-more" onClick={() => setOpen(true)}>Leggi tutto</button>}
    </>
  );
}

// Un post con reazioni e commenti: lo stesso riquadro nella bacheca dello studio e nei post della chat.
// post: { id, anchor, author, authorId, tag, at, edited, pinned, scheduled, pending, body, photos: { bucket, paths, local } }
// comments: [{ id, anchor, author, authorId, tag, body, at, edited, pending, reply_to, likes, liked, canEdit, canDelete }]
// words: le parole giuste per il luogo («commento» in bacheca, «risposta» in chat).
export default function PostCard({ post, badge, context, children, reactions, firstEmoji, onReact, menu = [], comments, canWrite, words, draftKey, startOpen = false, nested = false,
  onComment, onLike, onEditComment, onDeleteComment }) {
  const [showAll, setShowAll] = useState(startOpen);
  const [writing, setWriting] = useState(false);
  const [replyTo, setReplyTo] = useState(null);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useDraft(draftKey);
  const field = useRef(null);
  useEffect(() => { if (startOpen) setShowAll(true); }, [startOpen]);
  useEffect(() => { if (writing) field.current?.focus(); }, [writing, replyTo]);
  useLayoutEffect(() => {
    const el = field.current;
    if (el) { el.style.height = "auto"; el.style.height = `${Math.min(el.scrollHeight, 130)}px`; }
  }, [draft, writing]);
  const threads = commentThreads(comments);
  const shown = showAll || threads.length <= 3 ? threads : threads.slice(-2);
  const n = comments.length;
  const submit = async e => {
    e?.preventDefault();
    const body = draft.trim();
    if (!body || sending) return;
    setSending(true); setDraft("");
    if (await onComment(body, replyTo?.id || null)) { setReplyTo(null); setShowAll(true); }
    else setDraft(cur => (cur.trim() ? cur : body));
    setSending(false);
  };
  const row = (c, rootId) => (
    <div className={`pcc${c.pending ? " pending" : ""}`} id={c.anchor}>
      <Avatar id={c.authorId} name={c.fullName} className="pc-avatar sm" />
      <div className="pcc-main">
        <p className="pcc-head"><strong>{c.author}</strong>{c.tag && <span className="pc-tag">{c.tag}</span>}<span className="num">{agoLabel(c.at)}{c.edited ? " · modificato" : ""}</span></p>
        <p className={`pcc-text${c.deleted ? " gone" : ""}`}><RichText text={c.body} /></p>
        {!c.deleted && !c.pending && (
          <p className="pcc-foot">
            <button type="button" className={c.liked ? "on" : ""} aria-pressed={c.liked} disabled={!canWrite} onClick={() => onLike(c)} aria-label={`Mi piace${c.likes ? `, ${c.likes}` : ""}`}>
              <Heart size={16} strokeWidth={1.75} fill={c.liked ? "currentColor" : "none"} aria-hidden="true" />{c.likes > 0 && <span className="num">{c.likes}</span>}
            </button>
            {nested && canWrite && <button type="button" onClick={() => { setReplyTo({ id: rootId, name: c.author }); setWriting(true); }}>Rispondi</button>}
            {canWrite && (c.canEdit || c.canDelete) && (
              <Menu label={`Azioni sul${words.the} ${words.one}`} buttonClass="pcc-more" items={[
                { label: "Copia il testo", icon: Copy, onSelect: () => copyText(c.body) },
                c.canEdit && { label: "Modifica", icon: Pencil, onSelect: () => onEditComment(c) },
                c.canDelete && { label: "Elimina", icon: Trash2, danger: true, onSelect: () => onDeleteComment(c) },
              ]} />
            )}
          </p>
        )}
      </div>
    </div>
  );
  return (
    <article id={post.anchor} className={`pc${post.pinned ? " pinned" : ""}${post.scheduled ? " scheduled" : ""}${post.pending ? " pending" : ""}`}>
      <header className="pc-head">
        <Avatar id={post.authorId} name={post.fullName} className="pc-avatar" />
        <div className="pc-who">
          <p><strong>{post.author}</strong>{post.tag && <span className="pc-tag">{post.tag}</span>}</p>
          <p className="pc-when num">
            {post.scheduled ? <><Clock size={13} strokeWidth={2} aria-hidden="true" />Esce {whenOf(post.at)}</> : agoLabel(post.at)}{post.edited ? " · modificato" : ""}
            {post.pinned && <><Pin size={13} strokeWidth={2} aria-hidden="true" />In evidenza</>}
          </p>
        </div>
        {badge}
        {menu.filter(Boolean).length > 0 && !post.pending && <Menu label="Azioni sul post" buttonClass="pc-menu" items={menu} />}
      </header>
      {context}
      {post.body && <LongText text={post.body} />}
      <PhotoGrid bucket={post.photos?.bucket} paths={post.photos?.paths || []} localUrls={post.photos?.local} label="Foto del post" />
      {children}
      {!post.scheduled && !post.pending && (
        <div className="pc-actions">
          <ReactionBar summary={reactions} first={firstEmoji} disabled={!canWrite} onReact={onReact} />
          <button type="button" className="pc-comment" disabled={!canWrite && !n} aria-expanded={writing || showAll}
            aria-label={n ? `${n} ${n === 1 ? words.one : words.many}. ${words.verb}` : words.verb}
            onClick={() => { setShowAll(true); if (canWrite) { setReplyTo(null); setWriting(true); field.current?.focus(); } }}>
            <MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />{n > 0 ? <span className="num">{n}</span> : words.verb}
          </button>
        </div>
      )}
      {threads.length > shown.length && (
        <button type="button" className="pc-more" onClick={() => setShowAll(true)}>{words.all(n)}</button>
      )}
      {shown.length > 0 && (
        <ul className="pc-comments">
          {shown.map(({ comment, replies }) => (
            <li key={comment.id}>
              {row(comment, comment.id)}
              {replies.length > 0 && <ul>{replies.map(r => <li key={r.id}>{row(r, comment.id)}</li>)}</ul>}
            </li>
          ))}
        </ul>
      )}
      {canWrite && !post.scheduled && !post.pending && (writing || n > 0) && (
        <form className="pc-write" onSubmit={submit}>
          {replyTo && <p className="pc-replying">Rispondi a {replyTo.name}<button type="button" aria-label="Annulla la risposta" onClick={() => setReplyTo(null)}><X size={16} strokeWidth={2} aria-hidden="true" /></button></p>}
          <textarea ref={field} rows={1} value={draft} aria-label={words.verb} placeholder={words.placeholder} maxLength={2000} onChange={e => setDraft(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) submit(e); }} />
          <button type="submit" className="pc-send" aria-label={`Invia: ${words.one}`} disabled={!draft.trim() || sending}><ArrowUp size={18} strokeWidth={2.25} aria-hidden="true" /></button>
        </form>
      )}
    </article>
  );
}

export const POST_WORDS = { one: "commento", many: "commenti", the: "", verb: "Commenta", placeholder: "Scrivi un commento", all: n => `Mostra tutti i ${n} commenti` };
export const CHAT_WORDS = { one: "risposta", many: "risposte", the: "la", verb: "Rispondi", placeholder: "Scrivi una risposta", all: n => `Mostra tutte le ${n} risposte` };
export { copyText };
