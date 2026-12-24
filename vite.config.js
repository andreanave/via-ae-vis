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
      includeAssets: ["icon.svg", "brand/icona-512.png"],
      manifest: {
        name: BRAND.name,
        short_name: BRAND.shortName,
        description: BRAND.tagline,
        lang: "it",
        start_url: base,
        scope: base,
        display: "standalone",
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
        ].map(s => ({ ...s, icons: [{ src: "brand/icona-512.png", sizes: "512x512", type: "image/png" }] })),
        icons: [
          { src: "brand/icona-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "maskable" },
        ],
      },
      workbox: { navigateFallback: "index.html", globPatterns: ["**/*.{js,css,html,svg,woff2}"],
        // Elenco dei prodotti confezionati (src/lib/itProducts.js): si scarica a parte, dopo l'avvio, e poi vale anche offline.
        runtimeCaching: [{ urlPattern: /\/prodotti-it\.json$/, handler: "StaleWhileRevalidate", options: { cacheName: "prodotti-it" } }],
        importScripts: ["sw-notifiche.js"] },
    }),
  ],
});
