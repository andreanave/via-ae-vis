import { useNavigate } from "react-router-dom";

// «Indietro» a livelli (Nave 12/12): dal pasto si torna al piano, dai dati del meal prep alla scelta Meal prep/Spesa,
// anche se ci si era arrivati da un'altra scheda o riaprendo l'app. Se la schermata precedente nella cronologia è
// proprio quella «di sopra» si torna lì con navigate(-1) (vista e punto della pagina com'erano); altrimenti si va
// alla schermata di sopra sostituendo quella attuale, così la cronologia non si allunga a giri.
// Solo l'icona della barra in basso riporta all'inizio della sezione.

// Indirizzo visto a ogni posizione della cronologia (history.state.idx di React Router), per sapere da dove si arriva.
const KEY = "app.history-paths";
let paths = null;
const load = () => {
  if (paths) return paths;
  try { paths = JSON.parse(sessionStorage.getItem(KEY) || "{}"); } catch { paths = {}; }
  return paths;
};
export const historyIdx = () => window.history.state?.idx ?? 0;
export function recordHistory(idx, path) {
  const p = load();
  p[idx] = path;
  for (const k of Object.keys(p)) if (Number(k) > idx + 30) delete p[k];
  try { sessionStorage.setItem(KEY, JSON.stringify(p)); } catch { /* */ }
}
export const previousPath = (idx = historyIdx()) => (idx > 0 ? load()[idx - 1] || null : null);

const bare = p => String(p || "").split("?")[0].split("#")[0];
// true se la schermata precedente è quella di sopra (stesso indirizzo, senza contare i filtri).
export const backIsParent = (prev, parent) => Boolean(prev) && bare(prev) === bare(parent);

// La schermata «di sopra» di ogni schermata dell'atleta: gerarchia fissa, non la cronologia.
export function parentOf(path) {
  const p = bare(path);
  if (p.startsWith("/alimentazione/")) return "/alimentazione";
  if (/^\/cucina\/(prep|spesa|crudo-cotto)/.test(p)) return "/cucina";
  if (p === "/cucina" || p.startsWith("/cucina/") || p === "/catalogo") return "/alimentazione";
  if (p.startsWith("/allenamento/riepilogo/") || p.startsWith("/allenamento/registro/")) return "/allenamento/storico";
  if (p.startsWith("/allenamento/")) return "/allenamento";
  if (p.startsWith("/notifiche/")) return "/notifiche";
  if (p.startsWith("/messaggi/") || p === "/community" || p === "/notifiche") return "/messaggi";
  if (p === "/andamento" || p === "/settimana" || p === "/anno") return "/dashboard";
  if (p.startsWith("/checkin/") || p === "/settimanale") return "/report";
  if (p.startsWith("/atleti/") && p.split("/").length > 3) return p.split("/").slice(0, 3).join("/");
  return "/";
}

// Schermate che si aprono da ovunque (impostazioni del cerchio, campanella): non hanno una schermata «di sopra»,
// quindi «Indietro» riporta a quella da cui si è arrivati (22/12). fromAnywhere = true.
export function useBack(fallback, fromAnywhere = false) {
  const navigate = useNavigate();
  return e => {
    const target = fallback || parentOf(window.location.hash.slice(1));
    e?.preventDefault?.();
    if (fromAnywhere && previousPath()) navigate(-1);
    else if (backIsParent(previousPath(), target)) navigate(-1);
    else navigate(target, { replace: true });
  };
}
