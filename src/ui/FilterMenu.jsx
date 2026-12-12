import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { canHover, useHoverIntent } from "./hover.js";

// Filtro a menu di vetro con sottomenu (Nave 10/12, come i menu di iOS): una voce "qualsiasi" in cima,
// voci dirette con la spunta e gruppi con la freccia che aprono un secondo livello dentro lo stesso menu.
// options: [{ value, label, count }] | { label, children: [...] } | "-"
export default function FilterMenu({ label, icon: Icon, anyLabel, value, onChange, options, compact = false }) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState(null); // gruppo aperto
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);
  // Su computer il menu si apre al passaggio del mouse e un gruppo si apre fermandocisi sopra un attimo (Nave 12/12).
  const hover = useHoverIntent(setOpen, 320);
  const groupTimer = useRef(null);
  useEffect(() => () => clearTimeout(groupTimer.current), []);
  const hoverGroup = name => { if (!canHover()) return; clearTimeout(groupTimer.current); groupTimer.current = setTimeout(() => setSub(name), 280); };
  const leaveGroup = () => clearTimeout(groupTimer.current);

  const flat = options.flatMap(o => (o && o.children ? o.children : o && o !== "-" ? [o] : []));
  const current = flat.find(o => o.value === value);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = Math.min(300, window.innerWidth - 16);
    const left = Math.max(8, Math.min(r.left, window.innerWidth - w - 8));
    const h = pop.current?.offsetHeight || 0;
    const below = r.bottom + 8;
    const top = below + h > window.innerHeight - 8 && r.top - h - 8 > 8 ? r.top - h - 8 : below;
    setPos({ left, top, width: w, origin: top < r.top ? "bottom left" : "top left" });
  }, [open, sub]);

  useEffect(() => {
    if (!open) return undefined;
    const close = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { if (sub) setSub(null); else { setOpen(false); btn.current?.focus(); } } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    pop.current?.querySelector("button")?.focus();
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [open, sub]);

  useEffect(() => { if (!open) setSub(null); }, [open]);

  const pick = v => { onChange(v); setOpen(false); btn.current?.focus(); };
  const item = o => (
    <button key={o.value} type="button" role="menuitemradio" aria-checked={value === o.value} className="fm-item" onClick={() => pick(o.value)}>
      <span className="fm-check" aria-hidden="true">{value === o.value && <Check size={17} strokeWidth={2.25} />}</span>
      <span className="menu-text">{o.label}</span>
      {o.count != null && <span className="fm-count num">{o.count}</span>}
    </button>
  );
  const group = options.find(o => o && o.label === sub && o.children);

  return (
    <>
      <button ref={btn} type="button" className={`fm-btn${value && anyLabel ? " on" : ""}${compact ? " compact" : ""}`} aria-haspopup="menu" aria-expanded={open}
        aria-label={compact ? `${label}: ${current ? current.label : ""}` : undefined}
        onClick={e => { e.stopPropagation(); setOpen(o => (canHover() ? true : !o)); }} {...hover.handlers}>
        {Icon && <Icon size={16} strokeWidth={1.75} aria-hidden="true" />}
        {!compact && <span>{current ? current.label : label}</span>}
        {!compact && <ChevronDown size={14} strokeWidth={2} aria-hidden="true" />}
      </button>
      {open && createPortal(
        <div ref={pop} className="menu-pop fm-pop" role="menu" aria-label={label} {...hover.handlers}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width, transformOrigin: pos.origin } : { visibility: "hidden" }}>
          {group ? (
            <div className="fm-level" key={sub}>
              <button type="button" className="fm-back" onClick={() => setSub(null)}>
                <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" /><span className="menu-text">{group.label}</span>
              </button>
              <hr />
              {group.children.map(item)}
            </div>
          ) : (
            <div className="fm-level">
              {anyLabel && <>{item({ value: "", label: anyLabel })}<hr /></>}
              {options.filter(Boolean).map((o, i) => o === "-"
                ? <hr key={`s${i}`} />
                : o.children
                  ? (
                    <button key={o.label} type="button" role="menuitem" aria-haspopup="menu" className={`fm-item${o.children.some(c => c.value === value) ? " has-on" : ""}`} onClick={() => setSub(o.label)}
                      onMouseEnter={() => hoverGroup(o.label)} onMouseLeave={leaveGroup}>
                      <span className="fm-check" aria-hidden="true">{o.children.some(c => c.value === value) && <Check size={17} strokeWidth={2.25} />}</span>
                      <span className="menu-text">{o.label}</span>
                      <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )
                  : item(o))}
            </div>
          )}
        </div>,
        document.body,
      )}
    </>
  );
}
