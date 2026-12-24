// Quando passare alla versione nuova dell'app. La versione nuova prende il posto della vecchia appena è scaricata
// (skipWaiting in vite.config.js); qui si sceglie solo il momento in cui ricaricare la pagina aperta, per non
// far perdere quello che si sta scrivendo o la seduta in corso.
const EDITABLE = "input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]), textarea, select, [contenteditable=true]";

export function canReload(doc = document, hash = window.location.hash) {
  if (/^#\/allenamento\/seduta\//.test(hash)) return false;
  if (doc.activeElement?.matches?.(EDITABLE)) return false;
  if (doc.querySelector("[role=dialog], dialog[open]")) return false;
  return ![...doc.querySelectorAll("textarea")].some(t => t.value.trim());
}

// Prova subito; se non si può, riprova al cambio di pagina, quando l'app va o torna in primo piano e ogni mezzo minuto.
export function reloadWhenFree({ can = canReload, reload = () => window.location.reload(), win = window, doc = document } = {}) {
  let done = false;
  const tryNow = () => {
    if (done || !can()) return;
    done = true;
    win.clearInterval(timer);
    win.removeEventListener("hashchange", later);
    doc.removeEventListener("visibilitychange", tryNow);
    reload();
  };
  // Dopo un cambio di pagina si aspetta che la schermata nuova sia disegnata.
  const later = () => win.setTimeout(tryNow, 300);
  const timer = win.setInterval(tryNow, 30_000);
  win.addEventListener("hashchange", later);
  doc.addEventListener("visibilitychange", tryNow);
  tryNow();
}
