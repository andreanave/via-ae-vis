import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { MoreHorizontal } from "lucide-react";

// Menu a comparsa vicino al pulsante (come i menu di iOS): voci con icona, separatori, voce rossa per eliminare.
// items: [{ label, icon: Icona, onSelect, danger, disabled, hint }] oppure "-" per un separatore.
export default function Menu({ items, label = "Altre azioni", icon: Icon = MoreHorizontal, className = "", buttonClass = "icon-btn", children }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = Math.min(280, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.right - w, window.innerWidth - w - 8));
    const h = pop.current?.offsetHeight || 0;
    const below = r.bottom + 6;
    const top = below + h > window.innerHeight - 8 && r.top - h - 6 > 8 ? r.top - h - 6 : below;
    setPos({ left, top, width: w, origin: top < r.top ? "bottom right" : "top right" });
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { setOpen(false); btn.current?.focus(); } };
    const away = () => setOpen(false);
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", away);
    pop.current?.querySelector("button:not(:disabled)")?.focus();
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); window.removeEventListener("resize", away); };
  }, [open, pos?.top]);

  const onKeyDown = e => {
    if (!["ArrowDown", "ArrowUp"].includes(e.key)) return;
    e.preventDefault();
    const all = [...pop.current.querySelectorAll("button:not(:disabled)")];
    const i = all.indexOf(document.activeElement);
    all[(i + (e.key === "ArrowDown" ? 1 : -1) + all.length) % all.length]?.focus();
  };

  return (
    <>
      <button ref={btn} type="button" className={`${buttonClass} ${className}`.trim()} aria-label={children ? undefined : label}
        aria-haspopup="menu" aria-expanded={open} onClick={e => { e.stopPropagation(); setOpen(o => !o); }}>
        {children || <Icon strokeWidth={1.75} aria-hidden="true" />}
      </button>
      {open && createPortal(
        <div ref={pop} className="menu-pop" role="menu" aria-label={label} onKeyDown={onKeyDown}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width, transformOrigin: pos.origin } : { visibility: "hidden" }}>
          {items.filter(Boolean).map((it, i) => it === "-"
            ? <hr key={`s${i}`} />
            : (
              <button key={it.label} type="button" role="menuitem" disabled={it.disabled} className={it.danger ? "danger" : ""}
                onClick={() => { setOpen(false); btn.current?.focus(); it.onSelect?.(); }}>
                <span className="menu-text">{it.label}{it.hint && <small>{it.hint}</small>}</span>
                {it.icon && <it.icon size={18} strokeWidth={1.75} aria-hidden="true" />}
              </button>
            ))}
        </div>,
        document.body,
      )}
    </>
  );
}
