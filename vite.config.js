import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";
import { BRAND } from "./src/config/brand.js";

// Su GitHub Pages l'app vive in /<nome-repository>/.
const base = process.env.PAGES_BASE || "/";

export default defineConfig({
  base,
  // Data della versione, mostrata nel menu del profilo: serve a capire se il telefono ha l'ultima.
  define: { __BUILD_TIME__: JSON.stringify(new Date().toISOString()) },
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      // La registrazione la fa src/main.jsx, che controlla anche gli aggiornamenti quando l'app torna in primo piano.
      injectRegister: false,
      includeAssets: ["icon.svg", "brand/icona-192.png", "brand/icona-180.png", "brand/icona-512.png", "brand/notifica-96.png"],
      manifest: {
        name: BRAND.name,
        short_name: BRAND.shortName,
        description: BRAND.tagline,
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
          { src: "brand/anteprima-computer.png", sizes: "1280x800", type: "image/png", form_factor: "wide", label: "L'app sul computer" },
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
        ].map(s => ({ ...s, icons: [{ src: "brand/icona-192.png", sizes: "192x192", type: "image/png" }] })),
        icons: [
          { src: "brand/icona-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "brand/icona-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "brand/icona-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: { navigateFallback: "index.html", globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        // Elenco dei prodotti confezionati (src/lib/itProducts.js): si scarica a parte, dopo l'avvio, e poi vale anche offline.
        runtimeCaching: [{ urlPattern: /\/prodotti-it\.json$/, handler: "StaleWhileRevalidate", options: { cacheName: "prodotti-it" } }],
        importScripts: ["sw-notifiche.js"] },
    }),
  ],
});
