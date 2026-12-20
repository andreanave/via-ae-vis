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
    // Safari su iOS 26 a volte non accorcia la parte visibile: basta il fuoco su un campo per nascondere la barra
    // delle schede (Nave 19/12: la barra restava tra la casella della chat e la tastiera). kb-sized solo quando
    // l'altezza della tastiera si misura davvero: lì la chat si aggancia alla parte visibile.
    const open = touch && isTypingField(document.activeElement);
    const sized = open && (!vv || kb > 80 || h < window.innerHeight - 80);
    root.classList.toggle("kb-open", Boolean(open));
    root.classList.toggle("kb-sized", Boolean(sized));
  };
  const later = () => { if (!raf) raf = requestAnimationFrame(measure); };

  // App installata su iPhone (Nave 20/12): dopo la prima tastiera iOS a volte resta con la finestra più bassa
  // (innerHeight non torna su): la barra in basso sale e sotto resta una fascia vuota. Chiusa la tastiera si
  // confronta l'altezza con la più alta vista nello stesso verso; se manca, si fa ricalcolare la
  // pagina nascondendola e mostrandola in uno stesso istante. Se non basta, --vp-gap sposta barra e pagina giù.
  const standalone = window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true;
  const best = { portrait: 0, landscape: 0 };
  const side = () => (window.innerWidth > window.innerHeight ? "landscape" : "portrait");
  const expected = () => best[side()];
  const gap = () => Math.max(0, Math.round(expected() - window.innerHeight));
  const setGap = () => {
    const g = !isTypingField(document.activeElement) && gap() > 4 ? gap() : 0;
    root.style.setProperty("--vp-gap", `${g}px`);
    root.classList.toggle("vp-stuck", g > 0);
  };
  const heal = (tries = 2) => {
    if (!standalone || !touch || isTypingField(document.activeElement)) return;
    if (gap() <= 4) { setGap(); return; }
    const shell = document.querySelector(".shell");
    const y = shell?.scrollTop || 0;
    document.body.style.display = "none";
    void document.body.offsetHeight;
    document.body.style.display = "";
    if (shell) shell.scrollTop = y;
    measure();
    if (tries > 1 && gap() > 4) setTimeout(() => heal(tries - 1), 300);
    else setGap();
  };
  const note = () => { const h = window.innerHeight; if (!isTypingField(document.activeElement) && h > best[side()]) best[side()] = h; };
  if (standalone && touch) {
    note();
    window.addEventListener("resize", () => { note(); setGap(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) setTimeout(() => heal(), 200); });
    window.addEventListener("orientationchange", () => setTimeout(() => { note(); setGap(); }, 400));
  }

  vv?.addEventListener("resize", later);
  vv?.addEventListener("scroll", later);
  window.addEventListener("resize", later);
  document.addEventListener("focusin", () => { later(); setTimeout(later, 350); });
  document.addEventListener("focusout", () => {
    // Il fuoco può passare subito a un altro campo (frecce della tastiera): si guarda dopo un attimo.
    setTimeout(() => {
      measure();
      // iPhone: chiusa la tastiera la pagina a volte resta spostata in su ("la schermata rimane storta").
      if (touch && !isTypingField(document.activeElement) && root.classList.contains("page-locked")) window.scrollTo(0, 0);
    }, 120);
    if (standalone && touch) setTimeout(() => heal(), 450);
  });
  measure();
  if (standalone && touch) setTimeout(() => heal(), 600);
}

// Porta il campo in uso a metà della parte visibile, dentro il contenitore che scorre (foglio, chat).
export function revealField(el) {
  if (!el?.isConnected) return;
  const box = el.closest(".sheet-body, .chat-log, .hf-page") || null;
  if (box && box.classList.contains("sheet-body")) {
    const f = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    // Il pulsante che invia il campo (es. «Aggiungi la nota») resta in vista sopra la tastiera (Nave 19/12),
    // se sta subito sotto il campo e ci stanno entrambi.
    const send = el.form?.querySelector('[type="submit"]');
    const s = send?.getBoundingClientRect();
    const withSend = s && s.top >= f.top && s.bottom - f.top < b.height - 28;
    const r = withSend ? { top: f.top, bottom: s.bottom } : f;
    const bottom = b.bottom - 16, top = b.top + 12;
    if (r.bottom > bottom) box.scrollTop += r.bottom - bottom;
    else if (r.top < top) box.scrollTop -= top - r.top;
    return;
  }
  el.scrollIntoView?.({ block: "center" });
}

// Note e campi di testo libero: niente barra «Inserisci info» (compilazione automatica di iPhone) sopra la
// tastiera (Nave 19/12). I campi che la vogliono davvero (e-mail, password) hanno già il loro autocomplete.
export function noAutofillOnTextareas(root = document) {
  const SEL = 'textarea, input[type="text"], input:not([type])';
  const fix = el => { if (el.matches?.(SEL) && !el.hasAttribute("autocomplete")) el.setAttribute("autocomplete", "off"); };
  root.querySelectorAll?.(SEL).forEach(fix);
  const obs = new MutationObserver(list => {
    for (const m of list) for (const n of m.addedNodes) {
      if (n.nodeType !== 1) continue;
      fix(n);
      n.querySelectorAll?.(SEL).forEach(fix);
    }
  });
  obs.observe(root.body || root, { childList: true, subtree: true });
  return () => obs.disconnect();
}
