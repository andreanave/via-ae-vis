import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, RefreshCw } from "lucide-react";
import { SETTINGS_PAGES } from "../app/sections.js";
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
  const { signOut, refreshProfile } = useAuth();
  const actor = useActor();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  // Soprannome: il nome con cui l'app ti saluta («Nave» al posto di Andrea). Vuoto = il primo nome.
  const [nick, setNick] = useState(actor.nickname || "");
  const [nickState, setNickState] = useState("");
  useEffect(() => { if (open) { setNick(actor.nickname || ""); setNickState(""); } }, [open, actor.nickname]);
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
        <nav className="menu-sections" aria-label="Tutte le sezioni">
          {sections.map(sec => (
            <section key={sec.tab} className="menu-section">
              <h3>{sec.label}</h3>
              <ul className="menu-list">
                {sec.pages.map(pg => (
                  <li key={pg.to}><Link to={pg.to} onClick={close} aria-current={here === pg.to ? "page" : undefined}>
                    <pg.icon strokeWidth={1.5} aria-hidden="true" /><span>{pg.label}{pg.hint && <small>{pg.hint}</small>}</span>
                    {pg.to === "/notifiche" && unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}
                  </Link></li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
        <section className="menu-section">
          <h3>{actor.fullName || "Profilo"}</h3>
          {!actor.assisting && (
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
          )}
          <ul className="menu-list">
            {SETTINGS_PAGES.map(pg => (
              <li key={pg.to}><Link to={pg.to} onClick={close}><pg.icon strokeWidth={1.5} aria-hidden="true" /><span>{pg.label}{pg.hint && <small>{pg.hint}</small>}</span></Link></li>
            ))}
            <li><ThemePicker /></li>
            <li><button type="button" onClick={reload}><RefreshCw strokeWidth={1.5} aria-hidden="true" /><span>{updating ? "Aggiorno…" : "Cerca aggiornamenti"}<small>Versione del {buildLabel()}</small></span></button></li>
            <li><button type="button" onClick={signOut}><LogOut strokeWidth={1.5} aria-hidden="true" /><span>Esci</span></button></li>
          </ul>
        </section>
      </Sheet>
    </div>
  );
}
