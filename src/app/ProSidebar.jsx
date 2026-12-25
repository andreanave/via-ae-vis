import { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import BrandMark from "../ui/BrandMark.jsx";
import ProfileMenu from "../ui/ProfileMenu.jsx";
import { openPalette } from "../ui/desk/CommandPalette.jsx";
import { navActive } from "./proNav.js";

const KEY = "app.side-rail";
const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || "");
export const shortcutLabel = isMac ? "⌘K" : "Ctrl K";
const badge = n => (n > 99 ? "99+" : n);

function NavItem({ item, counts }) {
  const { to, label, icon: Icon, count } = item;
  const on = navActive(item, useLocation().pathname);
  const n = count ? counts[count] || 0 : 0;
  return (
    <Link to={to} className={`side-link${on ? " active" : ""}`} aria-current={on ? "page" : undefined} title={label}>
      <Icon strokeWidth={1.6} aria-hidden="true" /><span className="side-label">{label}</span>
      {n > 0 && <span className="badge" aria-label={`${n} da leggere`}>{badge(n)}</span>}
    </Link>
  );
}

// Elenco delle sezioni a gruppi: lo usano la colonna (computer e tablet) e il menu a comparsa (telefono).
export function ProNavList({ groups, counts }) {
  return groups.map(g => (
    <div className="side-section" key={g.label} role="group" aria-label={g.label}>
      {!g.bare && <span className="side-section-title" aria-hidden="true">{g.label}</span>}
      {g.items.map(i => <NavItem key={i.to} item={i} counts={counts} />)}
    </div>
  ));
}

// Schermate della stessa voce, come linguette in cima alla pagina (computer e tablet).
export function PageTabs({ label, tabs, counts }) {
  const { pathname } = useLocation();
  return (
    <nav className="page-tabs desk-tabs" aria-label={label}>
      {tabs.map(t => {
        const on = navActive(t, pathname);
        const n = t.count ? counts[t.count] || 0 : 0;
        return (
          <Link key={t.to} to={t.to} aria-current={on ? "page" : undefined}>
            <t.icon size={16} strokeWidth={1.75} aria-hidden="true" />{t.label}
            {n > 0 && <span className="num hot" aria-label={`${n} da leggere`}>{badge(n)}</span>}
          </Link>
        );
      })}
    </nav>
  );
}

const NOTIFICHE = { to: "/notifiche", label: "Notifiche", icon: Bell, count: "notifiche" };

// Colonna del coach e del master: larga con le scritte su computer (si può restringere), stretta sul tablet.
export default function ProSidebar({ brand, groups, counts }) {
  const [rail, setRail] = useState(() => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } });
  const toggle = () => setRail(r => { try { localStorage.setItem(KEY, r ? "0" : "1"); } catch { /* resta per questa sessione */ } return !r; });
  return (
    <aside className={`sidebar pro-side${rail ? " rail" : ""}`} aria-label="Menu">
      <div className="sidebar-brand">
        <BrandMark brand={brand} />
        <button type="button" className="icon-btn side-toggle" onClick={toggle} aria-label={rail ? "Allarga il menu" : "Restringi il menu"} title={rail ? "Allarga il menu" : "Restringi il menu"}>
          {rail ? <PanelLeftOpen size={18} strokeWidth={1.6} aria-hidden="true" /> : <PanelLeftClose size={18} strokeWidth={1.6} aria-hidden="true" />}
        </button>
      </div>
      <button type="button" className="side-search" onClick={openPalette} title={`Cerca (${shortcutLabel})`} aria-keyshortcuts="Control+K Meta+K">
        <Search size={17} strokeWidth={1.75} aria-hidden="true" /><span className="side-label">Cerca</span><kbd>{shortcutLabel}</kbd>
      </button>
      <nav aria-label="Sezioni" className="side-nav"><ProNavList groups={groups} counts={counts} /></nav>
      <div className="side-nav side-bottom">
        <NavItem item={NOTIFICHE} counts={counts} />
        <ProfileMenu variant="side" athlete={false} />
      </div>
    </aside>
  );
}
