import { onPageScroll, scrollToY, scrollY } from "../lib/scroller.js";
import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import ErrorBoundary from "./ErrorBoundary.jsx";
import { createPortal } from "react-dom";
import { Link, NavLink, Outlet, useLocation, useNavigate, useNavigationType } from "react-router-dom";
import { useSwipe } from "../ui/useSwipe.js";
// Stili della navigazione (10/12) importati qui e non in main.jsx: meno conflitti con i rami aperti in parallelo.
import "../styles/navigazione-1012.css";
import "../styles/giorni-1112.css";
import "../styles/eta-piani-1112.css";
import "../styles/correzioni-1212.css";
import { SectionNavContext } from "./sectionNav.jsx";
import { ATHLETE_SECTIONS, navKind, readActiveWorkout, sectionsFor, tabOf } from "./sections.js";
import BrandMark from "../ui/BrandMark.jsx";
import ProfileMenu from "../ui/ProfileMenu.jsx";
import AthleteSideNav from "./AthleteSideNav.jsx";
import ProSidebar, { PageTabs, ProNavList } from "./ProSidebar.jsx";
import { flatNav, flatPages, isProRoot, navActive, pageTabs, phoneNavFor, proNavFor } from "./proNav.js";
import { useDesk } from "../ui/desk/useDesk.js";
import CommandPalette, { openPalette } from "../ui/desk/CommandPalette.jsx";
import { loadLinks } from "../features/coach/announcementsApi.js";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { useActor, useAssist } from "../lib/assist.jsx";
import { logViewAs } from "../lib/assistLog.js";
import { useBrand } from "../lib/brand.jsx";
import { Bell, Menu, RefreshCw, Search, Sparkles } from "lucide-react";
import ActionMenu from "../ui/Menu.jsx";
import Sheet from "../ui/Sheet.jsx";
import { supabase } from "../lib/supabase.js";
import { useUnreadCount } from "../features/messages/useNotifications.js";
import { useStudioLook } from "../ui/studio/useStudioLook.js";
import { usePersonalAccent } from "../ui/studio/personalAccent.js";
import { BADGE_EVENT, badgeCount, badgeEnabled } from "../lib/appBadge.js";
import { useSupplementDue } from "../features/athlete/useSupplementDue.js";
import { readLastScreen, writeLastScreen } from "../lib/lastScreen.js";
import { backIsParent, historyIdx, parentOf, previousPath, recordHistory } from "../lib/backNav.js";
import { useCatalogSync } from "../lib/useCatalogSync.js";
import { flushOutbox } from "../lib/outbox.js";
import { usePullRefresh } from "../ui/usePullRefresh.js";
import WhatsNew from "../features/athlete/WhatsNew.jsx";
import WelcomeGuide from "../features/guide/WelcomeGuide.jsx";
import ControllerAsk from "../features/privacy/ControllerAsk.jsx";
import AppNews from "../features/news/AppNews.jsx";
import NotificationBanner from "../features/notifications/NotificationBanner.jsx";
import { usePushUpkeep } from "../features/notifications/usePushUpkeep.js";
import { useAthleteModules } from "../lib/useAthleteModules.js";
import { Snowfall } from "../ui/Winter.jsx";
import { UnsavedGuardHost, confirmLeave } from "../lib/unsavedGuard.jsx";
import { isAlone } from "../lib/soloState.js";

// Le cinque schede (la Dashboard aggiunta il 6/12 su richiesta di Nave) vengono dallo stesso elenco del menu
// (ATHLETE_SECTIONS), così barra, menu e pressione lunga non possono divergere (revisione ChatGPT 12/12).
const TABS = ATHLETE_SECTIONS.map(s => ({ to: s.tab, label: s.label, icon: s.icon, module: s.module, end: s.tab === "/" }));
const TAB_ROOTS = TABS.map(t => t.to);
// Schermate di sola lettura che si aggiornano tirando giù.
const REFRESHABLE = [...TAB_ROOTS, "/dashboard", "/andamento", "/settimana", "/allenamento/storico", "/community", "/notifiche"];

export default function AppShell() {
  const { profile } = useAuth();
  const { viewAs, start, edit, stop } = useAssist();
  const actor = useActor();
  const { brand } = useBrand();
  const unread = useUnreadCount(actor.id, !actor.remote);
  // Sulla Chat solo i messaggi da leggere; tutte le notifiche hanno la loro campanella (Nave 19/12).
  const unreadChat = useUnreadCount(actor.id, !actor.remote, "/messaggi");
  const navigate = useNavigate();
  // Numero dei non letti sull'icona dell'app, come le app vere (Nave 12/12). Su iPhone serve l'app aggiunta
  // alla Home con le notifiche permesse; dove non c'è l'API non succede niente.
  // Si spegne dal profilo > Impostazioni > "Numero sull'icona" (src/lib/appBadge.js).
  const [badgeOn, setBadgeOn] = useState(badgeEnabled);
  useEffect(() => {
    const sync = () => setBadgeOn(badgeEnabled());
    window.addEventListener(BADGE_EVENT, sync);
    return () => window.removeEventListener(BADGE_EVENT, sync);
  }, []);
  useEffect(() => {
    if (actor.remote || !("setAppBadge" in navigator)) return;
    const n = badgeCount(unread, badgeOn);
    (n ? navigator.setAppBadge(n) : navigator.clearAppBadge?.())?.catch?.(() => {});
  }, [unread, actor.remote, badgeOn]);
  useCatalogSync(Boolean(profile));
  usePushUpkeep(actor.id, !actor.remote);
  // Finestre all'apertura: guida del primo accesso, poi novità del coach, poi novità dell'app. Quelle dell'app
  // si mostrano solo se non se n'è aperta un'altra: una alla volta, il resto alla prossima apertura.
  const [guideDone, setGuideDone] = useState(false);
  const [coachNewsDone, setCoachNewsDone] = useState(false);
  const [studioAsked, setStudioAsked] = useState(false);
  const [windowShown, setWindowShown] = useState(false);
  // Coda di check-in, pasti e messaggi salvati senza rete: parte all'avvio, al ritorno della rete e in primo piano.
  useEffect(() => {
    if (actor.remote) return undefined;
    const go = () => { if (navigator.onLine !== false) flushOutbox(supabase).catch(() => {}); };
    go();
    const vis = () => document.visibilityState === "visible" && go();
    window.addEventListener("online", go);
    document.addEventListener("visibilitychange", vis);
    const t = setInterval(go, 60000);
    return () => { window.removeEventListener("online", go); document.removeEventListener("visibilitychange", vis); clearInterval(t); };
  }, [actor.remote]);
  useStudioLook(brand, usePersonalAccent(actor));
  const isProfessional = actor.role === "professional" || actor.isMaster;
  // I fogli stanno fuori da .shell (portale su body): questa classe dice al CSS che sono del coach o del master.
  useEffect(() => {
    document.documentElement.classList.toggle("pro-desk", isProfessional);
    return () => document.documentElement.classList.remove("pro-desk");
  }, [isProfessional]);
  const exitAssist = async () => { if (await confirmLeave()) { stop(); navigate("/gestione"); } };
  // Un'altra console si apre sempre in sola lettura, dalla prima pagina.
  const switchStudio = async o => {
    if (!await confirmLeave()) return;
    logViewAs(o.person.id).catch(() => {});
    start({ ...o.person, studio: { ...viewAs.studio, id: o.id, name: o.name } });
    navigate("/");
  };
  const switchAssist = async () => { if (await confirmLeave()) edit(!actor.acting); };
  const modules = useAthleteModules(actor.id, !isProfessional);
  const location = useLocation();
  const { pathname } = location;
  const navType = useNavigationType();
  // In palestra e nei check-in lo schermo resta tutto all'attività: niente barra in basso.
  const focused = ["/allenamento/seduta/", "/settimanale"].some(p => pathname.startsWith(p));
  const showTabs = !isProfessional && !focused;
  const tabs = TABS.filter(t => (!t.module || !modules || modules.has(t.module)) && !(isAlone() && t.to === "/messaggi"));
  // Pallino sulla scheda Nutrizione quando c'è un integratore da prendere.
  const suppsDue = useSupplementDue(actor.id, !isProfessional && !actor.remote, pathname);

  // Scorrimento col dito: sulle schede dell'atleta si passa alla scheda accanto; dal bordo sinistro si torna indietro.
  const mainRef = useRef(null);
  const tabIndex = tabs.findIndex(t => t.to === pathname);
  const goTab = dir => { if (!isProfessional && tabIndex >= 0 && tabs[tabIndex + dir]) navigate(tabs[tabIndex + dir].to); };
  useSwipe(mainRef, {
    onLeft: () => goTab(1),
    onRight: () => goTab(-1),
    // Dal bordo sinistro: la schermata di sopra (Nave 12/12), come il pulsante Indietro in alto.
    onEdgeBack: () => {
      if (TAB_ROOTS.includes(pathname)) { window.dispatchEvent(new Event("app:open-sections")); return; }
      // Se la schermata ha il suo «Indietro», il gesto fa esattamente la stessa cosa del pulsante.
      const button = mainRef.current?.querySelector(".hf-back, .chat-head-back");
      if (button) { button.click(); return; }
      const up = parentOf(pathname);
      if (backIsParent(previousPath(), up)) navigate(-1); else navigate(up, { replace: true });
    },
  });
  // Nell'app installata sull'iPhone non c'è il pulsante «ricarica»: si tira giù la pagina, come nelle altre app.
  // Solo dove non si sta scrivendo niente: ricaricare rimonta la schermata.
  const [refreshed, setRefreshed] = useState(0);
  const pull = usePullRefresh(!isProfessional && REFRESHABLE.includes(pathname), async () => {
    if (!actor.remote) await flushOutbox(supabase).catch(() => {});
    setRefreshed(n => n + 1);
  });
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => { setMenuOpen(false); }, [pathname]);

  // Toccando un'icona della barra si torna all'inizio di quella sezione (Nave 10/12). Solo Allenamento ricorda
  // dove eri e, se c'è una seduta in corso, riporta dentro la seduta.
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

  const tabTarget = to => {
    if (tabOf(pathname) === to) return to;
    if (to === "/allenamento") return readActiveWorkout(actor.id) || lastIn[to] || to;
    return to;
  };

  // Pressione lunga su un'icona della barra: le schermate di quella sezione, come i menu rapidi di iOS.
  const sections = sectionsFor(modules);
  const sectionNav = useMemo(() => ({ sections, unread }), [modules, unread]); // eslint-disable-line react-hooks/exhaustive-deps
  const [peek, setPeek] = useState(null);
  const press = useRef({ timer: null, fired: false });
  const pressHandlers = to => ({
    onPointerDown: e => {
      const rect = e.currentTarget.getBoundingClientRect();
      press.current.fired = false;
      clearTimeout(press.current.timer);
      press.current.timer = setTimeout(() => {
        press.current.fired = true;
        navigator.vibrate?.(10);
        setPeek({ tab: to, x: rect.left + rect.width / 2, top: rect.top });
      }, 450);
    },
    onPointerUp: () => clearTimeout(press.current.timer),
    onPointerLeave: () => clearTimeout(press.current.timer),
    onPointerCancel: () => clearTimeout(press.current.timer),
    onContextMenu: e => e.preventDefault(),
    onClick: e => {
      if (press.current.fired) { e.preventDefault(); press.current.fired = false; return; }
      // Già all'inizio della sezione: si torna in cima alla pagina, come su iPhone.
      if (pathname === to && !location.search) { e.preventDefault(); scrollToY(0, "smooth"); }
    },
  });
  useEffect(() => { setPeek(null); }, [pathname]);

  // Passaggio tra schermate: il tipo di animazione dipende da dove si va (vedi navKind).
  const prevPath = useRef(pathname);
  const [navAnim, setNavAnim] = useState(null);
  useLayoutEffect(() => {
    const kind = navKind(prevPath.current, pathname, navType === "POP");
    prevPath.current = pathname;
    if (kind) setNavAnim(kind);
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // Riaprendo l'app si torna all'ultima schermata, nel punto in cui eri (Nave 8/12: "non portarmi indietro di
  // schermate"). Solo se l'app riparte dalla pagina iniziale: un link da una notifica porta dove dice lui.
  const restored = useRef(false);
  const pendingScroll = useRef(null);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    if (actor.remote || pathname !== "/" || location.search) return;
    const saved = readLastScreen(actor.id);
    if (saved && saved.path !== "/") {
      pendingScroll.current = saved.y || 0;
      navigate(saved.path, { replace: true });
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (actor.remote) return;
    const save = () => writeLastScreen(actor.id, pathname + location.search, scrollY());
    save();
    let t = null;
    const onScroll = () => { clearTimeout(t); t = setTimeout(save, 250); };
    const onHide = () => { if (document.visibilityState === "hidden") save(); };
    const stop = onPageScroll(onScroll);
    document.addEventListener("visibilitychange", onHide);
    return () => { clearTimeout(t); stop(); document.removeEventListener("visibilitychange", onHide); };
  }, [pathname, location.search, actor.id, actor.remote]);

  // Dove porta ogni posizione della cronologia: serve a «Indietro» per capire se la schermata prima è quella di sopra.
  useLayoutEffect(() => { recordHistory(historyIdx(), pathname + location.search); }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tornando indietro si ritrova anche il punto della pagina in cui eri.
  const scrolls = useRef(new Map());
  useEffect(() => {
    const key = location.key;
    const back = navType === "POP" && scrolls.current.has(key);
    if (back || (navType === "REPLACE" && pendingScroll.current)) {
      const y = back ? scrolls.current.get(key) : pendingScroll.current;
      pendingScroll.current = null;
      let tries = 0;
      const again = () => { scrollToY(y); if (Math.abs(scrollY() - y) > 4 && tries++ < 20) setTimeout(again, 60); };
      requestAnimationFrame(again);
    } else if (navType !== "REPLACE") scrollToY(0);
    return onPageScroll(() => scrolls.current.set(key, scrollY()));
  }, [location.key]); // eslint-disable-line react-hooks/exhaustive-deps
  // Coach e master: voci a gruppi (src/app/proNav.js), colonna su computer e tablet, barra in basso e menu su telefono.
  const proNav = useMemo(() => proNavFor({ isMaster: Boolean(profile?.is_master), viewAs }), [profile?.is_master, viewAs]);
  const phoneNav = useMemo(() => phoneNavFor({ isMaster: Boolean(profile?.is_master), viewAs }), [profile?.is_master, viewAs]);
  const wide = useDesk() !== "phone";
  const strip = isProfessional && wide ? pageTabs(proNav, pathname) : null;
  const proPages = useMemo(() => flatPages(proNav), [proNav]);
  const proCounts = { chat: unreadChat, notifiche: unread };
  const loadPeople = useCallback(() => (actor.isMaster
    ? supabase.rpc("master_people").then(({ data }) => (data || []).map(p => ({ ...p, to: `/gestione/persone/${p.id}` })))
    : loadLinks(actor.id)), [actor.id, actor.isMaster]);
  const proTabs = isProfessional && isProRoot(proNav, pathname) ? flatNav(phoneNav).filter(i => i.tab) : [];
  const training = sections.some(x => x.tab === "/allenamento");
  // Schermata principale: qui una finestra all'apertura non interrompe niente.
  const onRoot = !focused && (isProfessional ? isProRoot(proNav, pathname) : TAB_ROOTS.includes(pathname));
  const profileRow = <ProfileMenu variant="side" athlete={!isProfessional} training={training} />;

  return (
    <div className={`shell${isProfessional ? " pro" : " athlete"}${focused ? " focused" : ""}`}>
      {profile?.is_master && viewAs && (
        <div className={`assist-banner${actor.acting ? " acting" : ""}`} role="status">
          <span>{actor.acting
            ? <><strong>Stai modificando al posto di {viewAs.full_name || "un'altra persona"}.</strong> Ogni modifica vale davvero e resta nel registro.</>
            : viewAs.studio ? <><strong>Console di {viewAs.studio.name}</strong>, come {viewAs.full_name || "il titolare"}. Guardi senza modificare.</>
              : <>Stai guardando l'app di {viewAs.full_name || "un'altra persona"}, senza modificare.</>}</span>
          <span className="assist-acts">
            {viewAs.studio?.all.length > 1 && <ActionMenu label="Passa alla console di un altro studio" buttonClass="btn secondary sm" items={viewAs.studio.all.filter(o => o.id !== viewAs.studio.id).map(o => ({ label: o.name, onSelect: () => switchStudio(o) }))}>Cambia studio</ActionMenu>}
            <button className="btn secondary sm" type="button" onClick={switchAssist}>{actor.acting ? "Torna a guardare" : "Modifica"}</button>
            <button className="btn secondary sm" type="button" onClick={exitAssist}>Esci</button>
          </span>
        </div>
      )}
      {isProfessional ? <ProSidebar brand={brand} groups={proNav} counts={proCounts} /> : (
        <aside className="sidebar" aria-label="Menu">
          <div className="sidebar-brand"><BrandMark brand={brand} /></div>
          {/* Atleta su computer: le stesse sezioni della barra, con le loro schermate che si aprono al passaggio del
              mouse (Nave 12/12). Collegamenti, tema ed esci stanno nel profilo, in fondo alla colonna. */}
          <nav aria-label="Sezioni" className="side-nav"><AthleteSideNav sections={sections} unread={unread} /></nav>
          <div className="side-nav side-bottom">
            <NavLink className="side-link" to="/chiedi"><Sparkles strokeWidth={1.6} aria-hidden="true" /><span>Chiedi</span></NavLink>
            {/* Su computer la campanella in alto non c'è: le notifiche stanno qui. */}
            <NavLink className="side-link" to="/notifiche">
              <Bell strokeWidth={1.6} aria-hidden="true" /><span>Notifiche</span>
              {unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
            </NavLink>
            {profileRow}
          </div>
        </aside>
      )}
      {isProfessional && (
        <header className="mobile-bar">
          <button type="button" className="icon-btn" aria-label="Apri il menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu strokeWidth={1.5} /></button>
          <BrandMark brand={brand} />
          <button type="button" className="icon-btn" aria-label="Cerca" onClick={openPalette}><Search strokeWidth={1.5} aria-hidden="true" /></button>
          <NavLink className="icon-btn" to="/notifiche" aria-label={unread ? `Notifiche, ${unread} da leggere` : "Notifiche"}>
            <Bell strokeWidth={1.5} aria-hidden="true" />
            {unread > 0 && <span className="badge icon-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
          </NavLink>
        </header>
      )}
      {isProfessional && (
        <>
          <Sheet open={menuOpen} onClose={() => setMenuOpen(false)} title={actor.fullName || "Menu"}>
            <nav aria-label="Sezioni" className="side-nav in-sheet"><ProNavList groups={phoneNav} counts={proCounts} /><hr />{profileRow}</nav>
          </Sheet>
          <CommandPalette pages={proPages} loadPeople={loadPeople}
            {...(actor.isMaster ? { placeholder: "Cerca una persona o una pagina", hint: "Apre la scheda della persona. Le frecce scelgono, Invio apre." } : {})} />
        </>
      )}
      {/* Novità dal coach all'apertura (Nave 11/12): solo per l'atleta, mai durante la seduta né in assistenza. */}
      <UnsavedGuardHost />
      <Snowfall ready={!focused} />
      {!isProfessional && <WhatsNew athleteId={actor.id} enabled={!actor.remote && !focused && guideDone && !isAlone()}
        onSettled={opened => { setCoachNewsDone(true); if (opened) setWindowShown(true); }} />}
      {!actor.remote && <NotificationBanner userId={actor.id} enabled={!focused} />}
      <WelcomeGuide actor={actor} athlete={!isProfessional} modules={modules} onSettled={opened => { setGuideDone(true); if (opened) setWindowShown(true); }} ready={onRoot} />
      <ControllerAsk key={`studio-${actor.id}`} actor={actor} ready={onRoot && guideDone && !windowShown} onSettled={() => setStudioAsked(true)} />
      <AppNews key={actor.id} actor={actor} modules={isProfessional ? null : modules} joined={profile?.created_at}
        ready={onRoot && !actor.remote && guideDone && !windowShown && (isProfessional ? actor.isMaster || studioAsked : isAlone() || coachNewsDone)} />
      <main ref={mainRef} className={`content${showTabs || proTabs.length ? " with-tabs" : ""}${isProfessional ? "" : " athlete-content"}`}>
        {/* Su telefono l'atleta ha la barra in basso: notifiche, tema ed esci stanno nel cerchio in alto. */}
        {/* Il cerchio in alto c'è in tutte le schermate dell'atleta: dentro ci sono tutte le sezioni (Nave 10/12). */}
        {/* Campanella delle notifiche accanto al cerchio (Nave 19/12): prima stavano solo nel menu e chi era nuovo non le trovava. */}
        {!isProfessional && !focused && (
          <div className={`home-profile with-bell${TAB_ROOTS.includes(pathname) ? "" : " sub"}`}>
            {/* Chiedi (Nave 22/12): «un pulsante per chiedere all'IA», a portata dalle schermate principali; in Oggi c'è il campo in cima. */}
            {TAB_ROOTS.includes(pathname) && pathname !== "/" && <NavLink className="icon-btn bell-btn" to="/chiedi" aria-label="Chiedi all'IA"><Sparkles strokeWidth={1.6} aria-hidden="true" /></NavLink>}
            <NavLink className="icon-btn bell-btn" to="/notifiche" aria-label={unread ? `Notifiche, ${unread} da leggere` : "Notifiche"}>
              <Bell strokeWidth={1.6} aria-hidden="true" />
              {unread > 0 && <span className="badge icon-badge" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
            </NavLink>
            <ProfileMenu athlete training={training} />
          </div>
        )}
        {pull && (
          <div className={`pull-refresh${pull === "ready" ? " ready" : ""}${pull === "busy" ? " busy" : ""}`} role="status">
            <RefreshCw size={18} strokeWidth={2} aria-hidden="true" /><span className="sr-only">{pull === "busy" ? "Aggiorno…" : ""}</span>
          </div>
        )}
        {strip && <PageTabs {...strip} counts={proCounts} />}
        <SectionNavContext.Provider value={isProfessional ? null : sectionNav}>
          <div className="route" key={`${pathname.split("/").slice(0, 2).join("/")}:${refreshed}`} data-nav={navAnim || undefined}>
            <ErrorBoundary resetKey={pathname + location.search}><Suspense fallback={<main className="center muted">Caricamento…</main>}><Outlet /></Suspense></ErrorBoundary>
          </div>
        </SectionNavContext.Provider>
      </main>
      {showTabs && (
        <nav aria-label="Navigazione principale" className="tabbar">
          {tabs.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={tabTarget(to)} end={end} {...pressHandlers(to)}
              className={() => (tabOf(pathname) === to ? "active" : "")} aria-current={tabOf(pathname) === to ? "page" : undefined}>
              <Icon strokeWidth={1.5} aria-hidden="true" />
              <span className="tab-label">{label}</span>
              <span>{to === "/alimentazione" && suppsDue > 0 ? `, ${suppsDue === 1 ? "un integratore" : `${suppsDue} integratori`} da prendere` : ""}{to === "/messaggi" && unreadChat > 0 ? `, ${unreadChat} da leggere` : ""}</span>
              {to === "/alimentazione" && suppsDue > 0 && <i className="tab-badge num" aria-hidden="true">{suppsDue}</i>}
              {/* Messaggi e notifiche da leggere: prima il pallino stava sul cerchio, ora che il cerchio è solo profilo sta sulla Chat. */}
              {to === "/messaggi" && unreadChat > 0 && <i className="tab-badge num" aria-hidden="true">{unreadChat > 9 ? "9+" : unreadChat}</i>}
            </NavLink>
          ))}
        </nav>
      )}
      {proTabs.length > 0 && (
        <nav aria-label="Navigazione principale" className="tabbar pro-tabbar">
          {proTabs.map(item => { const { to, label, icon: Icon, count } = item; const on = navActive(item, pathname); return (
            <Link key={to} to={to} className={on ? "active" : undefined} aria-current={on ? "page" : undefined} onClick={e => { if (pathname === to) { e.preventDefault(); scrollToY(0, "smooth"); } }}>
              <Icon strokeWidth={1.5} aria-hidden="true" />
              <span className="tab-label">{label}</span>
              <span>{proCounts[count] > 0 ? `, ${proCounts[count]} da leggere` : ""}</span>
              {proCounts[count] > 0 && <i className="tab-badge num" aria-hidden="true">{proCounts[count] > 9 ? "9+" : proCounts[count]}</i>}
            </Link>
          ); })}
        </nav>
      )}
      {peek && <TabPeek peek={peek} section={sections.find(x => x.tab === peek.tab)} pathname={pathname} onClose={() => setPeek(null)} />}
    </div>
  );
}

function TabPeek({ peek, section, pathname, onClose }) {
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    const away = e => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = e => { if (e.key === "Escape") onClose(); };
    // Il dito che ha aperto il menu si sta ancora alzando: chiudo solo ai tocchi successivi.
    const t = setTimeout(() => document.addEventListener("pointerdown", away), 50);
    document.addEventListener("keydown", key);
    ref.current?.querySelector("button")?.focus();
    return () => { clearTimeout(t); document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key); };
  }, [onClose]);
  if (!section) return null;
  const w = Math.min(260, window.innerWidth - 16);
  const left = Math.max(8, Math.min(peek.x - w / 2, window.innerWidth - w - 8));
  return createPortal(
    <div ref={ref} className="menu-pop tab-peek" role="menu" aria-label={section.label}
      style={{ left, width: w, bottom: window.innerHeight - peek.top + 10, transformOrigin: "bottom center" }}>
      {section.pages.map(pg => (
        <button key={pg.to} type="button" role="menuitem" aria-current={pathname === pg.to ? "page" : undefined}
          onClick={() => { onClose(); navigate(pg.to); }}>
          <span className="menu-text">{pg.label}{pg.hint && <small>{pg.hint}</small>}</span>
          <pg.icon size={18} strokeWidth={1.75} aria-hidden="true" />
        </button>
      ))}
    </div>,
    document.body,
  );
}
