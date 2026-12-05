import { useState } from "react";
import { Link } from "react-router-dom";
import { Bell, ChartLine, Clock, CookingPot, Link2, LogOut, Moon, RefreshCw, Sun, SunMoon } from "lucide-react";
import { useAuth } from "../features/auth/AuthProvider.jsx";
import { useActor } from "../lib/assist.jsx";
import { initials } from "../lib/format.js";
import { applyTheme, loadThemePreference, nextTheme, themeLabel } from "./theme.js";
import Sheet from "./Sheet.jsx";

const ThemeIcon = { dark: Moon, light: Sun, system: SunMoon };
/* global __BUILD_TIME__ */
const BUILD = typeof __BUILD_TIME__ === "string" ? __BUILD_TIME__ : null;
export const buildLabel = () => (BUILD
  ? new Date(BUILD).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
  : "sviluppo");

// Cerchio con le iniziali in alto a destra delle schede dell'atleta: apre un pannello con
// notifiche, andamento, orari, cucina, tema, versione ed esci.
// unread arriva da AppShell: un secondo abbonamento realtime sullo stesso canale manda in errore la pagina.
export default function ProfileMenu({ unread = 0 }) {
  const { signOut } = useAuth();
  const actor = useActor();
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState(loadThemePreference());
  const cycleTheme = () => { const next = nextTheme(theme); applyTheme(next); setTheme(next); };
  const Theme = ThemeIcon[theme];
  const close = () => setOpen(false);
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
        aria-label={unread ? `Profilo e impostazioni, ${unread} notifiche da leggere` : "Profilo e impostazioni"}
        onClick={() => setOpen(true)}>
        {initials(actor.fullName) || "·"}
        {unread > 0 && <span className="unread-dot" aria-hidden="true" />}
      </button>
      <Sheet open={open} onClose={close} title={actor.fullName || "Profilo"}>
        <ul className="menu-list">
          <li><Link to="/notifiche" onClick={close}><Bell strokeWidth={1.5} aria-hidden="true" /><span>Notifiche</span>
            {unread > 0 && <span className="badge">{unread > 9 ? "9+" : unread}</span>}</Link></li>
          <li><Link to="/andamento" onClick={close}><ChartLine strokeWidth={1.5} aria-hidden="true" /><span>Andamento<small>Peso, sonno, passi e carichi nel tempo</small></span></Link></li>
          <li><Link to="/orari" onClick={close}><Clock strokeWidth={1.5} aria-hidden="true" /><span>Orari della giornata</span></Link></li>
          <li><Link to="/cucina" onClick={close}><CookingPot strokeWidth={1.5} aria-hidden="true" /><span>Cucina<small>Meal prep, spesa, crudo e cotto</small></span></Link></li>
          <li><Link to="/collegamenti" onClick={close}><Link2 strokeWidth={1.5} aria-hidden="true" /><span>Collegamenti<small>Notifiche, Telegram, calendario, app salute</small></span></Link></li>
          <li><button type="button" onClick={cycleTheme}><Theme strokeWidth={1.5} aria-hidden="true" /><span>{themeLabel[theme]}</span></button></li>
          <li><button type="button" onClick={reload}><RefreshCw strokeWidth={1.5} aria-hidden="true" /><span>{updating ? "Aggiorno…" : "Cerca aggiornamenti"}<small>Versione del {buildLabel()}</small></span></button></li>
          <li><button type="button" onClick={signOut}><LogOut strokeWidth={1.5} aria-hidden="true" /><span>Esci</span></button></li>
        </ul>
      </Sheet>
    </div>
  );
}
