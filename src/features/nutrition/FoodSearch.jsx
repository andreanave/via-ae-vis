import { useCallback, useEffect, useState } from "react";
import { ScanBarcode } from "lucide-react";
import { cameraAvailable } from "../../lib/barcodeScan.js";
import { searchFoods } from "../../lib/foodApi.js";
import { getOffProduct, isBarcode, offToFood, searchOffWithValues } from "../../lib/openFoodFacts.js";
import FoodRow from "./FoodRow.jsx";
import BarcodeScanner from "./BarcodeScanner.jsx";

// Ricerca nel catalogo comune. onPick riceve la voce scelta; onAdd(nome, prefill?) apre l'inserimento
// di un prodotto nuovo, eventualmente già compilato con i dati di Open Food Facts.
export default function FoodSearch({ onPick, onAdd, autoFocus, selectedId, startScanning = false }) {
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [off, setOff] = useState(null);
  const [offState, setOffState] = useState("");
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(startScanning);
  const onScan = useCallback(code => { setScanning(false); setQ(code); }, []);

  useEffect(() => {
    const text = q.trim();
    setOff(null);
    setOffState("");
    if (text.length < 2) { setResults(null); return undefined; }
    const t = setTimeout(() => {
      searchFoods(text).then(r => { setResults(r); setError(""); }).catch(() => setError("Non riesco a cercare nel catalogo."));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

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
    if (onAdd && isBarcode(q.trim()) && results && results.length === 0) lookOff();
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickOff = hit => onAdd(hit.name, hit.prefill);

  return (
    <div className="stack">
      <div className="search-row">
        <input className="input" type="search" placeholder="Cerca un alimento, una marca o un codice a barre" aria-label="Cerca nel catalogo"
          autoFocus={autoFocus} value={q} onChange={e => setQ(e.target.value)} />
        {cameraAvailable() && (
          <button className="icon-btn" type="button" onClick={() => setScanning(s => !s)} aria-label="Leggi il codice a barre con la fotocamera"
            aria-pressed={scanning}>
            <ScanBarcode aria-hidden="true" />
          </button>
        )}
      </div>
      {scanning && <BarcodeScanner onDetected={onScan} onClose={() => setScanning(false)} />}
      {error && <div className="notice error" role="alert">{error}</div>}
      {results && results.length === 0 && <p className="muted">Nessun risultato nel catalogo per «{q.trim()}».</p>}
      {results?.length > 0 && (
        <ul className="lines">
          {results.map(f => <FoodRow key={f.id} food={f} active={f.id === selectedId} onClick={onPick ? () => onPick(f) : undefined} />)}
        </ul>
      )}
      {onAdd && q.trim().length >= 3 && off === null && (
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
              return (
                <FoodRow key={h.code} onClick={() => pickOff(h)}
                  food={{ name: h.name, brand: h.brand, variant: [h.quantity, !complete && "valori da completare"].filter(Boolean).join(" · "), source: "off", status: "verified",
                    basis: h.prefill.food.basis, ...(complete ? { kcal: v.kcal, protein_g: v.protein_g, carbs_g: v.carbs_g, fat_g: v.fat_g } : {}) }} />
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
      {onAdd && q.trim().length >= 2 && (
        <button className="btn link" type="button" onClick={() => onAdd(q.trim())}>Non c'è: aggiungi un prodotto</button>
      )}
    </div>
  );
}
