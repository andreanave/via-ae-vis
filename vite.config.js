import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { PLATFORM, STUDIO } from "./src/config/brand.js";

// Su GitHub Pages l'app vive in /<nome-repository>/.
const base = process.env.PAGES_BASE || "/";

// Da dove l'app può caricare e a chi può scrivere: se un domani entrasse uno script estraneo, non saprebbe dove
// mandare i dati. Aggiungendo un servizio esterno chiamato dal browser, va aggiunto qui (docs/ARCHITETTURA.md).
const api = process.env.VITE_SUPABASE_URL || "https://eizgzpfkumigvfzjaudu.supabase.co";
const csp = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' https: data: blob:",
  `media-src 'self' ${api} https: blob: data:`,
  `connect-src 'self' ${api} ${api.replace(/^http/, "ws")} https://world.openfoodfacts.org https://search.openfoodfacts.org blob: data:`,
  // Lettori dei video delle esecuzioni (src/lib/exerciseVideo.js).
  "frame-src 'self' https://www.youtube-nocookie.com https://player.vimeo.com https://drive.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
// Solo nella versione pubblicata: in sviluppo Vite usa script scritti dentro la pagina.
const securityMeta = {
  name: "security-meta",
  apply: "build",
  transformIndexHtml: html => html.replace('<meta charset="UTF-8" />', `<meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="${csp}" />
    <meta name="referrer" content="strict-origin-when-cross-origin" />`),
};

// Librerie che cambiano di rado in file loro: dopo un aggiornamento il telefono riscarica solo l'app.
const VENDOR = [["react", /node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//], ["supabase", /node_modules\/@supabase\//]];

// App installata: PhysioGraph per tutti, Vis Æ Vis per chi la installa dal suo indirizzo (lo sceglie src/main.jsx).
const manifestFor = brand => ({
  name: brand.name,
  short_name: brand.shortName,
  description: brand.tagline,
  lang: "it",
  // Identità dell'app installata: resta quella di sempre (l'indirizzo di partenza), così chi ce l'ha non ne vede due.
  id: base,
  start_url: base,
  scope: base,
  display: "standalone",
  categories: ["health", "fitness", "sports"],
  // Un link o una notifica riusano la finestra già aperta invece di aprirne un'altra (Chrome, Edge, Android).
  launch_handler: { client_mode: ["navigate-existing", "auto"] },
  // Anteprime nella finestra «Installa» di Android e computer (schermate con dati finti).
  screenshots: [
    { src: "brand/anteprima-oggi.png", sizes: "780x1560", type: "image/png", form_factor: "narrow", label: "La giornata di oggi" },
    { src: "brand/anteprima-allenamento.png", sizes: "780x1560", type: "image/png", form_factor: "narrow", label: "La scheda di allenamento" },
    { src: "brand/anteprima-nutrizione.png", sizes: "780x1560", type: "image/png", form_factor: "narrow", label: "Il piano alimentare" },
    { src: brand.screenshotWide, sizes: "1280x800", type: "image/png", form_factor: "wide", label: "L'app sul computer" },
  ],
  background_color: "#f8f7f4",
  theme_color: "#f8f7f4",
  // Android: l'app compare nel menu Condividi (link o testo di una ricetta). Su iPhone non c'è: si incolla.
  share_target: { action: base, method: "GET", params: { title: "ricetta_titolo", text: "ricetta_testo", url: "ricetta_link" } },
  // Pressione lunga sull'icona dell'app (Android e computer): le cose che l'atleta fa più spesso.
  shortcuts: [
    { name: "Mattino", url: `${base}#/report?flusso=mattino` },
    { name: "Allenamento", url: `${base}#/allenamento` },
    { name: "Piano di oggi", url: `${base}#/alimentazione` },
    { name: "Chat", url: `${base}#/messaggi` },
  ].map(s => ({ ...s, icons: [{ src: brand.icons.any192, sizes: "192x192", type: "image/png" }] })),
  icons: [
    { src: brand.icons.any192, sizes: "192x192", type: "image/png", purpose: "any" },
    { src: brand.icons.any512, sizes: "512x512", type: "image/png", purpose: "any" },
    { src: brand.icons.maskable, sizes: "512x512", type: "image/png", purpose: "maskable" },
  ],
});
const studioManifest = {
  name: "studio-manifest",
  apply: "build",
  generateBundle() { this.emitFile({ type: "asset", fileName: STUDIO.manifest, source: JSON.stringify(manifestFor(STUDIO)) }); },
};

export default defineConfig({
  base,
  // I test del database rifanno tutte le migrazioni prima di partire: su GitHub, con la macchina carica, possono volerci più di 10 secondi.
  test: { hookTimeout: 60_000 },
  build: { rollupOptions: { output: { manualChunks: id => VENDOR.find(([, re]) => re.test(id))?.[0] } } },
  // Data della versione, mostrata nel menu del profilo: serve a capire se il telefono ha l'ultima.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    securityMeta,
    studioManifest,
    VitePWA({
      registerType: "autoUpdate",
      // La registrazione la fa src/main.jsx, che controlla anche gli aggiornamenti quando l'app torna in primo piano.
      injectRegister: false,
      includeAssets: ["icon.svg", ...new Set([PLATFORM, STUDIO].flatMap(b => Object.values(b.icons)))],
      manifest: manifestFor(PLATFORM),
      // Obbligatori: con injectRegister spento il plugin non li mette da solo, e la versione nuova resta scaricata ma ferma
      // finché ogni scheda aperta non viene chiusa (24/12: un telefono Android era rimasto alla versione del 5/12).
      workbox: { skipWaiting: true, clientsClaim: true, navigateFallback: "index.html", globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        // Servono solo a chi importa una dieta o gestisce la piattaforma: si scaricano (e restano) al primo uso.
        globIgnores: ["**/pdf-*.js", "**/MasterConsole-*", "404.html"],
        runtimeCaching: [
          // Elenco dei prodotti confezionati (src/lib/itProducts.js): si scarica a parte, dopo l'avvio, e poi vale anche offline.
          { urlPattern: /\/prodotti-it\.json$/, handler: "StaleWhileRevalidate", options: { cacheName: "prodotti-it" } },
          { urlPattern: /\/assets\/(pdf|MasterConsole)-/, handler: "CacheFirst", options: { cacheName: "app-a-richiesta", expiration: { maxEntries: 8 } } },
        ],
        importScripts: ["sw-notifiche.js"] },
    }),
  ],
});
