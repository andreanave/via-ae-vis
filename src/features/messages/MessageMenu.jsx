import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { REACTIONS } from "../../lib/chatTools.js";

// Menu di un messaggio, come nelle app di messaggi: lo sfondo si sfoca, la bolla resta a fuoco, sopra le reazioni e
// sotto le azioni. Si apre tenendo premuto (o toccando) la bolla; col mouse dal pulsante accanto o col tasto destro.
// anchor: l'elemento della bolla. items: [{ label, hint, icon, danger, onSelect, keepOpen }].
export default function MessageMenu({ anchor, mine, reactions, myEmoji, onReact, items, onClose }) {
  const box = useRef(null);
  const copy = useRef(null);
  const [pos, setPos] = useState(null);
  const [fine] = useState(() => window.matchMedia("(hover: hover) and (pointer: fine)").matches);
  const close = useRef(onClose);
  close.current = onClose;

  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect();
    const vh = window.visualViewport?.height || window.innerHeight, vw = window.innerWidth;
    const w = Math.min(292, vw - 24);
    const bar = box.current.querySelector(".mm-react")?.offsetHeight || 0;
    const list = box.current.querySelector(".mm-list").offsetHeight;
    const gap = 8;
    const bubble = Math.min(r.height, Math.max(60, vh - bar - list - gap * 2 - 32));
    let top = Math.max(16 + bar + gap, Math.min(r.top, vh - 16 - list - gap - bubble));
    const above = fine && r.bottom + gap + list > vh - 16 && r.top - list - bar - gap * 3 > 0;
    if (above) top = r.top - gap * 2 - list - bubble; // col mouse la bolla non si copia: il menu va tutto sopra
    const left = Math.max(12, Math.min(mine ? r.right - w : r.left, vw - w - 12));
    setPos({ w, left, top, bubble, r: { left: r.left, width: r.width } });
    // La copia della bolla resta a fuoco sopra lo sfondo; è solo da guardare.
    if (!fine && copy.current) {
      const c = anchor.cloneNode(true);
      c.removeAttribute("id"); c.classList.remove("flash");
      copy.current.replaceChildren(c);
    }
  }, [anchor, mine, items.length, fine]);

  // Alla conferma le voci cambiano: il fuoco va su «Annulla», non su «Elimina».
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    box.current?.querySelector(".mm-list button:last-child")?.focus({ preventScroll: true });
  }, [items.length]);
  useEffect(() => {
    const before = document.activeElement;
    const key = e => {
      if (e.key === "Escape") { e.stopPropagation(); close.current(); return; }
      const all = [...box.current.querySelectorAll("button")];
      const i = all.indexOf(document.activeElement);
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key];
      if (!step) return;
      e.preventDefault();
      all[(i + step + all.length) % all.length]?.focus();
    };
    const away = () => close.current();
    document.addEventListener("keydown", key, true);
    window.addEventListener("resize", away);
    box.current?.querySelector(".mm-list button")?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener("keydown", key, true);
      window.removeEventListener("resize", away);
      if (before?.isConnected && !document.activeElement?.matches?.("textarea, input")) before.focus?.({ preventScroll: true });
    };
  }, []);

  const place = (extra = {}) => (pos ? { left: pos.left, width: pos.w, ...extra } : { visibility: "hidden", width: 292 });
  return createPortal(
    <div className={`mm chat-v3${fine ? " fine" : ""}`} ref={box}>
      <div className="mm-back" onClick={onClose} onContextMenu={e => { e.preventDefault(); onClose(); }} aria-hidden="true" />
      {!fine && <div ref={copy} className={`mm-copy${mine ? " mine" : ""}`} inert aria-hidden="true"
        style={pos ? { left: pos.r.left, width: pos.r.width, top: pos.top, maxHeight: pos.bubble } : { visibility: "hidden" }} />}
      {reactions && (
        <div className={`mm-react${mine ? " mine" : ""}`} role="group" aria-label="Reazioni rapide"
          style={pos ? { top: pos.top - 8, left: pos.left, width: pos.w } : { visibility: "hidden" }}>
          <div>
            {REACTIONS.map(e => (
              <button key={e.emoji} type="button" aria-pressed={myEmoji === e.emoji} aria-label={myEmoji === e.emoji ? `Togli ${e.label}` : e.label}
                onClick={() => { onClose(); onReact(e.emoji); }}>{e.emoji}</button>
            ))}
          </div>
        </div>
      )}
      <div className="mm-list menu-pop" role="menu" aria-label="Azioni sul messaggio" style={place({ top: pos ? pos.top + pos.bubble + 8 : 0 })}>
        {items.map(it => (
          <button key={it.key || it.label} type="button" role="menuitem" className={it.danger ? "danger" : ""}
            onClick={() => { if (!it.keepOpen) onClose(); it.onSelect(); }}>
            <span className="menu-text">{it.label}{it.hint && <small>{it.hint}</small>}</span>
            <it.icon size={18} strokeWidth={1.75} aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>,
    document.body,
  );
}
