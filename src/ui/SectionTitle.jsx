import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronDown } from "lucide-react";
import { useSectionNav } from "../app/sectionNav.jsx";
import { tabOf } from "../app/sections.js";
import { canHover, useHoverIntent } from "./hover.js";

// Titolo grande della fascia = menu principale dell'atleta (in alto a sinistra). Dentro ci sono tutte le
// sezioni della barra, ognuna chiusa: si apre al tocco (Nave 12/12: "vorrei che partano da chiuse e nel caso
// apro io"). Su computer il menu e le sezioni si aprono al passaggio del mouse. La sezione in cui sei è
// segnata ma resta chiusa. Altrove (coach, schermate di dettaglio) è un titolo normale.
export default function SectionTitle({ children, className = "" }) {
  const nav = useSectionNav();
  const { pathname, search } = useLocation();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const btn = useRef(null);
  const pop = useRef(null);
  const here = pathname + search;
  const sections = nav?.sections || [];
  const section = sections.find(s => s.tab === tabOf(pathname));
  const pages = section?.pages || [];
  const isPage = pages.some(pg => pg.to === here || (pg.to === pathname && !pages.some(o => o.to === here)));
  const enabled = sections.length > 1 && isPage;
  const hover = useHoverIntent(setOpen);

  useLayoutEffect(() => {
    if (!open || !btn.current) return;
    const r = btn.current.getBoundingClientRect();
    const w = Math.min(310, window.innerWidth - 24);
    setPos({ left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)), top: r.bottom + 8, width: w, maxHeight: window.innerHeight - r.bottom - 24 });
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (!pop.current?.contains(e.target) && !btn.current?.contains(e.target)) setOpen(false); };
    // Tastiera da menu (revisione ChatGPT 12/12): frecce, Home, End tra le voci; Esc o Tab chiudono e tornano al titolo.
    const key = e => {
      const items = [...(pop.current?.querySelectorAll("button, a[href]") || [])].filter(el => !el.disabled && el.offsetParent !== null);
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
    const scroll = () => setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    window.addEventListener("scroll", scroll, { passive: true });
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); window.removeEventListener("scroll", scroll); };
  }, [open]);
  useEffect(() => { setOpen(false); }, [here]);
  // All'apertura il fuoco va sulla voce attiva (o sulla prima).
  useEffect(() => {
    if (!open || !pos) return;
    const el = pop.current?.querySelector('[aria-current="page"]') || pop.current?.querySelector(".main-menu-group.here .main-menu-head") || pop.current?.querySelector("button");
    el?.focus();
  }, [open, pos]);

  if (!enabled) return <h1 className={className || undefined}>{children}</h1>;
  return (
    <h1 className={`section-title ${className}`.trim()}>
      <button ref={btn} type="button" className="section-title-btn" aria-haspopup="menu" aria-expanded={open}
        onClick={() => setOpen(o => (canHover() ? true : !o))} {...hover.handlers}>
        <span>{children}</span>
        <span className="section-title-chev" aria-hidden="true"><ChevronDown size={18} strokeWidth={2.25} /></span>
        <span className="sr-only">, menu delle sezioni</span>
      </button>
      {open && createPortal(
        <div ref={pop} className="menu-pop section-pop main-menu" aria-label="Sezioni" {...hover.handlers}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight } : { visibility: "hidden" }}>
          <SectionGroups sections={sections} pathname={pathname} here={here} unread={nav?.unread || 0} onGo={() => setOpen(false)} />
        </div>,
        document.body,
      )}
    </h1>
  );
}

// Elenco delle sezioni a fisarmonica, tutte chiuse all'apertura. Una sola aperta alla volta, per restare corto.
export function SectionGroups({ sections, pathname, here, unread = 0, onGo }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(null);
  const current = tabOf(pathname);
  const isHere = (pg, pages) => pg.to === here || (pg.to === pathname && !pages.some(o => o.to === here));
  return (
    <ul className="main-menu-groups">
      {sections.map(sec => {
        const isOpen = expanded === sec.tab;
        const id = `mm-${sec.tab.replace(/\W/g, "") || "oggi"}`;
        return (
          <li key={sec.tab} className={`main-menu-group${isOpen ? " open" : ""}${current === sec.tab ? " here" : ""}`}
            onMouseEnter={canHover() ? () => setExpanded(sec.tab) : undefined}>
            <button type="button" className="main-menu-head" aria-expanded={isOpen} aria-controls={id}
              onClick={() => setExpanded(isOpen ? null : sec.tab)}>
              <sec.icon size={20} strokeWidth={1.5} aria-hidden="true" />
              <span className="menu-text">{sec.label}
                {!isOpen && <small>{current === sec.tab && <b>Sei qui · </b>}{sec.pages.slice(1).map(pg => pg.label).join(" · ")}</small>}
                {isOpen && current === sec.tab && <small><b>Sei qui</b></small>}
              </span>
              {sec.tab === "/messaggi" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
              <ChevronDown className="main-menu-chev" size={18} strokeWidth={2} aria-hidden="true" />
            </button>
            {isOpen && (
              <ul id={id} className="main-menu-pages" role="menu" aria-label={sec.label}>
                {sec.pages.map(pg => (
                  <li key={pg.to}>
                    <button type="button" role="menuitem" aria-current={isHere(pg, sec.pages) ? "page" : undefined}
                      onClick={() => { onGo?.(); if (!isHere(pg, sec.pages)) navigate(pg.to); }}>
                      <pg.icon size={18} strokeWidth={1.6} aria-hidden="true" />
                      <span className="menu-text">{pg.label}{pg.hint && <small>{pg.hint}</small>}</span>
                      {pg.to === "/notifiche" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}
