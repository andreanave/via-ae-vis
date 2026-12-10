import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useSwipe } from "../ui/useSwipe.js";
import BrandMark from "../ui/BrandMark.jsx";
import ProfileMenu from "../ui/ProfileMenu.jsx";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { useActor, useAssist } from "../lib/assist.jsx";
import { useBrand } from "../lib/brand.jsx";
import { Apple, Bell, BookOpen, CalendarDays, ClipboardList, ListChecks, House, CookingPot, Dumbbell, Link2, LogOut, Menu, MessageCircle, ShieldCheck, Users, UsersRound, UtensilsCrossed } from "lucide-react";
import Sheet from "../ui/Sheet.jsx";
import { initials } from "../lib/format.js";
import { supabase } from "../lib/supabase.js";
import { useUnreadCount } from "../features/messages/useNotifications.js";
import { setStudioAccent } from "../ui/theme.js";
import ThemePicker from "../ui/ThemePicker.jsx";
import { useSupplementDue } from "../features/athlete/useSupplementDue.js";
import { readLastScreen, writeLastScreen } from "../lib/lastScreen.js";
import DashboardIcon from "../ui/icons/DashboardIcon.jsx";
import { useCatalogSync } from "../lib/useCatalogSync.js";


// Moduli attivi dell'atleta (unione dei collegamenti): decidono quali schede mostrare in basso.
function useAthleteModules(athleteId, enabled) {
  const [modules, setModules] = useState(null);
  useEffect(() => {
    if (!enabled || !athleteId) return;
    let active = true;
    supabase.from("care_links").select("modules").eq("athlete_id", athleteId).eq("status", "active")
      .then(({ data }) => active && setModules(new Set((data || []).flatMap(r => r.modules || []))));
    return () => { active = false; };
  }, [athleteId, enabled]);
  return modules;
}

// Le cinque schede (la Dashboard aggiunta il 6/12 su richiesta di Nave) dell'atleta, da sinistra a destra come nel vocale del 30/11.
const TABS = [
  { to: "/", label: "Oggi", icon: House, end: true },
  { to: "/dashboard", label: "Dashboard", icon: DashboardIcon },
  { to: "/allenamento", label: "Allenamento", icon: Dumbbell, module: "training" },
  { to: "/alimentazione", label: "Nutrizione", icon: UtensilsCrossed, module: "nutrition" },
  { to: "/messaggi", label: "Chat", icon: MessageCircle },
];
const TAB_ROOTS = ["/", "/dashboard", "/allenamento", "/alimentazione", "/messaggi"];

export default function AppShell() {
  const { signOut, profile } = useAuth();
  const { viewAs, stop } = useAssist();
  const actor = useActor();
  const { brand } = useBrand();
  const unread = useUnreadCount(actor.id, !actor.assisting);
  const navigate = useNavigate();
  useCatalogSync(Boolean(profile));
  useEffect(() => { setStudioAccent(brand?.accent); return () => setStudioAccent(null); }, [brand?.accent]);
  const isProfessional = actor.role === "professional" || actor.isMaster;
  const exitAssist = () => { stop(); navigate("/gestione"); };
  const modules = useAthleteModules(actor.id, !isProfessional);
  const location = useLocation();
  const { pathname } = location;
  const navType = useNavigationType();
  // In palestra e nei check-in lo schermo resta tutto all'attività: niente barra in basso.
  const focused = ["/allenamento/seduta/", "/checkin/", "/settimanale"].some(p => pathname.startsWith(p));
  const showTabs = !isProfessional && !focused;
  const tabs = TABS.filter(t => !t.module || !modules || modules.has(t.module));
  // Pallino sulla scheda Nutrizione quando c'è un integratore da prendere.
  const suppsDue = useSupplementDue(actor.id, !isProfessional && !actor.assisting, pathname);

  // Scorrimento col dito: sulle schede dell'atleta si passa alla scheda accanto; dal bordo sinistro si torna indietro.
  const mainRef = useRef(null);
  const tabIndex = tabs.findIndex(t => t.to === pathname);
  const goTab = dir => { if (!isProfessional && tabIndex >= 0 && tabs[tabIndex + dir]) navigate(tabs[tabIndex + dir].to); };
  useSwipe(mainRef, {
    onLeft: () => goTab(1),
    onRight: () => goTab(-1),
    onEdgeBack: () => { if (!TAB_ROOTS.includes(pathname) && window.history.length > 1) navigate(-1); },
  });
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  // Ogni scheda ricorda dove eri (es. dentro un pasto o un esercizio): toccandola si torna lì,
  // toccandola di nuovo quando è già aperta si va al suo inizio (Nave 6/12: "non tiene l'attività").
  const tabOf = p => (p.startsWith("/allenamento") ? "/allenamento" : p.startsWith("/alimentazione") || p.startsWith("/cucina") || p.startsWith("/catalogo") ? "/alimentazione"
    : p.startsWith("/messaggi") || p.startsWith("/community") ? "/messaggi" : ["/dashboard", "/andamento"].some(x => p.startsWith(x)) ? "/dashboard"
    : ["/report", "/settimana"].some(x => p.startsWith(x)) || p === "/" ? "/" : null);
  // Nel telefono (localStorage), non solo nella sessione: chiudendo e riaprendo l'app le schede ricordano ancora dove eri.
  const tabKey = `app.tab-last.${actor.id}`;
  const [lastIn, setLastIn] = useState(() => { try { return JSON.parse(localStorage.getItem(tabKey) || "{}"); } catch { return {}; } });
  useEffect(() => {
    const t = tabOf(pathname);
    if (!t || pathname.startsWith("/allenamento/seduta/")) return;
    setLastIn(prev => {
      const next = { ...prev, [t]: pathname + location.search };
      try { localStorage.setItem(tabKey, JSON.stringify(next)); } catch { /* */ }
      return next;
    });
  }, [pathname, location.search]); // eslint-disable-line react-hooks/exhaustive-deps

  // Riaprendo l'app si torna all'ultima schermata, nel punto in cui eri (Nave 8/12: "non portarmi indietro di
  // schermate"). Solo se l'app riparte dalla pagina iniziale: un link da una notifica porta dove dice lui.
  const restored = useRef(false);
  const pendingScroll = useRef(null);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (actor.assisting || pathname !== "/" || location.search) return;
    const saved = readLastScreen(actor.id);
    if (saved && saved.path !== "/") {
      pendingScroll.current = saved.y || 0;
      navigate(saved.path, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (actor.assisting) return;
    const save = () => writeLastScreen(actor.id, pathname + location.search, window.scrollY);
    save();
    let t = null;
    const onScroll = () => { clearTimeout(t); t = setTimeout(save, 250); };
    const onHide = () => { if (document.visibilityState === "hidden") save(); };
    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onHide);
    return () => { clearTimeout(t); window.removeEventListener("scroll", onScroll); document.removeEventListener("visibilitychange", onHide); };
  }, [pathname, location.search, actor.id, actor.assisting]);

  // Tornando indietro si ritrova anche il punto della pagina in cui eri.
  const scrolls = useRef(new Map());
  useEffect(() => {
    const key = location.key;
    const back = navType === "POP" && scrolls.current.has(key);
    if (back || (navType === "REPLACE" && pendingScroll.current)) {
      const y = back ? scrolls.current.get(key) : pendingScroll.current;
      pendingScroll.current = null;
      let tries = 0;
      const again = () => { window.scrollTo(0, y); if (Math.abs(window.scrollY - y) > 4 && tries++ < 20) setTimeout(again, 60); };
      requestAnimationFrame(again);
    } else if (navType !== "REPLACE") window.scrollTo(0, 0);
    const onScroll = () => scrolls.current.set(key, window.scrollY);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Sezioni del professionista: barra laterale su computer, pannello a comparsa su telefono.
  const proNav = [
    { to: "/", label: "Atleti", icon: Users, end: true },
    { to: "/agenda", label: "Agenda", icon: CalendarDays },
    { to: "/riepilogo", label: "Riepilogo", icon: ListChecks },
    { to: "/messaggi", label: "Chat", icon: MessageCircle },
    { to: "/community", label: "Community", icon: UsersRound },
    { to: "/esercizi", label: "Esercizi", icon: Dumbbell },
    { to: "/catalogo", label: "Alimenti", icon: Apple },
    { to: "/ricettario", label: "Ricette", icon: BookOpen },
    ...(profile?.is_master && !viewAs ? [{ to: "/gestione", label: "Gestione", icon: ShieldCheck }] : []),
  ];
  const athleteExtra = [
    { to: "/report", label: "Report", icon: ClipboardList },
    { to: "/cucina", label: "Spesa e meal prep", icon: CookingPot },
    { to: "/cucina/ricette", label: "Ricette", icon: BookOpen },
  ];
  const nav = isProfessional ? proNav : [...tabs, ...athleteExtra];
  const navLinks = (
    <>
      {nav.map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className="side-link">
          <Icon strokeWidth={1.6} aria-hidden="true" /><span>{label}</span>
        </NavLink>
      ))}
    </>
  );
  const utilities = (
    <>
      <NavLink className="side-link" to="/notifiche">
        <Bell strokeWidth={1.6} aria-hidden="true" /><span>Notifiche</span>
        {unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
      </NavLink>
      <NavLink className="side-link" to="/collegamenti"><Link2 strokeWidth={1.6} aria-hidden="true" /><span>Collegamenti</span></NavLink>
      <ThemePicker className="side" />
      <button type="button" className="side-link" onClick={signOut}><LogOut strokeWidth={1.6} aria-hidden="true" /><span>Esci</span></button>
    </>
  );

  return (
    <div className={`shell${isProfessional ? " pro" : " athlete"}${focused ? " focused" : ""}`}>
      {profile?.is_master && viewAs && (
        <div className="assist-banner" role="status">
          <span>Modalità assistenza: stai vedendo l'app come {viewAs.full_name || "utente"} (sola lettura)</span>
          <button className="btn secondary" type="button" onClick={exitAssist}>Esci dall'assistenza</button>
        </div>
      )}
      <aside className="sidebar" aria-label="Menu">
        <div className="sidebar-brand"><BrandMark brand={brand} /></div>
        <nav aria-label="Sezioni" className="side-nav">{navLinks}</nav>
        <div className="side-nav side-bottom">
          {utilities}
          <div className="side-user"><span className="avatar sm" aria-hidden="true">{initials(actor.fullName) || "·"}</span><span>{actor.fullName}</span></div>
        </div>
      </aside>
      {isProfessional && (
        <header className="mobile-bar">
          <button type="button" className="icon-btn" aria-label="Apri il menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu strokeWidth={1.5} /></button>
          <BrandMark brand={brand} />
          <NavLink className="icon-btn" to="/notifiche" aria-label={unread ? `Notifiche, ${unread} da leggere` : "Notifiche"}>
            <Bell strokeWidth={1.5} aria-hidden="true" />
            {unread > 0 && <span className="badge icon-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
          </NavLink>
        </header>
      )}
      <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={actor.fullName || "Menu"}>
        <nav aria-label="Sezioni" className="side-nav in-sheet">{navLinks}<hr />{utilities}</nav>
      </Sheet>
      <main ref={mainRef} className={`content${showTabs ? " with-tabs" : ""}${isProfessional ? "" : " athlete-content"}`}>
        {/* Su telefono l'atleta ha la barra in basso: notifiche, tema ed esci stanno nel cerchio in alto. */}
        {!isProfessional && TAB_ROOTS.includes(pathname) && <div className="home-profile"><ProfileMenu unread={unread} /></div>}
        <div className="route" key={pathname.split("/").slice(0, 2).join("/")}><Outlet /></div>
      </main>
      {showTabs && (
        <nav aria-label="Navigazione principale" className="tabbar">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={tabOf(pathname) === to ? to : lastIn[to] || to} end={end}
              className={() => (tabOf(pathname) === to ? "active" : "")} aria-current={tabOf(pathname) === to ? "page" : undefined}>
              <Icon strokeWidth={1.5} aria-hidden="true" />
              <span>{label}{to === "/alimentazione" && suppsDue > 0 ? `, ${suppsDue === 1 ? "un integratore" : `${suppsDue} integratori`} da prendere` : ""}</span>
              {to === "/alimentazione" && suppsDue > 0 && <i className="tab-badge num" aria-hidden="true">{suppsDue}</i>}
            </NavLink>
          ))}
        </nav>
      )}
    </div>
  );
}
