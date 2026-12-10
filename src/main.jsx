import React from "react";
import { createRoot } from "react-dom/client";
import "@fontsource-variable/plus-jakarta-sans";
import "@fontsource-variable/jetbrains-mono";
import "./styles/base.css";
import "./styles/giornata.css";
import "./styles/chat.css";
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
import "./styles/metodiche-1012.css";
import { applyTheme, loadThemePreference } from "./ui/theme.js";
import App from "./app/App.jsx";
import { BRAND } from "./config/brand.js";
import { registerSW } from "virtual:pwa-register";

document.title = BRAND.name;

// Un link d'invito arriva come ?invito=TOKEN: lo porto alla pagina dell'invito.
// Il resto della query (per esempio ?code= di Supabase) resta dov'è per il login automatico.
const inviteToken = new URLSearchParams(window.location.search).get("invito");
if (inviteToken && !window.location.hash.startsWith("#/invito/")) {
  window.location.hash = `#/invito/${inviteToken}`;
}
applyTheme(loadThemePreference());

// Aggiornamenti: sul telefono l'app installata riprende da dove era e non ricarica mai la pagina,
// quindi la nuova versione si cerca anche al ritorno in primo piano e ogni 30 minuti.
// Con autoUpdate, quando la nuova versione è pronta la pagina si ricarica da sola.
registerSW({
  immediate: true,
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    const check = () => { if (document.visibilityState === "visible" && navigator.onLine) registration.update().catch(() => {}); };
    document.addEventListener("visibilitychange", check);
    setInterval(check, 30 * 60 * 1000);
  },
});

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
