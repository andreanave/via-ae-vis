import { useEffect, useState } from "react";
import { catalog } from "./foodApi.js";
import { loadItProducts } from "./itProducts.js";

// Tiene aggiornata la copia del catalogo sul telefono: all'avvio, al ritorno online e quando l'app
// torna in primo piano (al massimo ogni 6 ore, vedi localCatalog.js).
export function useCatalogSync(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    const run = () => { if (document.visibilityState !== "hidden") catalog.sync(); };
    const t = setTimeout(run, 1500); // dopo il primo disegno della schermata
    // Prodotti confezionati: con calma, così al supermercato senza rete ci sono già. Non con il risparmio dati acceso.
    const p = setTimeout(() => { if (navigator.onLine !== false && !navigator.connection?.saveData) loadItProducts(); }, 12000);
    window.addEventListener("online", run);
    document.addEventListener("visibilitychange", run);
    return () => { clearTimeout(t); clearTimeout(p); window.removeEventListener("online", run); document.removeEventListener("visibilitychange", run); };
  }, [enabled]);
}

// Stato della copia locale per le schermate: pronta, quante voci, ultimo aggiornamento.
export function useCatalogState() {
  const [state, setState] = useState(catalog.state());
  useEffect(() => { catalog.load(); return catalog.subscribe(setState); }, []);
  return state;
}
