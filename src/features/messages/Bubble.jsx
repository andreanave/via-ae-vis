import { Link } from "react-router-dom";
import { ChartColumn, Check, CheckCheck, CheckCircle2, CircleDashed, ClipboardCheck, Clock, CornerUpLeft, Megaphone, MoreHorizontal, Pin, Send, Trash2 } from "lucide-react";
import PhotoGrid from "../../ui/Photos.jsx";
import RichText from "../../ui/RichText.jsx";
import { CHAT_PHOTOS } from "../../lib/photos.js";
import { captionOf, onlyEmoji, telegramLink } from "../../lib/chatTools.js";
import { clock } from "../../lib/voice.js";
import { VoicePlayer } from "./Voice.jsx";
import { isFuture } from "./useChat.js";
import { timeOf, whenOf } from "./chatDates.js";

// Una bolla. Ora e spunte stanno sempre in basso a destra: il testo lascia da solo lo spazio (data-t), così non
// si sovrappongono mai. Con reazioni o foto senza testo l'ora ha il suo posto a parte.
export default function Bubble({ m, mine, who, join = "", quoted, quotedWho, reactions = [], reportTo, canAct, onMenu, onQuote, onReact, press }) {
  const photos = Boolean(m.photo_paths?.length || m.localPhotos?.length);
  const text = captionOf(m);
  const gone = Boolean(m.deleted_at);
  const future = isFuture(m) && !m.pending;
  const big = !photos && !gone && !m.audio_path && !m.reply_to && !m.is_request && !m.context && m.kind !== "announcement" && onlyEmoji(text);
  const tg = telegramLink(m.context);
  const timeText = `${m.edited_at ? "modificato " : ""}${future ? whenOf(m.created_at) : timeOf(m.created_at)}`;
  const tick = !mine || gone ? null
    : m.pending ? <Clock size={12} strokeWidth={2.25} aria-label={m.queued ? "in coda" : "invio in corso"} />
      : future ? <Clock size={12} strokeWidth={2.25} aria-label="programmato" />
        : m.read_at ? <CheckCheck size={15} strokeWidth={2.25} className="read" aria-label="letto" />
          : <Check size={15} strokeWidth={2.25} aria-label="consegnato" />;
  const meta = <span className="cv-meta num">{m.pinned_at && <Pin size={11} strokeWidth={2.25} aria-label="fissato" />}{timeText}{tick}</span>;
  const foot = reactions.length > 0 || Boolean(m.audio_path);
  const cls = ["cv-bub", mine && "mine", m.pending && "pending", future && "scheduled", m.kind === "announcement" && "announcement",
    gone && "gone", big && "big", photos && "photos", photos && !text && !foot && "bare", m.audio_path && "voice-b", join].filter(Boolean).join(" ");
  const open = e => { if (canAct) onMenu(e.currentTarget); };
  return (
    <div id={`msg-${m.id}`} className={cls} role="group" tabIndex={canAct ? 0 : undefined} aria-haspopup={canAct ? "menu" : undefined}
      aria-label={`${who}, ${timeOf(m.created_at)}${m.audio_path ? `, vocale di ${clock(m.audio_seconds)}` : ""}`}
      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); open(e); } }}
      onContextMenu={e => { if (!canAct || e.target.closest("a")) return; e.preventDefault(); if (!press.fired()) open(e); }}
      onClick={e => { if (press.touch() && !press.fired()) open(e); }}>
      {m.is_request && <span className="cv-tag"><ClipboardCheck size={13} strokeWidth={2} aria-hidden="true" />Richiesta</span>}
      {/* Comunicato del coach a tutti i suoi atleti (Nave 11/12). */}
      {m.kind === "announcement" && <span className="cv-tag"><Megaphone size={13} strokeWidth={2} aria-hidden="true" />Comunicato</span>}
      {/* Commento del report mandato in chat (Nave 19/12): la conversazione continua nel filo del report. */}
      {m.checkin_comment_id && <span className="cv-tag"><ChartColumn size={13} strokeWidth={2} aria-hidden="true" />Commento sul report</span>}
      {m.reply_to && !gone && (
        <button type="button" className="cv-quote" onClick={e => { e.stopPropagation(); if (quoted) onQuote(quoted); }} disabled={!quoted}>
          {quoted && <strong>{quotedWho}</strong>}<span>{quoted ? quoted.body : "Messaggio non disponibile"}</span>
        </button>
      )}
      {/* Dato del report o della seduta citato dal coach con «Rispondi in chat» (Nave 11/12). */}
      {m.context?.type === "data" && <span className="cv-quote data"><strong>{m.context.label}</strong>{m.context.value && <span>{m.context.value}</span>}</span>}
      {photos && <PhotoGrid bucket={CHAT_PHOTOS} paths={m.photo_paths || []} localUrls={m.localPhotos} label={text || "Foto in chat"} />}
      {m.audio_path && <VoicePlayer path={m.audio_path} localUrl={m.localUrl} seconds={m.audio_seconds} />}
      {!m.audio_path && text && (
        <span className="cv-text">
          {gone && <Trash2 size={14} strokeWidth={1.75} aria-hidden="true" />}<RichText text={text} />
          {!foot && !big && <span className={`cv-gap num${tick ? " t" : ""}${m.pinned_at ? " p" : ""}`} data-t={timeText} aria-hidden="true" />}
        </span>
      )}
      {tg && <a className="cv-link" href={tg} target="_blank" rel="noreferrer noopener" onClick={e => e.stopPropagation()}><Send size={15} strokeWidth={2} aria-hidden="true" />Guarda su Telegram</a>}
      {m.checkin_comment_id && reportTo && <Link className="cv-link" to={reportTo} onClick={e => e.stopPropagation()}>Apri il filo nel report</Link>}
      {foot ? (
        <span className="cv-foot">
          {reactions.map(x => (
            <button key={x.emoji} type="button" className={`cv-react${x.mine ? " mine" : ""}`} disabled={!canAct} aria-pressed={x.mine}
              aria-label={`Reazione ${x.emoji}${x.mine ? ", tua: tocca per toglierla" : ""}`} onClick={e => { e.stopPropagation(); onReact(x.emoji); }}>
              {x.emoji}{x.count > 1 && <span className="num">{x.count}</span>}
            </button>
          ))}
          {meta}
        </span>
      ) : meta}
    </div>
  );
}

// Pulsanti accanto alla bolla, col mouse: rispondi e tutte le azioni.
export function HoverActions({ onReply, onMenu }) {
  return (
    <span className="cv-hover">
      {onReply && <button type="button" tabIndex={-1} aria-label="Rispondi" title="Rispondi" onClick={onReply}><CornerUpLeft size={17} strokeWidth={1.75} aria-hidden="true" /></button>}
      <button type="button" tabIndex={-1} aria-label="Reazioni e azioni" title="Reazioni e azioni" onClick={e => onMenu(e.currentTarget.closest(".cv-row").querySelector(".cv-bub"))}><MoreHorizontal size={18} strokeWidth={1.75} aria-hidden="true" /></button>
    </span>
  );
}

// Richiesta del coach: l'atleta la segna «Fatto», il coach vede quando.
export function RequestLine({ m, canMark, disabled, onDone }) {
  const label = m.done_at ? `Fatto · ${whenOf(m.done_at)}` : null;
  if (!canMark) {
    return (
      <span className={`cv-req${m.done_at ? " done" : ""}`}>
        {m.done_at ? <CheckCircle2 size={14} strokeWidth={2} aria-hidden="true" /> : <CircleDashed size={14} strokeWidth={2} aria-hidden="true" />}
        {label || "In attesa di «Fatto»"}
      </span>
    );
  }
  return (
    <button type="button" className={`cv-done${m.done_at ? " done" : ""}`} aria-pressed={Boolean(m.done_at)} disabled={disabled} onClick={onDone}>
      <Check size={18} strokeWidth={2.25} aria-hidden="true" />{label || "Segna come fatto"}
    </button>
  );
}
