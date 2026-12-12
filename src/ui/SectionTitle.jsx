import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { Check, ChevronDown } from "lucide-react";
import { useSectionNav } from "../app/sectionNav.jsx";
import { tabOf } from "../app/sections.js";

// Titolo grande della fascia. Sulle schermate principali di una scheda dell'atleta (Oggi, Allenamento,
// Nutrizione...) si tocca e si apre il menu con le altre schermate della stessa scheda, come i titoli a
// menu di iOS. Altrove (coach, schermate di dettaglio) è un titolo normale.
export default function SectionTitle({ children, className = "" }) {
  const nav = useSectionNav();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);
  const here = pathname + search;
  const section = nav?.sections?.find(s => s.tab === tabOf(pathname));
  const pages = section?.pages || [];
  const isPage = pages.some(pg => pg.to === here || (pg.to === pathname && !pages.some(o => o.to === here)));
  const enabled = pages.length > 1 && isPage;

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = Math.min(290, window.innerWidth - 24);
    setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top: r.bottom + 8, width: w });
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    // Tastiera da menu (revisione ChatGPT 12/12): frecce, Home, End; Esc o Tab chiudono e tornano al titolo.
    const key = e => {
      const items = [...(pop.current?.querySelectorAll('[role="menuitem"]') || [])];
      const i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); setOpen(false); btn.current?.focus(); }
      else if (e.key === "Tab") setOpen(false);
      else if (items.length && ["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
        e.preventDefault();
        const n = e.key === "Home" ? 0 : e.key === "End" ? items.length - 1
          : (i + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
        items[n].focus();
      }
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", () => setOpen(false), { once: true, passive: true });
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [here]);
  // All'apertura il fuoco va sulla voce attiva (o sulla prima).
  useEffect(() => {
    if (!open || !pos) return;
    const el = pop.current?.querySelector('[aria-current="page"]') || pop.current?.querySelector('[role="menuitem"]');
    el?.focus();
  }, [open, pos]);

  if (!enabled) return <h1 className={className || undefined}>{children}</h1>;
  const current = pg => pg.to === here || (pg.to === pathname && !pages.some(o => o.to === here));
  return (
    <h1 className={`section-title ${className}`.trim()}>
      <button ref={btn} type="button" className="section-title-btn" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(o => !o)}>
        <span>{children}</span>
        <span className="section-title-chev" aria-hidden="true"><ChevronDown size={18} strokeWidth={2.25} /></span>
        <span className="sr-only">, altre schermate di {section.label}</span>
      </button>
      {open && createPortal(
        <div ref={pop} className="menu-pop section-pop" role="menu" aria-label={section.label}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { visibility: "hidden" }}>
          {pages.map(pg => (
            <button key={pg.to} type="button" role="menuitem" aria-current={current(pg) ? "page" : undefined}
              onClick={() => { setOpen(false); if (current(pg)) btn.current?.focus(); else navigate(pg.to); }}>
              <span className="section-pop-icon" aria-hidden="true">{current(pg) ? <Check size={16} strokeWidth={2.5} /> : null}</span>
              <span className="menu-text">{pg.label}</span>
              <pg.icon size={18} strokeWidth={1.75} aria-hidden="true" />
            </button>
          ))}
        </div>,
        document.body,
      )}
    </h1>
  );
}
