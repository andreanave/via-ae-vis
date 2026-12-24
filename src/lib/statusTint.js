// Zona in alto di iPhone (Dynamic Island, ora, batteria) dello stesso colore di ciò che c'è sotto
// (Nave 19/12: «non sfrutta la zona del dynamic, rimane graficamente scollegato»).
// Safari e l'app installata colorano quella zona con <meta name="theme-color">: quando in cima
// c'è la fascia verde la zona diventa verde, altrimenti prende lo sfondo della pagina.
// Il colore del testo di sistema (ora, batteria) lo sceglie iOS in base al colore.

function meta() {
  let m = document.querySelector('meta[name="theme-color"]:not([media])');
  if (!m) { m = document.createElement("meta"); m.name = "theme-color"; document.head.appendChild(m); }
  return m;
}

// iOS vuole il colore in esadecimale: rgb(28, 61, 50) → #1c3d32.
export function toHex(c) {
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(c || "");
  return m ? "#" + m.slice(1, 4).map(n => Number(n).toString(16).padStart(2, "0")).join("") : c;
}

const opaque = c => c && c !== "transparent" && !/rgba\([^)]*,\s*0\)$/.test(c);

export function topColor(doc = document) {
  const band = doc.querySelector(".hf-band, .chat-top");
  if (band) {
    const r = band.getBoundingClientRect();
    if (r.top <= 8 && r.bottom > 24) {
      const st = getComputedStyle(band);
      if (opaque(st.backgroundColor)) return st.backgroundColor;
      // La fascia è un gradiente sopra un fondo trasparente: prendo il primo colore pieno.
      const g = /linear-gradient\([^)]*?(rgba?\([^)]*\))/.exec(st.backgroundImage);
      if (g && opaque(g[1])) return g[1];
    }
  }
  const shell = doc.querySelector(".shell");
  for (const el of [shell, doc.body, doc.documentElement]) {
    const c = el && getComputedStyle(el).backgroundColor;
    if (opaque(c)) return c;
  }
  return null;
}

export function tintStatusBar() {
  if (typeof document === "undefined") return () => {};
  let frame = 0, last = "";
  const apply = () => {
    frame = 0;
    const c = toHex(topColor());
    if (c && c !== last) { last = c; meta().setAttribute("content", c); document.documentElement.style.setProperty("--top-tint", c); }
  };
  const later = () => { if (!frame) frame = requestAnimationFrame(apply); };
  document.addEventListener("scroll", later, { capture: true, passive: true });
  window.addEventListener("resize", later);
  // Dopo le transizioni tra pagine la fascia arriva al suo posto senza altre modifiche al DOM.
  document.addEventListener("animationend", later, true);
  document.addEventListener("transitionend", later, true);
  const mo = new MutationObserver(later);
  mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class", "data-theme"] });
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme"] });
  later();
  return () => { mo.disconnect(); document.removeEventListener("scroll", later, true); window.removeEventListener("resize", later); };
}
