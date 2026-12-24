import { useCallback, useEffect, useState } from "react";
import { ScanBarcode } from "lucide-react";
import { isProductCode } from "../../lib/openFoodFacts.js";
import { addFood, searchFoods } from "../../lib/foodApi.js";
import { MACROS, formatAmount, valueProblems } from "../../lib/foodMath.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import { parseNumber } from "../checkin/FieldInput.jsx";
import FoodValuesForm, { valuesToNumbers } from "./FoodValuesForm.jsx";
import FoodRow from "./FoodRow.jsx";
import useOnline from "../../ui/useOnline.js";
import BarcodeScanner from "./BarcodeScanner.jsx";
import LabelPhotoField from "./LabelPhotoField.jsx";

const num = text => { const v = parseNumber(text); return v === "" || Number.isNaN(v) ? null : v; };

// Nuovo prodotto di marca trascritto dall'etichetta. È subito utilizzabile e resta da verificare per il master.
// Mentre si scrive marca e nome compaiono i prodotti simili già presenti, per evitare doppioni.
const toText = v => (v === null || v === undefined ? "" : String(v).replace(".", ","));

// prefill (facoltativo): dati già letti da Open Food Facts, vedi offToFood().
export default function AddFoodForm({ initialName = "", prefill, onDone, onPick }) {
  const [food, setFood] = useState({
    brand: prefill?.food.brand || "", name: prefill?.food.name || (isProductCode(initialName) ? "" : initialName), variant: "",
    basis: prefill?.food.basis || "g", unit_weight_g: "", portion_g: toText(prefill?.food.portion_g), drained_weight_g: "",
    barcode: prefill?.food.barcode || (isProductCode(initialName) ? initialName.toUpperCase() : ""),
  });
  const [values, setValues] = useState(() =>
    Object.fromEntries(Object.entries(prefill?.values || {}).map(([k, v]) => [k, toText(v)])));
  const [similar, setSimilar] = useState([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const online = useOnline();
  const [photo, setPhoto] = useState("");
  const [unreadable, setUnreadable] = useState([]);
  const [scanning, setScanning] = useState(false);
  // Prodotto già completo (Nave 23/12): prima si vede e si conferma, il modulo si apre solo per correggere.
  const [quick, setQuick] = useState(() => Boolean(prefill && prefill.food.name && !prefill.missing.length && !valueProblems(prefill.values).length));
  const onScan = useCallback(code => { setFood(f => ({ ...f, barcode: code })); setScanning(false); }, []);
  const set = (k, v) => setFood(f => ({ ...f, [k]: v }));
  // Valori trascritti dall'IA dalla foto dell'etichetta: riempiono i campi, la persona li controlla.
  const fromLabel = useCallback(l => {
    setValues(v => ({ ...v, ...Object.fromEntries(Object.entries(l.values).filter(([k]) => k !== "kj").map(([k, x]) => [k, toText(x)])) }));
    setFood(f => ({ ...f, basis: l.basis || f.basis, portion_g: f.portion_g || toText(l.portion_g) }));
  }, []);

  useEffect(() => {
    const q = [food.brand, food.name].join(" ").trim();
    if (q.length < 3) { setSimilar([]); return undefined; }
    const t = setTimeout(() => searchFoods(q, 5).then(setSimilar).catch(() => setSimilar([])), 300);
    return () => clearTimeout(t);
  }, [food.brand, food.name]);

  const submit = async e => {
    e.preventDefault();
    setError("");
    const vals = valuesToNumbers(values);
    if (!food.name.trim()) { setError("Scrivi il nome del prodotto."); return; }
    const missing = MACROS.filter(k => vals[k] === null && !(photo && unreadable.includes(k)));
    if (missing.length) { setError("Servono almeno energia, proteine, carboidrati e grassi per 100 " + food.basis + "."); return; }
    if (valueProblems(vals).length) { setError("Controlla i valori segnalati."); return; }
    setSaving(true);
    try {
      const id = await addFood({
        ...food, unit_weight_g: num(food.unit_weight_g), portion_g: num(food.portion_g), drained_weight_g: num(food.drained_weight_g),
        portion_label: prefill?.food.portion_label || null,
      }, {
        ...vals, provenance: photo ? "label" : "manual",
        ...(photo ? { label_photo_path: photo, unreadable } : {}),
        ...(prefill ? { kj: prefill.values.kj, polyols_g: prefill.values.polyols_g, ingredients: prefill.ingredients,
          allergens: prefill.allergens, note: prefill.note } : {}),
      });
      onDone?.(id);
    } catch (err) {
      setError(rpcErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const text = (k, label, props = {}) => (
    <div className="field">
      <label htmlFor={`af-${k}`}>{label}</label>
      <input id={`af-${k}`} className="input" value={food[k]} onChange={e => set(k, e.target.value)} {...props} />
    </div>
  );

  if (quick) {
    const v = prefill.values;
    const rows = [["Energia", v.kcal, "kcal"], ["Proteine", v.protein_g, "g"], ["Carboidrati", v.carbs_g, "g"], ["di cui zuccheri", v.sugars_g, "g"], ["Grassi", v.fat_g, "g"],
      ["di cui saturi", v.sat_fat_g, "g"], ["Fibre", v.fiber_g, "g"], ["Sale", v.salt_g, "g"]].filter(r => r[1] !== null && r[1] !== undefined);
    return (
      <form className="add-food pq" onSubmit={submit} noValidate>
        <div className="pq-head"><strong>{food.name}</strong>{food.brand && <span>{food.brand}</span>}{food.barcode && <small className="num">{food.barcode}</small>}</div>
        <dl className="pq-values" aria-label={`Valori per 100 ${food.basis}`}>
          <div className="pq-per"><dt>Per 100 {food.basis}</dt><dd /></div>
          {rows.map(([label, value, unit]) => <div key={label} className={label.startsWith("di cui") ? "sub" : ""}><dt>{label}</dt><dd className="num">{formatAmount(value)} {unit}</dd></div>)}
        </dl>
        {similar.length > 0 && (
          <div className="notice similar">
            <span>Forse è già nel catalogo:</span>
            <ul className="lines">{similar.map(f => <FoodRow key={f.id} food={f} onClick={onPick ? () => onPick(f) : undefined} />)}</ul>
          </div>
        )}
        <p className="muted hint">Valori da Open Food Facts (licenza ODbL), scritti da chi usa quel servizio: confrontali con l'etichetta.
          {prefill.imageUrl && <> <a href={prefill.imageUrl} target="_blank" rel="noreferrer">Foto della tabella</a></>}</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        {!online && <p className="muted hint" role="status">Per aggiungerlo al catalogo serve la rete.</p>}
        <div className="pq-acts">
          <button className="btn block" type="submit" disabled={saving || !online}>{saving ? "Salvataggio…" : "È giusto, aggiungi"}</button>
          <button className="btn secondary block" type="button" onClick={() => setQuick(false)}>Correggi i valori</button>
          {onDone && <button className="btn ghost block" type="button" onClick={() => onDone(null)}>Annulla</button>}
        </div>
      </form>
    );
  }

  return (
    <form className="add-food" onSubmit={submit} noValidate>
      {prefill && (
        <div className="notice" style={{ fontSize: "0.9rem" }}>
          Dati letti da Open Food Facts (licenza ODbL). Confrontali con l'etichetta che hai in mano prima di salvare.
          {prefill.missing.length > 0 && " Mancano alcuni valori: completali dall'etichetta."}
          {prefill.imageUrl && <> · <a href={prefill.imageUrl} target="_blank" rel="noreferrer">foto della tabella nutrizionale</a></>}
        </div>
      )}
      {text("brand", "Marca", { autoComplete: "off" })}
      {text("name", "Nome del prodotto", { autoComplete: "off", required: true })}
      {similar.length > 0 && (
        <div className="notice similar">
          <span>Forse è già nel catalogo:</span>
          <ul className="lines">{similar.map(f => <FoodRow key={f.id} food={f} onClick={onPick ? () => onPick(f) : undefined} />)}</ul>
        </div>
      )}
      {text("variant", "Gusto o variante (facoltativo)", { autoComplete: "off" })}
      <div className="field">
        <span className="label">I valori in etichetta sono riferiti a</span>
        <div className="seg" role="group" aria-label="Unità di riferimento">
          {["g", "ml"].map(b => (
            <button key={b} type="button" className="seg-btn num" aria-selected={food.basis === b} aria-pressed={food.basis === b}
              onClick={() => set("basis", b)}>100 {b}</button>
          ))}
        </div>
      </div>
      <LabelPhotoField path={photo} onPath={setPhoto} unreadable={unreadable} onUnreadable={setUnreadable} onValues={fromLabel} />
      <FoodValuesForm values={values} onChange={setValues} basis={food.basis} />
      <div className="ex-grid label-grid">
        {text("unit_weight_g", "Peso di un pezzo (g)", { inputMode: "decimal" })}
        {text("portion_g", "Porzione in etichetta (g)", { inputMode: "decimal" })}
        {text("drained_weight_g", "Peso sgocciolato (g)", { inputMode: "decimal" })}
        <div className="field">
          <label htmlFor="af-barcode">Codice a barre</label>
          <div className="search-row">
            <input id="af-barcode" className="input" value={food.barcode} inputMode="text" autoCapitalize="characters" autoComplete="off" onChange={e => set("barcode", e.target.value)} />
            <button className="icon-btn" type="button" onClick={() => setScanning(true)} aria-label="Leggi un codice a barre">
              <ScanBarcode aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
      {scanning && <BarcodeScanner onDetected={onScan} onClose={() => setScanning(false)} />}
      <p className="muted hint">
        {photo && unreadable.length === 0
          ? "Il prodotto si può usare subito ed è approvato in base alla foto dell'etichetta."
          : "Il prodotto si può usare subito. Resterà segnato come da verificare finché non viene controllato."}
      </p>
      {error && <div className="notice error" role="alert">{error}</div>}
      <div className="actions">
        <button className="btn" type="submit" disabled={saving}>{saving ? "Salvataggio…" : "Aggiungi al catalogo"}</button>
        {onDone && <button className="btn ghost" type="button" onClick={() => onDone(null)}>Annulla</button>}
      </div>
    </form>
  );
}
