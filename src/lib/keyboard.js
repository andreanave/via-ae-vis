// Tastiera del telefono (Nave 12/12: "la tastiera copre il campo e non si vede cosa si scrive",
// "mentre scrivo la barra in basso si sposta e copre le schermate").
// Su iPhone la tastiera non rimpicciolisce la pagina: copre la parte bassa e Safari fa scorrere tutto.
// Qui si misura la parte visibile (visualViewport) e la si mette in variabili CSS sulla radice:
//   --vv-top  dove inizia la parte visibile, rispetto alla pagina fissa
//   --vvh     quanto è alta la parte visibile
//   --kb      quanto copre la tastiera dal fondo
// e la classe kb-open finché la tastiera è aperta: la barra delle schede si nasconde,
// i fogli e la chat si appoggiano sopra la tastiera (impaginazione-1212.css).

const TYPING = /^(INPUT|TEXTAREA|SELECT)$/;
const NOT_TEXT = /^(checkbox|radio|range|button|submit|reset|file|color|image)$/;
export const isTypingField = el => Boolean(el && (el.isContentEditable || (TYPING.test(el.tagName) && !NOT_TEXT.test(el.type || ""))));

let started = false;

export function watchKeyboard() {
  if (started || typeof window === "undefined") return;
  started = true;
  const root = document.documentElement;
  const vv = window.visualViewport;
  // Solo telefoni e tablet: con mouse e tastiera vera non c'è nulla da spostare.
  const touch = window.matchMedia?.("(pointer: coarse)").matches;
  let raf = 0;

  const measure = () => {
    raf = 0;
    const h = vv ? vv.height : window.innerHeight;
    const top = vv ? vv.offsetTop : 0;
    const kb = Math.max(0, Math.round(window.innerHeight - h - top));
    root.style.setProperty("--vvh", `${Math.round(h)}px`);
    root.style.setProperty("--vv-top", `${Math.round(top)}px`);
    root.style.setProperty("--kb", `${kb}px`);
    // Aperta = un campo di testo ha il fuoco e la parte visibile si è accorciata (o non lo sappiamo dire).
    const open = touch && isTypingField(document.activeElement) && (!vv || kb > 80 || h < window.innerHeight - 80);
    root.classList.toggle("kb-open", Boolean(open));
    fixTabbar(open);
  };
  // Barra in basso fuori posto (Nave 13/12, iOS 26): dopo che la tastiera si chiude Safari tiene un'altezza
  // dello schermo sbagliata e la barra "fissa" sale e scorre con la pagina. Si confronta dove la barra è con il
  // fondo della parte visibile e la si riporta giù con --tab-fix (telefono-1312.css). Senza il difetto vale 0.
  // Solo nell'app installata sulla schermata Home: in Safari la barra degli indirizzi che si nasconde la sposterebbe a scatti.
  const installed = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
  let fix = 0;
  const fixTabbar = open => {
    const bar = touch && installed && !open ? document.querySelector(".tabbar") : null;
    if (!bar || !vv) { if (fix) { fix = 0; root.style.removeProperty("--tab-fix"); } return; }
    const r = bar.getBoundingClientRect();
    if (!r.height) return;
    const gap = parseFloat(getComputedStyle(bar).bottom) || 0;
    // Dove dovrebbe stare il fondo della barra: il fondo della parte visibile, meno il suo margine dal bordo.
    const want = vv.offsetTop + vv.height - gap;
    const next = Math.round(fix + (want - r.bottom));
    const clamped = Math.abs(next) < 3 || Math.abs(next) > window.innerHeight / 2 ? 0 : next;
    if (clamped !== fix) {
      fix = clamped;
      if (fix) root.style.setProperty("--tab-fix", `${fix}px`); else root.style.removeProperty("--tab-fix");
    }
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(measure); };

  vv?.addEventListener("resize", later);
  vv?.addEventListener("scroll", later);
  window.addEventListener("resize", later);
  window.addEventListener("scroll", later, { passive: true });
  document.addEventListener("focusin", () => { later(); setTimeout(later, 350); });
  document.addEventListener("focusout", () => {
    // Il fuoco può passare subito a un altro campo (frecce della tastiera): si guarda dopo un attimo.
    setTimeout(() => {
      measure();
      // iPhone: chiusa la tastiera la pagina a volte resta spostata in su ("la schermata rimane storta").
      if (touch && !isTypingField(document.activeElement) && root.classList.contains("page-locked")) window.scrollTo(0, 0);
      // E rimisura quando la tastiera ha finito di scendere.
      setTimeout(later, 400);
    }, 120);
  });
  measure();
}

// Porta il campo in uso a metà della parte visibile, dentro il contenitore che scorre (foglio, chat).
export function revealField(el) {
  if (!el?.isConnected) return;
  const box = el.closest(".sheet-body, .chat-log, .hf-page") || null;
  if (box && box.classList.contains("sheet-body")) {
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    const bottom = b.bottom - 16, top = b.top + 12;
    if (r.bottom > bottom) box.scrollTop += r.bottom - bottom;
    else if (r.top < top) box.scrollTop -= top - r.top;
    return;
  }
  el.scrollIntoView?.({ block: "center" });
}
