import { onPageScroll } from "../lib/scroller.js";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { ChevronDown, ChevronRight, Menu as MenuIcon, X } from "lucide-react";
import { useSectionNav } from "../app/sectionNav.jsx";
import { tabOf } from "../app/sections.js";
import { canHover, useHoverIntent } from "./hover.js";
import ProfileMenu from "./ProfileMenu.jsx";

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
  // Menu laterale da sinistra (Nave 12/12: «il menu a tendina sotto la freccina è scomodo»): hamburger accanto
  // al titolo, tocco sul titolo o trascinando dal bordo sinistro nelle schermate principali. Su PC resta il menu al passaggio.
  const [drawer, setDrawer] = useState(false);
  useEffect(() => {
    if (!enabled) return undefined;
    const openIt = () => setDrawer(true);
    window.addEventListener("app:open-sections", openIt);
    return () => window.removeEventListener("app:open-sections", openIt);
  }, [enabled]);
  useEffect(() => { setDrawer(false); }, [here]);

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
    const stop = onPageScroll(scroll);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); stop(); };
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
    <h1 className={`section-title with-burger ${className}`.trim()}>
      <button type="button" className="nav-burger" aria-label="Apri il menu delle sezioni" aria-expanded={drawer} onClick={() => setDrawer(true)}>
        <MenuIcon size={22} strokeWidth={2} aria-hidden="true" />
      </button>
      <button ref={btn} type="button" className="section-title-btn" aria-haspopup="menu" aria-expanded={open || drawer}
        onClick={() => (canHover() ? setOpen(true) : setDrawer(true))} {...hover.handlers}>
        <span>{children}</span>
        <span className="section-title-chev" aria-hidden="true"><ChevronDown size={18} strokeWidth={2.25} /></span>
        <span className="sr-only">, menu delle sezioni</span>
      </button>
      {open && createPortal(
        <div ref={pop} className="menu-pop section-pop main-menu" aria-label="Sezioni" {...hover.menuHandlers}
          style={pos ? { left: pos.left, top: pos.top, width: pos.width, maxHeight: pos.maxHeight } : { visibility: "hidden" }}>
          <SectionGroups sections={sections} pathname={pathname} here={here} unread={nav?.unread || 0} onGo={() => setOpen(false)} />
        </div>,
        document.body,
      )}
      {drawer && createPortal(<SectionDrawer sections={sections} pathname={pathname} here={here} unread={nav?.unread || 0} onClose={() => setDrawer(false)} />, document.body)}
    </h1>
  );
}

// Pannello laterale con tutte le sezioni, chiuse come il menu del titolo (Nave 12/12 e 13/12: «prima mi mostrava
// il sottomenu»): il tocco su una sezione apre le sue schermate, una sezione alla volta; una sezione con una sola
// schermata porta subito lì.
function SectionDrawer({ sections, pathname, here, unread, onClose }) {
  const navigate = useNavigate();
  const [expanded, setExpanded] = useState(null);
  const panel = useRef(null);
  const [closing, setClosing] = useState(false);
  const current = tabOf(pathname);
  const close = () => { setClosing(true); setTimeout(onClose, 180); };
  useEffect(() => {
    // Con le impostazioni aperte sopra, Esc chiude prima quelle.
    const key = e => { if (e.key === "Escape" && !document.querySelector(".sheet-layer")) close(); };
    document.addEventListener("keydown", key);
    panel.current?.querySelector(".sd-group.here .sd-head")?.focus();
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = prev; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Trascinando il pannello verso sinistra si chiude.
  const drag = useRef(null);
  // I tocchi nelle impostazioni aperte da qui arrivano anche al pannello: non contano.
  const onDown = e => { if (!panel.current?.contains(e.target)) return; drag.current = { x: e.clientX, y: e.clientY }; };
  const onUp = e => { const d = drag.current; drag.current = null; if (d && d.x - e.clientX > 60 && Math.abs(e.clientY - d.y) < 50) close(); };
  const isHere = (pg, pages) => pg.to === here || (pg.to === pathname && !pages.some(o => o.to === here));
  return (
    <div className={`side-drawer${closing ? " closing" : ""}`} role="dialog" aria-modal="true" aria-label="Sezioni">
      <div className="side-drawer-backdrop" onClick={close} />
      <nav ref={panel} className="side-drawer-panel" onPointerDown={onDown} onPointerUp={onUp}>
        <div className="side-drawer-head">
          <strong>Sezioni</strong>
          <button type="button" className="icon-btn" aria-label="Chiudi il menu" onClick={close}><X size={20} strokeWidth={2} aria-hidden="true" /></button>
        </div>
        <ul className="side-drawer-list">
          {sections.map(sec => {
            const isOpen = expanded === sec.tab;
            const only = sec.pages.length === 1 ? sec.pages[0] : null;
            const id = `sd-${sec.tab.replace(/\W/g, "") || "oggi"}`;
            const here = current === sec.tab;
            return (
              <li key={sec.tab} className={`sd-group${isOpen ? " open" : ""}${here ? " here" : ""}`}>
                <ul>
                  <li>
                    <button type="button" className="sd-head" aria-expanded={only ? undefined : isOpen} aria-controls={only ? undefined : id}
                      aria-current={only && isHere(only, sec.pages) ? "page" : undefined}
                      onClick={() => {
                        if (only) { if (!isHere(only, sec.pages)) navigate(only.to); close(); return; }
                        setExpanded(isOpen ? null : sec.tab);
                      }}>
                      <sec.icon size={20} strokeWidth={1.6} aria-hidden="true" />
                      <span className="menu-text">{sec.label}
                        {!isOpen && !only && <small>{here && <b>Sei qui · </b>}{sec.pages.slice(1).map(pg => pg.label).join(" · ")}</small>}
                        {isOpen && here && <small><b>Sei qui</b></small>}
                      </span>
                      {sec.tab === "/messaggi" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
                      {only
                        ? <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                        : <ChevronDown size={18} strokeWidth={2} aria-hidden="true" className="sd-chev" />}
                    </button>
                  </li>
                </ul>
                {isOpen && (
                  <ul id={id} className="sd-pages" aria-label={sec.label}>
                    {sec.pages.map(pg => (
                      <li key={pg.to}>
                        <button type="button" aria-current={isHere(pg, sec.pages) ? "page" : undefined}
                          onClick={() => { if (!isHere(pg, sec.pages)) navigate(pg.to); close(); }}>
                          <pg.icon size={18} strokeWidth={1.6} aria-hidden="true" />
                          <span className="menu-text">{pg.label}{pg.hint && <small>{pg.hint}</small>}</span>
                          <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
        <div className="sd-foot"><ProfileMenu variant="side" athlete training={sections.some(x => x.tab === "/allenamento")} /></div>
      </nav>
    </div>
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
          // Si apre col clic anche su PC (Nave 14/12): aprendosi al passaggio, le sezioni si chiudevano e si
          // riaprivano sotto il mouse e l'elenco saltava.
          <li key={sec.tab} className={`main-menu-group${isOpen ? " open" : ""}${current === sec.tab ? " here" : ""}`}>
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
