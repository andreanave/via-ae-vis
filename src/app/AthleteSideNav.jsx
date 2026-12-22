import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { NavLink, useLocation, useNavigate } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { tabOf } from "./sections.js";
import { canHover, useMenuAim } from "../ui/hover.js";

// Colonna di sinistra dell'atleta su computer: una riga per sezione della barra. Passando col mouse su una
// riga si apre accanto il sottomenu con le sue schermate (Nave 12/12); col tocco o la tastiera si apre con
// la freccia. La riga porta all'inizio della sezione.
export default function AthleteSideNav({ sections, unread = 0 }) {
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const [flyout, setFlyout] = useState(null); // { tab, top, left }
  const timer = useRef(null);
  const pop = useRef(null);
  const here = pathname + search;
  useEffect(() => { setFlyout(null); }, [here]);
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (!flyout) return undefined;
    const away = e => { if (!pop.current?.contains(e.target) && !e.target.closest?.(".side-group")) setFlyout(null); };
    const key = e => { if (e.key === "Escape") setFlyout(null); };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [flyout]);

  const aiming = useMenuAim(Boolean(flyout));
  // Al passaggio del mouse (Nave 14/12, «troppo sensibili»): si apre dopo un attimo di sosta sulla riga e,
  // se un sottomenu è già aperto e il mouse sta andando verso di lui, le righe attraversate non lo cambiano.
  const hoverRow = (tab, el) => {
    clearTimeout(timer.current);
    if (flyout?.tab === tab) return;
    const tryShow = () => {
      if (flyout && aiming(pop.current?.getBoundingClientRect())) { timer.current = setTimeout(tryShow, 160); return; }
      show(tab, el);
    };
    timer.current = setTimeout(tryShow, flyout ? 220 : 140);
  };
  const show = (tab, el) => {
    clearTimeout(timer.current);
    const r = el.getBoundingClientRect();
    setFlyout({ tab, top: Math.max(8, Math.min(r.top - 6, window.innerHeight - 320)), left: r.right + 6 });
  };
  const hideSoon = () => { clearTimeout(timer.current); timer.current = setTimeout(() => setFlyout(null), 450); };
  const keep = () => clearTimeout(timer.current);
  const open = flyout && sections.find(s => s.tab === flyout.tab);

  return (
    <>
      {sections.map(sec => {
        const active = tabOf(pathname) === sec.tab && pathname !== "/notifiche"; // Notifiche ha la sua riga in fondo alla colonna
        const many = sec.pages.length > 1;
        return (
          <div key={sec.tab} className={`side-group${flyout?.tab === sec.tab ? " hover" : ""}`}
            onMouseEnter={many && canHover() ? e => hoverRow(sec.tab, e.currentTarget) : undefined}
            onMouseLeave={many && canHover() ? hideSoon : undefined}>
            <NavLink to={sec.tab} end={sec.tab === "/"} className={() => `side-link${active ? " active" : ""}`} aria-current={active ? "page" : undefined}>
              <sec.icon strokeWidth={1.6} aria-hidden="true" /><span>{sec.label}</span>
              {sec.tab === "/messaggi" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
            </NavLink>
            {many && (
              <button type="button" className="side-more" aria-label={`Schermate di ${sec.label}`} aria-haspopup="menu" aria-expanded={flyout?.tab === sec.tab}
                onClick={e => (flyout?.tab === sec.tab ? setFlyout(null) : show(sec.tab, e.currentTarget.parentElement))}>
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" />
              </button>
            )}
          </div>
        );
      })}
      {open && createPortal(
        <div ref={pop} className="menu-pop side-flyout" role="menu" aria-label={open.label}
          style={{ top: flyout.top, left: flyout.left, width: 260 }} onMouseEnter={keep} onMouseLeave={canHover() ? hideSoon : undefined}>
          {open.pages.map(pg => {
            const cur = pg.to === here || (pg.to === pathname && !open.pages.some(o => o.to === here));
            return (
              <button key={pg.to} type="button" role="menuitem" aria-current={cur ? "page" : undefined}
                onClick={() => { setFlyout(null); if (!cur) navigate(pg.to); }}>
                <span className="menu-text">{pg.label}{pg.hint && <small>{pg.hint}</small>}</span>
                {pg.to === "/notifiche" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
                <pg.icon size={18} strokeWidth={1.75} aria-hidden="true" />
              </button>
            );
          })}
        </div>,
        document.body,
      )}
    </>
  );
}
