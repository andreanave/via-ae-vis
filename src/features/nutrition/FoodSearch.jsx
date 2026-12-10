import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CloudOff, ScanBarcode, X } from "lucide-react";
import { cameraAvailable } from "../../lib/barcodeScan.js";
import { catalog, searchFoods } from "../../lib/foodApi.js";
import { getOffProduct, isBarcode, offToFood, searchOffWithValues } from "../../lib/openFoodFacts.js";
import { useCatalogState } from "../../lib/useCatalogSync.js";
import FoodRow from "./FoodRow.jsx";
import BarcodeScanner from "./BarcodeScanner.jsx";
import FoodHint from "./FoodHint.jsx";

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

// Ricerca nel catalogo comune (Nave 10/12): cerca sulla copia del telefono a ogni tasto, anche offline;
// per l'atleta (hints) ogni risultato dice che macro porta e in quale pasto del piano conviene metterlo.
// onPick riceve la voce scelta; onAdd(nome, prefill?) apre l'inserimento di un prodotto nuovo,
// eventualmente già compilato con i dati di Open Food Facts.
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

  // Open Food Facts solo su richiesta (o subito per un codice a barre), per non interrogarlo a ogni tasto.
  const lookOff = async () => {
    const text = q.trim();
    setOffState("loading");
    try {
      if (isBarcode(text)) {
        const p = await getOffProduct(text);
        const prefill = p && offToFood(p);
        setOff(p ? { items: [{ code: p.code, name: prefill.food.name, brand: prefill.food.brand, quantity: p.quantity, prefill }],
          withoutValues: 0, more: 0 } : { items: [], withoutValues: 0, more: 0 });
      } else {
        setOff(await searchOffWithValues(text));
      }
      setOffState("");
    } catch {
      setOffState("error");
    }
  };
  useEffect(() => {
    if (onAdd && online && isBarcode(q.trim()) && results && !results.some(f => f.barcode === q.trim())) lookOff();
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps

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
          <input className="input" type="search" placeholder="Cerca un alimento, una marca o un codice a barre" aria-label="Cerca nel catalogo"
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
      {scanning && <BarcodeScanner onDetected={onScan} onClose={() => setScanning(false)} />}
      {error && <div className="notice error" role="alert">{error}</div>}

      {text.length < 2 && recentFoods.length > 0 && (
        <div className="stack" style={{ gap: "0.25rem" }}>
          <span className="eyebrow">Usati di recente</span>
          <ul className="lines">{recentFoods.map(row)}</ul>
        </div>
      )}

      {results && results.length === 0 && (
        <p className="muted">
          {isBarcode(text) && !online
            ? "Questo codice non è nel catalogo del telefono. Quando torni online lo cerco su Open Food Facts."
            : `Nessun risultato nel catalogo per «${text}».`}
        </p>
      )}
      {results?.length > 0 && <ul className="lines">{results.map(row)}</ul>}

      {onAdd && online && text.length >= 3 && off === null && (
        <button className="btn secondary" type="button" onClick={lookOff} disabled={offState === "loading"}>
          {offState === "loading" ? "Cerco su Open Food Facts…" : "Cerca anche su Open Food Facts"}
        </button>
      )}
      {offState === "error" && <div className="notice error" role="alert">Open Food Facts non risponde. Riprova tra poco o inserisci i valori a mano.</div>}
      {off && (
        <div className="stack" style={{ gap: "0.5rem" }}>
          <span className="eyebrow">Da Open Food Facts</span>
          {off.items.length === 0 && (
            <p className="muted" style={{ margin: 0 }}>
              {off.withoutValues > 0
                ? "Ho trovato solo prodotti senza tabella nutrizionale. Aggiungilo a mano, magari con la foto dell'etichetta."
                : "Nessun prodotto trovato."}
            </p>
          )}
          <ul className="lines">
            {off.items.map(h => {
              const v = h.prefill.values;
              const complete = h.prefill.missing.length === 0;
              const food = { name: h.name, brand: h.brand, variant: [h.quantity, !complete && "valori da completare"].filter(Boolean).join(" · "), source: "off", status: "verified",
                basis: h.prefill.food.basis, ...(complete ? { kcal: v.kcal, protein_g: v.protein_g, carbs_g: v.carbs_g, fat_g: v.fat_g } : {}) };
              return (
                <FoodRow key={h.code} onClick={() => pickOff(h)} food={food}
                  extra={showHints && complete ? <FoodHint food={{ ...food, id: `off:${h.code}` }} content={plan.content} /> : null} />
              );
            })}
          </ul>
          <span className="muted" style={{ fontSize: "0.8rem" }}>
            Valori da Open Food Facts (licenza ODbL).
            {off.withoutValues > 0 && off.items.length > 0 && ` Esclusi ${off.withoutValues} prodotti senza tabella nutrizionale.`}
            {" "}Scegliendo un prodotto si apre già compilato: controlla e aggiungilo al catalogo.
          </span>
        </div>
      )}
      {onAdd && text.length >= 2 && (
        <button className="btn link" type="button" onClick={() => onAdd(text)} disabled={!online}>
          {online ? "Non c'è: aggiungi un prodotto" : "Per aggiungere un prodotto serve la rete"}
        </button>
      )}
    </div>
  );
}
