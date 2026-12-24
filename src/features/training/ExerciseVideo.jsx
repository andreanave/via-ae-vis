import { useState } from "react";
import { ExternalLink, PlayCircle } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { cleanVideoUrl, videoHint, videoInfo } from "../../lib/exerciseVideo.js";

const canPlay = v => Boolean(v?.embed || v?.file);

// Lettore dentro l'app. Il sito del video si contatta solo quando qualcuno apre il video.
function Player({ video, title }) {
  return (
    <div className={`ex-video-frame${video.vertical ? " vertical" : ""}`}>
      {video.file
        ? <video src={video.url} controls playsInline preload="metadata" aria-label={title} />
        : <iframe src={video.embed} title={title} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin" />}
    </div>
  );
}

const OutLink = ({ video }) => (
  <a className="btn ghost block" href={video.url} target="_blank" rel="noreferrer">
    <ExternalLink size={18} strokeWidth={1.75} aria-hidden="true" />{video.file ? "Apri il video a parte" : `Apri su ${video.site}`}
  </a>
);

// Finestra con il video dell'esecuzione e le istruzioni del coach.
export function VideoSheet({ open, onClose, name, url, instructions }) {
  const video = open ? videoInfo(url) : null;
  return (
    <Sheet open={Boolean(video)} onClose={onClose} title={name || "Video"}>
      {video && (
        <div className="stack ex-video">
          {navigator.onLine === false
            ? <p className="notice" role="status">Sei offline: il video si vede quando torna la rete.</p>
            : canPlay(video) && <Player video={video} title={`Video: ${name || "esercizio"}`} />}
          {instructions && <p className="pre muted ex-video-text">{instructions}</p>}
          <OutLink video={video} />
        </div>
      )}
    </Sheet>
  );
}

// Pulsante che apre il video: dentro l'app se il sito lo permette, altrimenti è un normale link.
export function VideoButton({ url, name, instructions, className, children, label }) {
  const [open, setOpen] = useState(false);
  const video = videoInfo(url);
  if (!video) return null;
  if (!canPlay(video)) return <a className={className} href={video.url} target="_blank" rel="noreferrer" aria-label={label}>{children}</a>;
  return (
    <>
      <button type="button" className={className} aria-haspopup="dialog" aria-label={label} onClick={() => setOpen(true)}>{children}</button>
      {/* La finestra sta dentro righe toccabili: i suoi tocchi non devono arrivare alla riga. */}
      <span className="ex-video-host" onClick={e => e.stopPropagation()}>
        <VideoSheet open={open} onClose={() => setOpen(false)} name={name} url={url} instructions={instructions} />
      </span>
    </>
  );
}

// Campo del coach: si incolla il link, l'app dice se si vede dentro l'esercizio e lo fa provare.
// fallback = video del catalogo, usato quando nella scheda il campo è vuoto.
export function VideoField({ id, value, onChange, readOnly, name, fallback }) {
  const typed = value || "";
  const video = videoInfo(typed.trim() ? typed : fallback);
  const hint = typed.trim() ? videoHint(typed) : fallback ? "Senza un link qui, l'atleta vede il video del catalogo." : "";
  const tidy = () => { const url = cleanVideoUrl(typed); if (url !== null && url !== typed) onChange(url); };
  return (
    <li className="ios-row stacked ex-video-field">
      <label className="ios-label" htmlFor={id}>Video dell'esecuzione</label>
      <input id={id} className="ios-input" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} readOnly={readOnly}
        placeholder="Incolla il link di YouTube o di un altro sito" value={typed} aria-describedby={hint ? `${id}-hint` : undefined}
        aria-invalid={Boolean(typed.trim()) && !video} onChange={e => onChange(e.target.value)} onBlur={tidy} />
      {hint && <small id={`${id}-hint`} className="muted" role="status">{hint}</small>}
      {video && (
        <VideoButton url={video.url} name={name} className="ex-video-preview" label={`Guarda il video${name ? ` di ${name}` : ""}`}>
          {video.thumb && <img key={video.thumb} src={video.thumb} alt="" loading="lazy" />}
          <span><PlayCircle size={20} strokeWidth={1.75} aria-hidden="true" />{canPlay(video) ? "Guarda come lo vede l'atleta" : `Apri su ${video.site}`}</span>
        </VideoButton>
      )}
    </li>
  );
}
