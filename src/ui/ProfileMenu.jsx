import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, ChevronRight, LogOut, RefreshCw, ScanBarcode, Search, UserRound } from "lucide-react";
import { SETTINGS_PAGES, tabOf } from "../app/sections.js";
import { searchPages, searchPlan } from "../lib/planSearch.js";
import { loadActivePlan } from "../features/nutrition/nutritionApi.js";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { useActor } from "../lib/assist.jsx";
import { initials } from "../lib/format.js";
import { supabase } from "../lib/supabase.js";
import ThemePicker from "./ThemePicker.jsx";
import Sheet from "./Sheet.jsx";

/* global __BUILD_TIME__ */
const BUILD = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : null;
export const buildLabel = () => (BUILD
  ? new Date(BUILD).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "sviluppo");

// Cerchio con le iniziali in alto a destra delle schermate dell'atleta: apre il menu con tutte le sezioni
// raggruppate come la barra in basso (Nave 10/12), poi soprannome, collegamenti, tema, versione ed esci.
// unread arriva da AppShell: un secondo abbonamento realtime sullo stesso canale manda in errore la pagina.
export default function ProfileMenu({ unread = 0, sections = [] }) {
  const { pathname, search } = useLocation();
  const here = pathname + search;
  // Ricerca in cima al menu (Nave 10/12): schermate e, per l'alimentazione, in quale pasto c'è un alimento e quanto.
  const [query, setQuery] = useState("");
  const [plan, setPlan] = useState(undefined);
  const withNutrition = sections.some(s => s.tab === "/alimentazione");
  const { signOut, refreshProfile } = useAuth();
  const actor = useActor();
  const [open, setOpen] = useState(false);
  const close = () => { setOpen(false); setQuery(""); };
  // Soprannome: il nome con cui l'app ti saluta («Nave» al posto di Andrea). Vuoto = il primo nome.
  const [nick, setNick] = useState(actor.nickname || "");
  const [nickState, setNickState] = useState("");
  useEffect(() => { if (open) { setNick(actor.nickname || ""); setNickState(""); } }, [open, actor.nickname]);
  useEffect(() => {
    if (!open || !withNutrition || plan !== undefined) return;
    loadActivePlan(actor.id).then(p => setPlan(p?.content || null), () => setPlan(null));
  }, [open, withNutrition, plan, actor.id]);
  const pageHits = searchPages(sections, query);
  const foodHits = withNutrition && plan ? searchPlan(plan, query) : [];
  const manyDays = (plan?.dayTypes || []).length > 1;
  const saveNick = async e => {
    e.preventDefault();
    const value = nick.trim().slice(0, 30) || null;
    if ((value || "") === (actor.nickname || "")) return;
    setNickState("saving");
    const { error } = await supabase.from("profiles").update({ nickname: value }).eq("id", actor.id);
    setNickState(error ? "error" : "saved");
    if (!error) refreshProfile();
  };
  // Aggiornamento sicuro: se il telefono resta sulla versione vecchia (service worker bloccato),
  // tolgo il service worker e la sua cache e ricarico dalla rete. Il login resta (sta nel localStorage).
  const [updating, setUpdating] = useState(false);
  const reload = async () => {
    setUpdating(true);
    try {
      const regs = (await navigator.serviceWorker?.getRegistrations?.()) || [];
      await Promise.all(regs.map(r => r.unregister().catch(() => false)));
      if (window.caches) await Promise.all((await caches.keys()).map(k => caches.delete(k).catch(() => false)));
    } catch { /* si ricarica comunque */ }
    const url = new URL(window.location.href);
    url.searchParams.set("v", Date.now().toString(36));
    window.location.replace(url.toString());
  };

  return (
    <div className="profile-menu">
      <button type="button" className="avatar-btn" aria-haspopup="dialog" aria-expanded={open}
        aria-label={unread ? `Menu e profilo, ${unread} notifiche da leggere` : "Menu e profilo"}
        onClick={() => setOpen(true)}>
        {initials(actor.fullName) || "·"}
        {unread > 0 && <span className="unread-dot" aria-hidden="true" />}
      </button>
      <Sheet open={open} onClose={close} title="Menu">
        <label className="menu-search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input className="input" type="search" value={query} onChange={e => setQuery(e.target.value)} enterKeyHint="search" autoComplete="off"
            placeholder={withNutrition ? "Cerca una schermata o un alimento del piano" : "Cerca una schermata"} aria-label="Cerca nel menu" />
        </label>
        {query.trim() ? (
          <div className="menu-results" role="region" aria-live="polite" aria-label="Risultati">
            {pageHits.length > 0 && (
              <section className="menu-section">
                <h3>Schermate</h3>
                <ul className="menu-list">
                  {pageHits.map(pg => (
                    <li key={pg.to}><Link to={pg.to} onClick={close}><pg.icon strokeWidth={1.5} aria-hidden="true" /><span>{pg.label}<small>{pg.section}</small></span></Link></li>
                  ))}
                </ul>
              </section>
            )}
            {withNutrition && (
              <section className="menu-section">
                <h3>Nel tuo piano</h3>
                {plan === undefined ? <p className="muted menu-note">Carico il piano…</p>
                  : !plan ? <p className="muted menu-note">Non hai ancora un piano alimentare attivo.</p>
                  : foodHits.length === 0 ? <p className="muted menu-note">{query.trim().length < 2 ? "Scrivi almeno due lettere." : `«${query.trim()}» non è nel tuo piano.`}</p>
                  : (
                    <ul className="menu-list plan-hits">
                      {foodHits.map(r => (
                        <li key={`${r.mealKey}-${r.name}-${r.qty}`}><Link to={`/alimentazione/pasto/${encodeURIComponent(r.mealKey)}`} onClick={close}>
                          <span>{r.name}<small>{r.mealName}{manyDays ? ` · giorno ${r.days.join(" e ")}` : ""}{r.alt ? " · in alternativa" : ""}</small></span>
                          <strong className="num plan-hit-qty">{r.qty}</strong>
                          <ChevronRight size={16} strokeWidth={1.75} aria-hidden="true" />
                        </Link></li>
                      ))}
                    </ul>
                  )}
                <ul className="menu-list">
                  <li><Link to="/catalogo" onClick={close}><ScanBarcode strokeWidth={1.5} aria-hidden="true" /><span>Un alimento fuori dal piano?<small>Cercalo o scansionalo negli Alimenti: ti dico dove usarlo e quanto</small></span></Link></li>
                </ul>
              </section>
            )}
            {!withNutrition && pageHits.length === 0 && <p className="muted menu-note">Nessuna schermata con «{query.trim()}».</p>}
          </div>
        ) : (<>
        {/* Menu corto (Nave 11/12: "il menu è diventato troppo lungo"): le sezioni sono chiuse e si aprono
            al tocco, solo quella in cui sei è già aperta. Le schermate di ogni scheda sono anche nel titolo. */}
        <nav className="menu-sections fold" aria-label="Tutte le sezioni">
          {sections.map(sec => (
            <details key={sec.tab} className="menu-fold" open={tabOf(pathname) === sec.tab || undefined}>
              <summary>
                <sec.icon strokeWidth={1.5} aria-hidden="true" /><span>{sec.label}<small className="menu-fold-sub">{sec.pages.slice(1).map(pg => pg.label).join(" · ") || sec.pages[0].label}</small></span>
                {sec.tab === "/messaggi" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
                <ChevronDown className="menu-fold-chev" size={18} strokeWidth={2} aria-hidden="true" />
              </summary>
              <ul className="menu-list">
                {sec.pages.map(pg => (
                  <li key={pg.to}><Link to={pg.to} onClick={close} aria-current={here === pg.to ? "page" : undefined}>
                    <pg.icon strokeWidth={1.5} aria-hidden="true" /><span>{pg.label}{pg.hint && <small>{pg.hint}</small>}</span>
                    {pg.to === "/notifiche" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
                  </Link></li>
                ))}
              </ul>
            </details>
          ))}
        </nav>
        <section className="menu-section">
          <h3>Profilo e impostazioni</h3>
          {!actor.assisting && (
            <details className="menu-fold">
              <summary>
                <UserRound strokeWidth={1.5} aria-hidden="true" /><span>{actor.fullName || "Profilo"}<small>Soprannome: {actor.nickname || (actor.fullName || "").split(" ")[0] || "—"}</small></span>
                <ChevronDown className="menu-fold-chev" size={18} strokeWidth={2} aria-hidden="true" />
              </summary>
            <form className="nickname-form" onSubmit={saveNick}>
              <label className="field">
                <span>Soprannome<small className="muted">Come ti chiama l'app. Vuoto: il tuo nome.</small></span>
                <input className="input" value={nick} maxLength={30} autoComplete="nickname" placeholder={(actor.fullName || "").split(" ")[0]}
                  onChange={e => { setNick(e.target.value); setNickState(""); }} />
              </label>
              <button type="submit" className="btn secondary sm" disabled={nickState === "saving" || nick.trim() === (actor.nickname || "")}>
                {nickState === "saving" ? "Salvo…" : "Salva"}</button>
              {nickState === "saved" && <p className="muted" role="status">Soprannome salvato.</p>}
              {nickState === "error" && <p className="error" role="alert">Non sono riuscito a salvarlo. Riprova.</p>}
            </form>
            </details>
          )}
          <ul className="menu-list">
            {SETTINGS_PAGES.filter(pg => pg.module !== "training" || sections.some(s => s.tab === "/allenamento")).map(pg => (
              <li key={pg.to}><Link to={pg.to} onClick={close}><pg.icon strokeWidth={1.5} aria-hidden="true" /><span>{pg.label}{pg.hint && <small>{pg.hint}</small>}</span></Link></li>
            ))}
            <li><ThemePicker /></li>
            <li><button type="button" onClick={reload}><RefreshCw strokeWidth={1.5} aria-hidden="true" /><span>{updating ? "Aggiorno…" : "Cerca aggiornamenti"}<small>Versione del {buildLabel()}</small></span></button></li>
            <li><button type="button" onClick={signOut}><LogOut strokeWidth={1.5} aria-hidden="true" /><span>Esci</span></button></li>
          </ul>
        </section>
        </>)}
      </Sheet>
    </div>
  );
}
