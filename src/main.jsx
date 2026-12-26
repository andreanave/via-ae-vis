import React from "react";
import { createRoot } from "react-dom/client";
import "./styles/fonts.css";
import "./styles/base.css";
import "./styles/giornata.css";
import "./styles/cucina.css";
import "./styles/v2.css";
import "./styles/hubfit.css";
import "./styles/dettagli.css";
import "./styles/ios.css";
import "./styles/assistente.css";
import "./styles/collegamenti.css";
import "./styles/seduta.css";
import "./styles/master.css";
import "./styles/prove-0512.css";
import "./styles/oggi-0612.css";
import "./styles/campi-0612.css";
import "./styles/notte-0612.css";
import "./styles/note-0712.css";
import "./styles/avvio-0712.css";
import "./styles/allenamento-0712.css";
import "./styles/community-0712.css";
import "./styles/ricettario-0712.css";
import "./styles/cucina-0812.css";
import "./styles/andamento-1012.css";
import "./styles/ricette-link-1012.css";
import "./styles/metodiche-1012.css";
import "./styles/giro-1012.css";
import "./styles/grafica-coach-1012.css";
import "./styles/rotazione-1012.css";
import "./styles/ricerca-alimenti-1012.css";
import "./styles/palestre-1012.css";
import "./styles/riepilogo-1012.css";
import "./styles/vetro.css";
// Dopo vetro.css: chat, titoli a menu delle schede, menu a scomparsa (11/12).
import "./styles/chat-1112.css";
import "./styles/report-1112.css";
import "./styles/fissi-1112.css";
import "./styles/chat-voce-1112.css";
import "./styles/esporta-1112.css";
import "./styles/impaginazione-1212.css";
import "./styles/vetro-app.css";
import "./styles/modifiche-1312.css";
import "./styles/ia-pasti-1312.css";
import "./styles/telefono-1312.css";
import "./styles/correzioni-1312-sera.css";
import "./styles/storico-1412.css";
import "./styles/correzioni-1912.css";
import "./styles/pasto-fatto-2012.css";
// Chat in stile WhatsApp/Telegram (Nave 19/12).
import "./styles/conversazioni.css";
import "./styles/dashboard-1912.css";
import "./styles/report-2012.css";
import "./styles/correzioni-2112.css";
import "./styles/atleta-2212.css";
import "./styles/seduta-2212.css";
// Base comune del 23/12: finestre, campi, date e orari, menu. Prima della console da computer.
import "./styles/base-2312.css";
import "./styles/notifiche-2412.css";
import "./styles/diario-2412.css";
import "./styles/video-2412.css";
// Console del coach e del master per computer e tablet (21/12): da tenere per ultimo.
import "./styles/desk.css";
import "./styles/desk-2312.css";
import "./styles/master-desk.css";
import "./styles/studio-2312.css";
// Console del coach più semplice (24/12): linguette di pagina, filtri raccolti, righe più pulite.
import "./styles/coach-2412.css";
import { applyTheme, loadThemePreference } from "./ui/theme.js";
import App from "./app/App.jsx";
// Dopo App: AppShell importa altri fogli e questo deve restare l'ultimo.
import "./styles/giro-2412.css";
import "./styles/natale-2412.css";
import "./styles/variazioni-2412.css";
import "./styles/ripetizioni-2412.css";
import "./styles/dieta-2512.css";
import ErrorBoundary, { reloadOnceForChunk } from "./app/ErrorBoundary.jsx";
import { BRAND, PLATFORM } from "./config/brand.js";
import { registerSW } from "virtual:pwa-register";
import { openEmailLink } from "./lib/emailLink.js";
import { sharedImport } from "./lib/recipeImport.js";
import { tintStatusBar } from "./lib/statusTint.js";
import { watchKeyboard } from "./lib/keyboard.js";
import { watchFields } from "./lib/fieldHints.js";
import { setupInnerScroll } from "./lib/scroller.js";
import { watchInstall } from "./lib/install.js";
import { syncBadgePref } from "./lib/appBadge.js";
import { applyWinter } from "./lib/winter.js";
import { reloadWhenFree } from "./lib/appUpdate.js";

document.title = BRAND.name;
// index.html è uno solo e porta PhysioGraph: dall'indirizzo di Vis Æ Vis si installa l'app con il suo nome e la sua icona.
if (BRAND !== PLATFORM) {
  const { icons } = BRAND;
  for (const [sel, attr, value] of [
    ['link[rel="icon"]', "href", icons.favicon], ['link[rel="icon"]', "type", "image/png"], ['link[rel="apple-touch-icon"]', "href", icons.touch],
    ['link[rel="manifest"]', "href", BRAND.manifest], ['meta[name="apple-mobile-web-app-title"]', "content", BRAND.shortName],
  ]) document.querySelector(sel)?.setAttribute(attr, value);
}

// Un link d'invito arriva come ?invito=TOKEN: lo porto alla pagina dell'invito.
// Il resto della query (per esempio ?code= di Supabase) resta dov'è per il login automatico.
const inviteToken = new URLSearchParams(window.location.search).get("invito");
if (inviteToken && !window.location.hash.startsWith("#/invito/")) {
  window.location.hash = `#/invito/${inviteToken}`;
}
// Link di attivazione (?attiva=CODICE): apre la pagina e toglie il codice dall'indirizzo e dalla cronologia.
const claimToken = new URLSearchParams(window.location.search).get("attiva");
if (claimToken) window.history.replaceState(null, "", `${window.location.pathname}#/attiva/${encodeURIComponent(claimToken)}`);
// Link delle e-mail automatiche (supabase/templates): il codice esce subito dall'indirizzo e dalla cronologia.
openEmailLink();
// Ricetta condivisa da un'altra app (Android, menu Condividi): apro Ricette con il testo da leggere.
const sharedRecipe = sharedImport(window.location.search);
if (sharedRecipe) {
  window.history.replaceState(null, "", `${window.location.pathname}#/cucina/ricette?importa=${encodeURIComponent(sharedRecipe.slice(0, 6000))}`);
}
applyTheme(loadThemePreference());
applyWinter();
setupInnerScroll();
watchFields();
watchKeyboard();
tintStatusBar();
watchInstall();
syncBadgePref();

// Aggiornamenti: sul telefono l'app installata riprende da dove era e non ricarica mai la pagina,
// quindi la nuova versione si cerca anche al ritorno in primo piano e ogni 30 minuti.
// Quando la nuova versione è pronta la pagina si ricarica da sola, appena non si sta scrivendo o allenandosi.
registerSW({
  immediate: true,
  onNeedReload: () => reloadWhenFree(),
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => { if (document.visibilityState === "visible" && navigator.onLine) registration.update().catch(() => {}); };
    document.addEventListener("visibilitychange", check);
    setInterval(check, 30 * 60 * 1000);
  },
});

// Dopo un aggiornamento un pezzo dell'app con il nome vecchio può non esserci più: ricarico una volta.
window.addEventListener("vite:preloadError", event => { if (reloadOnceForChunk()) event.preventDefault(); });

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
