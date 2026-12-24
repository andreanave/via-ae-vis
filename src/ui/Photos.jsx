import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ImageOff, X } from "lucide-react";
import { cachedPhoto, photoUrls } from "../lib/photos.js";

// Griglia di foto (da 1 a 6) di un messaggio o di un post: spazio già riservato, così la pagina non salta quando
// arrivano; un tocco le apre a tutto schermo. localUrls: anteprime dal telefono, mentre la foto sta partendo.
export default function PhotoGrid({ bucket, paths = [], localUrls, label = "Foto" }) {
  const key = paths.join("|");
  const [urls, setUrls] = useState(() => paths.map(p => cachedPhoto(bucket, p)));
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(null);
  useEffect(() => {
    if (localUrls?.length || !key) return undefined;
    let active = true;
    setFailed(false);
    photoUrls(bucket, key.split("|")).then(u => { if (active) { setUrls(u); setFailed(u.every(x => !x)); } }).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [bucket, key, localUrls]);
  const list = localUrls?.length ? localUrls : urls;
  const n = list.length || paths.length;
  if (!n) return null;
  const cells = Math.min(n, 4);
  return (
    <>
      <span className={`ph-grid n${cells}`} role="group" aria-label={n === 1 ? label : `${n} foto`}>
        {Array.from({ length: cells }, (_, i) => (
          <button key={i} type="button" className="ph-cell" disabled={!list[i]} aria-label={n === 1 ? `Apri: ${label}` : `Apri la foto ${i + 1} di ${n}`}
            onClick={e => { e.stopPropagation(); setOpen(i); }}>
            {list[i] ? <img src={list[i]} alt="" loading="lazy" decoding="async" /> : failed && <ImageOff size={22} strokeWidth={1.5} aria-hidden="true" />}
            {i === 3 && n > 4 && <span className="ph-more num">+{n - 4}</span>}
          </button>
        ))}
      </span>
      {open !== null && <PhotoViewer urls={list} start={open} onClose={() => setOpen(null)} />}
    </>
  );
}

// Foto a tutto schermo: si scorre di lato, si ingrandisce con due dita, si chiude con la X, Esc o toccando fuori.
export function PhotoViewer({ urls, start = 0, onClose }) {
  const [at, setAt] = useState(start);
  const track = useRef(null);
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  const go = i => track.current?.scrollTo({ left: i * track.current.clientWidth, behavior: "smooth" });
  const goRef = useRef(null);
  goRef.current = d => go(Math.max(0, Math.min(urls.length - 1, at + d)));
  useEffect(() => {
    const before = document.activeElement;
    if (track.current) track.current.scrollLeft = start * track.current.clientWidth;
    box.current?.focus();
    const key = e => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); }
      if (e.key === "ArrowRight") goRef.current(1);
      if (e.key === "ArrowLeft") goRef.current(-1);
      if (e.key === "Tab") {
        const all = [...box.current.querySelectorAll("button")].filter(b => b.offsetParent !== null);
        const i = all.indexOf(document.activeElement);
        e.preventDefault();
        all[(i + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus();
      }
    };
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("keydown", key, true); if (before?.isConnected) before.focus?.(); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div ref={box} className="ph-view" role="dialog" aria-modal="true" aria-label={`Foto ${at + 1} di ${urls.length}`} tabIndex={-1}>
      <div ref={track} className="ph-track" onScroll={e => setAt(Math.round(e.currentTarget.scrollLeft / (e.currentTarget.clientWidth || 1)))}>
        {urls.map((u, i) => (
          <div key={i} className="ph-slide" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>{u && <img src={u} alt={`Foto ${i + 1} di ${urls.length}`} />}</div>
        ))}
      </div>
      <button type="button" className="ph-close" aria-label="Chiudi la foto" onClick={onClose}><X size={22} strokeWidth={2} aria-hidden="true" /></button>
      {urls.length > 1 && (
        <>
          <span className="ph-count num" aria-hidden="true">{at + 1} / {urls.length}</span>
          {at > 0 && <button type="button" className="ph-arrow prev" aria-label="Foto precedente" onClick={() => go(at - 1)}><ChevronLeft size={24} aria-hidden="true" /></button>}
          {at < urls.length - 1 && <button type="button" className="ph-arrow next" aria-label="Foto successiva" onClick={() => go(at + 1)}><ChevronRight size={24} aria-hidden="true" /></button>}
        </>
      )}
    </div>,
    document.body,
  );
}

// Foto scelte e non ancora inviate: [{ file, url }]. Gli indirizzi temporanei si liberano quando si tolgono o si chiude.
export function usePhotoPicks(max) {
  const [picks, setPicks] = useState([]);
  const all = useRef(new Set());
  useEffect(() => () => { all.current.forEach(u => URL.revokeObjectURL(u)); }, []);
  const add = files => {
    const images = [...(files || [])].filter(f => f.type.startsWith("image/"));
    if (!images.length) return 0;
    const made = images.map(file => { const url = URL.createObjectURL(file); all.current.add(url); return { file, url }; });
    setPicks(list => [...list, ...made].slice(0, max));
    return images.length;
  };
  return { picks, add, remove: url => setPicks(list => list.filter(p => p.url !== url)), clear: () => setPicks([]), restore: setPicks, full: picks.length >= max };
}

export function PhotoTray({ picks, onRemove }) {
  if (!picks.length) return null;
  return (
    <ul className="ph-tray" aria-label="Foto da inviare">
      {picks.map((p, i) => (
        <li key={p.url}>
          <img src={p.url} alt={`Foto ${i + 1}`} />
          <button type="button" aria-label={`Togli la foto ${i + 1}`} onClick={() => onRemove(p.url)}><X size={14} strokeWidth={2.5} aria-hidden="true" /></button>
        </li>
      ))}
    </ul>
  );
}
