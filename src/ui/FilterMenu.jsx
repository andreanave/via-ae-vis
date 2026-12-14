import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { canHover, useHoverIntent, useMenuAim } from "./hover.js";

// Filtro a menu di vetro con sottomenu (Nave 10/12, come i menu di iOS): una voce "qualsiasi" in cima,
// voci dirette con la spunta e gruppi con la freccia che aprono un secondo livello dentro lo stesso menu.
// options: [{ value, label, count }] | { label, children: [...] } | "-"
export default function FilterMenu({ label, icon: Icon, anyLabel, value, onChange, options, compact = false }) {
  const [open, setOpen] = useState(false);
  const [sub, setSub] = useState(null); // gruppo aperto
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);
  // Su computer il menu si apre al passaggio del mouse (Nave 12/12) e un gruppo apre il suo sottomenu accanto,
  // senza sostituire l'elenco (Nave 14/12: «troppo sensibili, non si riesce a passare dal menu al sottomenu»).
  // Il sottomenu cambia solo se il mouse si ferma su un altro gruppo, non mentre lo attraversa andando verso destra.
  // Col tocco il gruppo apre il secondo livello dentro lo stesso menu, con «Indietro».
  const hover = useHoverIntent(setOpen);
  const [side, setSide] = useState(false); // sottomenu accanto (mouse) o dentro (tocco)
  const [fly, setFly] = useState(null); // { top, left }
  const flyRef = useRef(null);
  const aiming = useMenuAim(open && side);
  const groupTimer = useRef(null);
  useEffect(() => () => clearTimeout(groupTimer.current), []);
  const openSide = (name, el) => {
    const r = el.getBoundingClientRect();
    const p = pop.current.getBoundingClientRect();
    const w = 260;
    const right = p.right + 6 + w <= window.innerWidth - 8;
    setSide(true);
    setFly({ top: r.top - 6, left: right ? p.right + 6 : p.left - 6 - w, width: w, row: r.top });
    setSub(name);
  };
  const hoverGroup = (name, el) => {
    if (!canHover()) return;
    clearTimeout(groupTimer.current);
    if (sub === name) return;
    const tryOpen = () => {
      if (sub && aiming(flyRef.current?.getBoundingClientRect())) { groupTimer.current = setTimeout(tryOpen, 160); return; }
      openSide(name, el);
    };
    groupTimer.current = setTimeout(tryOpen, sub ? 220 : 120);
  };
  const leaveGroup = () => clearTimeout(groupTimer.current);
  const hoverPlain = () => {
    if (!canHover() || !sub) return;
    clearTimeout(groupTimer.current);
    const tryClose = () => {
      if (aiming(flyRef.current?.getBoundingClientRect())) { groupTimer.current = setTimeout(tryClose, 160); return; }
      setSub(null);
    };
    groupTimer.current = setTimeout(tryClose, 260);
  };
  const clickGroup = (name, el) => {
    clearTimeout(groupTimer.current);
    if (canHover()) { if (sub === name) setSub(null); else openSide(name, el); }
    else { setSide(false); setSub(name); }
  };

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
    setPos({ left, top, width: w, maxHeight: Math.max(160, window.innerHeight - top - 12), origin: top < r.top ? "bottom left" : "top left" });
  }, [open]);

  // Col tocco il secondo livello è più lungo: se sotto non c'è posto il menu sale, invece di restare
  // una striscia da scorrere in fondo allo schermo (Nave 14/12).
  useLayoutEffect(() => {
    if (!open || side || !sub || !pop.current) return;
    const h = pop.current.scrollHeight;
    setPos(p => {
      if (!p || p.top + h <= window.innerHeight - 12) return p;
      const top = Math.max(12, window.innerHeight - 12 - h);
      return { ...p, top, maxHeight: window.innerHeight - top - 12 };
    });
  }, [open, side, sub]);

  // Il sottomenu accanto non esce dallo schermo in basso.
  useLayoutEffect(() => {
    if (!side || !sub || !fly || !flyRef.current) return;
    const h = flyRef.current.offsetHeight;
    const top = Math.max(8, Math.min(fly.top, window.innerHeight - h - 8));
    if (top !== fly.top) setFly(f => ({ ...f, top }));
  }, [side, sub, fly]);

  useEffect(() => {
    if (!open) return undefined;
    const close = e => { if (!pop.current?.contains(e.target) && !flyRef.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { if (sub) setSub(null); else { setOpen(false); btn.current?.focus(); } } };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", close); document.removeEventListener("keydown", key); };
  }, [open, sub]);
  // Il fuoco va nel menu solo da tastiera o col tocco sul livello interno, non a ogni passaggio del mouse.
  useEffect(() => {
    if (!open || canHover()) return;
    pop.current?.querySelector("button")?.focus({ preventScroll: true });
  }, [open, sub]);

  useEffect(() => { if (!open) { setSub(null); setSide(false); setFly(null); clearTimeout(groupTimer.current); } }, [open]);

  const pick = v => { onChange(v); setOpen(false); btn.current?.focus(); };
  const item = (o, main = false) => (
    <button key={o.value} type="button" role="menuitemradio" aria-checked={value === o.value} className="fm-item" onClick={() => pick(o.value)}
      onMouseEnter={main ? hoverPlain : undefined} onMouseLeave={main ? leaveGroup : undefined}>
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
        <div ref={pop} className="menu-pop fm-pop" role="menu" aria-label={label} {...hover.menuHandlers}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight, transformOrigin: pos.origin } : { visibility: "hidden" }}>
          {group && !side ? (
            <div className="fm-level" key={sub}>
              <button type="button" className="fm-back" onClick={() => setSub(null)}>
                <ChevronLeft size={18} strokeWidth={2} aria-hidden="true" /><span className="menu-text">{group.label}</span>
              </button>
              <hr />
              {group.children.map(c => item(c))}
            </div>
          ) : (
            <div className="fm-level">
              {anyLabel && <>{item({ value: "", label: anyLabel }, true)}<hr /></>}
              {options.filter(Boolean).map((o, i) => o === "-"
                ? <hr key={`s${i}`} />
                : o.children
                  ? (
                    <button key={o.label} type="button" role="menuitem" aria-haspopup="menu" aria-expanded={side && sub === o.label}
                      className={`fm-item${o.children.some(c => c.value === value) ? " has-on" : ""}${side && sub === o.label ? " sub-open" : ""}`}
                      onClick={e => clickGroup(o.label, e.currentTarget)}
                      onMouseEnter={e => hoverGroup(o.label, e.currentTarget)} onMouseLeave={leaveGroup}>
                      <span className="fm-check" aria-hidden="true">{o.children.some(c => c.value === value) && <Check size={17} strokeWidth={2.25} />}</span>
                      <span className="menu-text">{o.label}</span>
                      <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
                    </button>
                  )
                  : item(o, true))}
            </div>
          )}
        </div>,
        document.body,
      )}
      {open && side && group && fly && createPortal(
        <div ref={flyRef} className="menu-pop fm-pop fm-fly" role="menu" aria-label={group.label} {...hover.menuHandlers}
          onMouseEnter={() => { hover.cancel(); clearTimeout(groupTimer.current); }}
          style={{ left: fly.left, top: fly.top, width: fly.width, maxHeight: window.innerHeight - 16 }}>
          <div className="fm-level" key={sub}>{group.children.map(c => item(c))}</div>
        </div>,
        document.body,
      )}
    </>
  );
}
