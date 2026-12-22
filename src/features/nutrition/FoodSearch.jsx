import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, CloudOff, ScanBarcode, X } from "lucide-react";
import { cameraAvailable } from "../../lib/barcodeScan.js";
import { catalog, searchFoods } from "../../lib/foodApi.js";
import { getOffProduct, isBarcode, isPharmaCode, isProductCode, offToFood, searchOffWithValues } from "../../lib/openFoodFacts.js";
import { useCatalogState } from "../../lib/useCatalogSync.js";
import FoodRow from "./FoodRow.jsx";
import BarcodeScanner from "./BarcodeScanner.jsx";
import FoodHint from "./FoodHint.jsx";
import "../../styles/contenuti-1212.css";

// Ultimi alimenti scelti su questo telefono: compaiono a ricerca vuota e salgono nei risultati.
const RECENT_KEY = "vav-alimenti-recenti";
const readRecent = () => { try { return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]"); } catch { return []; } };
const pushRecent = id => {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify([id, ...readRecent().filter(x => x !== id)].slice(0, 20))); } catch { /* */ }
};

const useOnline = () => {
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  return online;
};

const syncedText = at => {
  if (!at) return "";
  const d = new Date(at);
  const today = new Date().toDateString() === d.toDateString();
  return today ? `oggi alle ${d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`
    : d.toLocaleDateString("it-IT", { day: "numeric", month: "long" });
};

// Risultati di Open Food Facts già cercati in questa sessione: riscrivendo la stessa parola non si richiede.
const offCache = new Map();
const OFF_DELAY = 700;

// Ricerca nel catalogo comune (Nave 10/12): cerca sulla copia del telefono a ogni tasto, anche offline;
// per l'atleta (hints) ogni risultato dice che macro porta e in quale pasto del piano conviene metterlo.
// onPick riceve la voce scelta; onAdd(nome, prefill?) apre l'inserimento di un prodotto nuovo,
// eventualmente già compilato con i dati di Open Food Facts.
// 12/12 (Nave): una ricerca sola. Mentre scrivi cerca nel catalogo e, appena ti fermi, anche su Open Food Facts:
// i risultati arrivano nella stessa lista, senza "nessun risultato" prima e senza un tasto in più.
export default function FoodSearch({ onPick, onAdd, autoFocus, selectedId, startScanning = false, hints = false, plan = null }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [off, setOff] = useState(null);
  const [offState, setOffState] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(startScanning);
  const [recent, setRecent] = useState(readRecent);
  const scanned = useRef(null);
  const online = useOnline();
  const local = useCatalogState();
  const onScan = useCallback(code => { setScanning(false); scanned.current = code; setQ(code); }, []);

  const prefer = useMemo(() => new Map(recent.map((id, i) => [id, 30 - i])), [recent]);

  useEffect(() => {
    const text = q.trim();
    setOff(null);
    setOffState("");
    if (text.length < 2) { setResults(null); return undefined; }
    // Copia sul telefono: risposta immediata. Altrimenti (primo avvio) il database.
    if (local.ready) {
      const t = setTimeout(() => { setResults(catalog.searchSmart(text, { maxRows: 30, prefer })); setError(""); }, 60);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => {
      searchFoods(text).then(r => { setResults(r); setError(""); })
        .catch(() => setError(online ? "Non riesco a cercare nel catalogo." : "Sei offline e il catalogo non è ancora sul telefono: apri l'app una volta con la rete."));
    }, 250);
    return () => clearTimeout(t);
  }, [q, local.ready, prefer, online]);

  const pick = f => { pushRecent(f.id); setRecent(readRecent()); onPick?.(f); };

  // Codice scansionato già nel catalogo: si apre da solo, senza toccare il risultato.
  useEffect(() => {
    const code = scanned.current;
    if (!code || !results || q.trim() !== code) return;
    scanned.current = null;
    const hit = results.find(f => f.barcode === code);
    if (hit && onPick) pick(hit);
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps

  // Open Food Facts insieme al catalogo, quando smetti di scrivere (non a ogni tasto). Un codice a barre già nel
  // catalogo non si cerca fuori.
  const current = useRef("");
  current.current = q.trim();
  const lookOff = async text => {
    if (offCache.has(text)) { setOff(offCache.get(text)); setOffState(""); return; }
    setOffState("loading");
    try {
      let found;
      if (isBarcode(text)) {
        const p = await getOffProduct(text);
        const prefill = p && offToFood(p);
        found = p ? { items: [{ code: p.code, name: prefill.food.name, brand: prefill.food.brand, quantity: p.quantity, prefill }], withoutValues: 0, more: 0 }
          : { items: [], withoutValues: 0, more: 0 };
      } else {
        found = await searchOffWithValues(text);
      }
      offCache.set(text, found);
      if (current.current === text) { setOff(found); setOffState(""); }
    } catch {
      if (current.current === text) setOffState("error");
    }
  };
  useEffect(() => {
    const text = q.trim();
    if (!onAdd || !online || text.length < 3 || isPharmaCode(text)) return undefined;
    if (isBarcode(text) && (!results || results.some(f => f.barcode === text))) return undefined;
    if (offCache.has(text)) { setOff(offCache.get(text)); return undefined; }
    setOffState("loading");
    const t = setTimeout(() => lookOff(text), isBarcode(text) ? 0 : OFF_DELAY);
    return () => clearTimeout(t);
  }, [q, online, results === null]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickOff = hit => onAdd(hit.name, hit.prefill);
  const recentFoods = useMemo(() => (local.ready ? recent.map(id => catalog.get(id)).filter(Boolean).slice(0, 8) : []), [recent, local.ready, local.count]); // eslint-disable-line react-hooks/exhaustive-deps
  const text = q.trim();
  const showHints = hints && plan?.content;
  const row = (f, i) => (
    <FoodRow key={f.id} food={f} active={f.id === selectedId} onClick={onPick ? () => pick(f) : undefined}
      extra={showHints && i < 10 ? <FoodHint food={f} content={plan.content} /> : null} />
  );

  return (
    <div className="stack food-search">
      <div className="search-row">
        <div className="search-field">
          <input className="input" type="search" placeholder={hints ? "Alimento, marca o codice" : "Cerca un alimento, una marca o un codice a barre"} aria-label="Cerca nel catalogo"
            autoFocus={autoFocus} value={q} onChange={e => setQ(e.target.value)} enterKeyHint="search" autoComplete="off" autoCorrect="off" spellCheck={false} />
          {q && <button type="button" className="search-clear" onClick={() => setQ("")} aria-label="Cancella la ricerca"><X size={16} strokeWidth={2.4} aria-hidden="true" /></button>}
        </div>
        {cameraAvailable() && (
          <button className="icon-btn" type="button" onClick={() => setScanning(s => !s)} aria-label="Leggi il codice a barre con la fotocamera"
            aria-pressed={scanning}>
            <ScanBarcode aria-hidden="true" />
          </button>
        )}
      </div>
      {!online && (
        <p className="food-offline" role="status">
          <CloudOff size={15} strokeWidth={2} aria-hidden="true" />
          {local.ready ? `Sei offline: cerco nella copia sul telefono${local.syncedAt ? `, aggiornata ${syncedText(local.syncedAt)}` : ""}.` : "Sei offline."}
        </p>
      )}
      {scanning && <BarcodeScanner onDetected={onScan} onClose={() => setScanning(false)}
        onManual={onAdd ? () => { setScanning(false); onAdd(isProductCode(q.trim()) ? q.trim() : ""); } : undefined} />}
      {error && <div className="notice error" role="alert">{error}</div>}

      {text.length < 2 && recentFoods.length > 0 && (
        <div className="stack" style={{ gap: "0.25rem" }}>
          <span className="eyebrow">Usati di recente</span>
          <ul className="lines">{recentFoods.map(row)}</ul>
        </div>
      )}

      {(() => {
        // Una lista sola: prima il catalogo, poi i prodotti di Open Food Facts che non ci sono già (stesso codice a barre).
        const known = new Set((results || []).map(f => f.barcode).filter(Boolean));
        const offItems = (off?.items || []).filter(h => !known.has(h.code));
        const searching = offState === "loading";
        const none = results && results.length === 0 && !offItems.length;
        return (
          <>
            {(results?.length > 0 || offItems.length > 0) && (
              <ul className="lines">
                {(results || []).map(row)}
                {offItems.map(h => {
                  const v = h.prefill.values;
                  const complete = h.prefill.missing.length === 0;
                  const food = { name: h.name, brand: h.brand, variant: [h.quantity, !complete && "valori da completare"].filter(Boolean).join(" · "), source: "off", status: "verified",
                    basis: h.prefill.food.basis, ...(complete ? { kcal: v.kcal, protein_g: v.protein_g, carbs_g: v.carbs_g, fat_g: v.fat_g } : {}) };
                  return (
                    <FoodRow key={`off:${h.code}`} onClick={() => pickOff(h)} food={food}
                      extra={showHints && complete ? <FoodHint food={{ ...food, id: `off:${h.code}` }} content={plan.content} /> : null} />
                  );
                })}
              </ul>
            )}
            {searching && text.length >= 3 && <p className="muted food-more" role="status">Cerco anche tra i prodotti confezionati…</p>}
            {/* Codice letto ma prodotto sconosciuto (Nave 12/12, integratore col codice ministeriale): non un
                «nessun risultato» muto, ma il prossimo passo già pronto, col codice compilato. */}
            {none && !searching && isProductCode(text) && onAdd && (online || isPharmaCode(text)) && (
              <div className="code-missing" role="status">
                <ScanBarcode size={22} strokeWidth={1.75} aria-hidden="true" />
                <div className="code-missing-text">
                  <strong>Prodotto non ancora nel catalogo</strong>
                  <span>Codice <span className="num">{text.toUpperCase()}</span>{isPharmaCode(text) ? " (codice ministeriale, da integratore o farmacia)" : ""}. Aggiungilo una volta con la foto dell'etichetta: poi lo ritrovi scansionando, tu e gli altri atleti.</span>
                </div>
                <button type="button" className="btn block" onClick={() => onAdd(text.toUpperCase())} disabled={!online}>
                  <Camera size={18} strokeWidth={1.75} aria-hidden="true" />{online ? "Aggiungi il prodotto" : "Per aggiungerlo serve la rete"}
                </button>
              </div>
            )}
            {none && !searching && !(isProductCode(text) && onAdd && (online || isPharmaCode(text))) && (
              <p className="muted">
                {isBarcode(text) && !online
                  ? "Questo codice non è nel catalogo del telefono. Quando torni online lo cerco anche tra i prodotti confezionati."
                  : off?.withoutValues > 0
                    ? `Per «${text}» ho trovato solo prodotti senza tabella nutrizionale: aggiungilo a mano, magari con la foto dell'etichetta.`
                    : `Nessun alimento per «${text}».`}
              </p>
            )}
            {offState === "error" && <p className="muted food-more" role="status">I prodotti confezionati non rispondono: vedi solo il catalogo. Riprova tra poco.</p>}
            {offItems.length > 0 && (
              <span className="muted" style={{ fontSize: "0.8rem" }}>
                I prodotti con l'etichetta Open Food Facts (licenza ODbL) non sono ancora nel catalogo: scegliendone uno si apre già compilato, controlla e aggiungilo.
              </span>
            )}
          </>
        );
      })()}
      {onAdd && text.length >= 2 && !(isProductCode(text) && results?.length === 0) && (
        <button className="btn link" type="button" onClick={() => onAdd(text)} disabled={!online}>
          {online ? "Non c'è: aggiungi un prodotto" : "Per aggiungere un prodotto serve la rete"}
        </button>
      )}
    </div>
  );
}
