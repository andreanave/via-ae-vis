import { useState } from "react";
import { Copy, Dumbbell, Pencil, Plus, Send, Trash2 } from "lucide-react";
import ConfirmSheet from "../../ui/ConfirmSheet.jsx";
import { CHAT_PHOTOS } from "../../lib/photos.js";
import { canDeleteMessage, canEditMessage, captionOf, reactionSummary, telegramLink } from "../../lib/chatTools.js";
import PostCard, { CHAT_WORDS, copyText } from "../community/PostCard.jsx";
import PostComposer, { EditTextSheet } from "../community/PostComposer.jsx";
import { isFuture } from "./useChat.js";

const HEART = "❤️";

// Esercizio (con le serie) o video a cui si riferisce il post.
function PostContext({ ctx }) {
  const tg = telegramLink(ctx);
  if (!["exercise", "video"].includes(ctx?.type) || !(ctx.exercise || tg)) return null;
  const sub = [ctx.session, ctx.day && new Date(`${ctx.day}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short" })].filter(Boolean).join(" · ");
  return (
    <div className="post-context">
      <Dumbbell size={16} strokeWidth={1.5} aria-hidden="true" />
      <span><strong>{ctx.exercise || "Video dell'esecuzione"}</strong>
        {sub && <small className="muted">{sub}</small>}
        {ctx.sets && <span className="num post-sets">{ctx.sets}</span>}
        {tg && <a className="cv-link" href={tg} target="_blank" rel="noreferrer noopener"><Send size={15} strokeWidth={2} aria-hidden="true" />Guarda su Telegram</a>}</span>
    </div>
  );
}

// Post della chat: un argomento (domanda, esercizio con le serie, video) con il suo filo di risposte.
export default function ChatPosts({ chat, posts, repliesOf, openPost, name, fullName, canWrite, actorId, composing, setComposing }) {
  const [editing, setEditing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const removed = m => Boolean(m.deleted_at);
  return (
    <div className="posts">
      {canWrite && <button type="button" className="pc-new" onClick={() => setComposing(true)}><Plus size={20} strokeWidth={1.75} aria-hidden="true" />Nuovo post</button>}
      {posts.length === 0 && (
        <div className="cv-empty"><strong>Nessun post</strong><p>Un post tiene insieme un argomento e le sue risposte: un esercizio da rivedere, un dubbio, un aggiornamento.</p></div>
      )}
      {posts.map(p => {
        const replies = repliesOf(p.id);
        return (
          <PostCard key={p.id} words={CHAT_WORDS} canWrite={canWrite && !removed(p)} startOpen={openPost === p.id} draftKey={`reply.${p.id}`} firstEmoji="👍"
            post={{
              id: p.id, anchor: `msg-${p.id}`, author: name(p.sender_id), fullName: fullName(p.sender_id), authorId: p.sender_id, at: p.created_at, edited: p.edited_at,
              scheduled: isFuture(p) && !p.pending, pending: p.pending, body: captionOf(p), photos: { bucket: CHAT_PHOTOS, paths: p.photo_paths || [], local: p.localPhotos },
            }}
            context={<PostContext ctx={p.context} />}
            reactions={reactionSummary(chat.reactions, p.id, actorId)} onReact={e => chat.react(p, e)}
            menu={canWrite && !removed(p) ? [
              captionOf(p) && { label: "Copia il testo", icon: Copy, onSelect: () => copyText(captionOf(p)) },
              (canEditMessage(p, actorId)) && { label: "Modifica", icon: Pencil, onSelect: () => setEditing(p) },
              canDeleteMessage(p, actorId) && { label: isFuture(p) ? "Annulla la pubblicazione" : "Elimina", icon: Trash2, danger: true, onSelect: () => setDeleting(p) },
            ] : []}
            comments={replies.map(r => {
              const likes = chat.reactions.filter(x => x.message_id === r.id && x.emoji === HEART);
              return {
                id: r.id, anchor: `msg-${r.id}`, author: name(r.sender_id), fullName: fullName(r.sender_id), authorId: r.sender_id, body: r.body, at: r.created_at, edited: r.edited_at,
                pending: r.pending, deleted: removed(r), likes: likes.length, liked: likes.some(x => x.profile_id === actorId),
                canEdit: canEditMessage(r, actorId), canDelete: canDeleteMessage(r, actorId), row: r,
              };
            })}
            onLike={c => chat.react(c.row, HEART)} onEditComment={c => setEditing(c.row)} onDeleteComment={c => setDeleting(c.row)}
            onComment={body => chat.send({ body, replyTo: p.id })} />
        );
      })}
      {chat.morePosts && posts.length > 0 && <button type="button" className="btn ghost" onClick={() => chat.loadOlderPosts(posts.reduce((a, p) => (p.created_at < a ? p.created_at : a), posts[0].created_at))}>Post più vecchi</button>}
      <PostComposer open={composing} onClose={() => setComposing(false)} draftKey={`post.${chat.link.id}`} error={chat.error}
        placeholder="Una domanda, un dubbio sulla tecnica, un aggiornamento" onPublish={({ body, files, at }) => chat.send({ body, files, at, kind: "post" })} />
      <EditTextSheet open={Boolean(editing)} title={editing?.kind === "post" ? "Modifica il post" : "Modifica la risposta"} value={editing ? captionOf(editing) : ""} allowEmpty={Boolean(editing?.photo_paths?.length)} error={chat.error}
        onSave={text => chat.edit(editing, text)} onClose={() => setEditing(null)} />
      <ConfirmSheet open={Boolean(deleting)} title={deleting?.kind === "post" ? "Eliminare il post?" : "Eliminare la risposta?"}
        text={`Sparisce per tutti e due e non si recupera.${deleting?.kind === "post" && repliesOf(deleting.id).length ? " Le risposte già scritte restano." : ""} Se usate il gruppo Telegram, la copia nel gruppo resta.`}
        onConfirm={() => chat.remove(deleting)} onClose={() => setDeleting(null)} />
    </div>
  );
}
