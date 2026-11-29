import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeftRight, ChevronLeft, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { componentGrams } from "../../lib/substitution.js";
import { cookedFromRaw, foodKey, formatFactor, learnYield, METHODS, rawFromCooked, yieldFor, yieldInfo } from "../../lib/kitchen/yields.js";
import { deleteYield, saveYield } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";

const num = v => Number(String(v).replace(",", "."));

// Alimenti del piano che si cuociono, con la grammatura cruda più usata.
function planFoods(content) {
  const out = new Map();
  for (const d of content?.dayTypes || []) for (const m of d.meals) for (const g of m.groups) for (const o of g.options) for (const c of o.components) {
    const grams = componentGrams(c);
    if (grams && yieldInfo(c.name) && !out.has(foodKey(c.name))) out.set(foodKey(c.name), { name: c.name, grams });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "it"));
}

// Convertitore crudo ↔ cotto con le rese pesate dall'atleta.
export default function RawCookedPage() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const foods = useMemo(() => planFoods(k.content), [k.content]);
  const [name, setName] = useState("");
  const [method, setMethod] = useState(null);
  const [raw, setRaw] = useState("");
  const [cooked, setCooked] = useState("");
  // Campi scritti dall'atleta: con uno solo converto, con tutti e due è una pesata da ricordare.
  const [touched, setTouched] = useState(new Set());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const y = name ? yieldFor(name, method, k.yields || []) : null;

  const pick = f => { setName(f.name); setMethod(null); setRaw(String(f.grams)); setCooked(""); setTouched(new Set(["raw"])); setMsg(""); };
  const reset = () => { setRaw(""); setCooked(""); setTouched(new Set()); setMsg(""); };
  const type = (field, value) => { (field === "raw" ? setRaw : setCooked)(value.replace(/[^\d,.]/g, "")); setTouched(new Set([...touched, field])); };
  const rawShown = !touched.has("raw") && y && num(cooked) > 0 ? String(rawFromCooked(num(cooked), y.factor)) : raw;
  const cookedShown = !touched.has("cooked") && y && num(raw) > 0 ? String(cookedFromRaw(num(raw), y.factor)) : cooked;
  const weighed = touched.has("raw") && touched.has("cooked") && num(raw) > 0 && num(cooked) > 0;

  const learn = async () => {
    const r = num(raw), c = num(cooked);
    const prev = k.yields.find(p => p.food_key === foodKey(name) && p.method === y.method);
    const learned = learnYield(prev, r, c);
    if (!learned) { setMsg("Controlla i due pesi: il rapporto fra cotto e crudo non sembra possibile."); return; }
    setBusy(true);
    try {
      const row = await saveYield(actor.id, { food_key: foodKey(name), method: y.method, ...learned });
      k.setYields([...k.yields.filter(p => !(p.food_key === row.food_key && p.method === row.method)), row]);
      setMsg(`Salvata: ${name.toLowerCase()} ${METHODS[y.method]} ${formatFactor(row.factor)}. La uso per meal prep e promemoria.`);
    } catch { setMsg("Non sono riuscito a salvare. Riprova."); }
    setBusy(false);
  };
  const forget = async p => {
    try { await deleteYield(actor.id, p.food_key, p.method); k.setYields(k.yields.filter(x => x !== p)); } catch { /* resta in elenco */ }
  };

  return (
    <section className="stack kitchen">
      <div>
        <Link to="/cucina" className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />Cucina</Link>
        <div className="page-head" style={{ marginTop: "0.5rem" }}>
          <span className="eyebrow">Pesi in cucina</span>
          <h1>Crudo e cotto</h1>
        </div>
      </div>
      <p className="meal-hint">Il piano indica i pesi da crudo. Se hai già cucinato, scrivi quanto pesa il cotto e ti dico a quanto crudo corrisponde.</p>

      {foods.length > 0 && (
        <div className="chips" aria-label="Alimenti del tuo piano">
          {foods.map(f => <button key={f.name} type="button" className={`chip${f.name === name ? " on" : ""}`} aria-pressed={f.name === name} onClick={() => pick(f)}>{f.name}</button>)}
        </div>
      )}
      <div className="field">
        <label htmlFor="rc-name">Alimento</label>
        <input id="rc-name" className="input" value={name} placeholder="Es. riso basmati, petto di pollo" onChange={e => { setName(e.target.value); setMethod(null); setMsg(""); }} />
      </div>
      {name && !y && <p className="muted">Per questo alimento non ho una resa: di solito si mangia così com'è, o si pesa già cotto.</p>}
      {y && (
        <section className="panel stack kitchen-convert">
          {y.methods.length > 1 && (
            <div className="seg" role="tablist" aria-label="Cottura">
              {y.methods.map(m => <button key={m} type="button" role="tab" className="seg-btn" aria-selected={m === y.method} onClick={() => setMethod(m)}>{METHODS[m]}</button>)}
            </div>
          )}
          <div className="kitchen-convert-cols">
            <div className="field">
              <label htmlFor="rc-raw">Crudo</label>
              <div className="kitchen-weigh-row"><input id="rc-raw" className="input num" inputMode="decimal" value={rawShown}
                onChange={e => type("raw", e.target.value)} /><span className="muted">g</span></div>
            </div>
            <ArrowLeftRight size={20} strokeWidth={1.5} aria-hidden="true" className="kitchen-convert-icon" />
            <div className="field">
              <label htmlFor="rc-cooked">Cotto</label>
              <div className="kitchen-weigh-row"><input id="rc-cooked" className="input num" inputMode="decimal" value={cookedShown}
                onChange={e => type("cooked", e.target.value)} /><span className="muted">g</span></div>
            </div>
          </div>
          <small className="muted">{y.label} {METHODS[y.method]}: {formatFactor(y.factor)} {y.source === "tua" ? `· tua resa, da ${y.samples} ${y.samples === 1 ? "pesata" : "pesate"}` : "· valore medio indicativo"}. In frigo da cotto: {y.fridgeDays} giorni.</small>
          {!actor.assisting && (
            <>
              {weighed
                ? <button type="button" className="btn secondary" disabled={busy} onClick={learn}>Ricorda la mia resa ({formatFactor(num(cooked) / num(raw))})</button>
                : <small className="muted">Hai pesato davvero crudo e cotto? Scrivi tutti e due i pesi e l'app impara la tua resa.</small>}
              {touched.size > 0 && <button type="button" className="btn link" onClick={reset}>Ricomincia</button>}
            </>
          )}
          {msg && <p className="notice" role="status">{msg}</p>}
        </section>
      )}

      {k.yields?.length > 0 && (
        <section className="panel">
          <h2 className="panel-title">Le tue rese</h2>
          <ul className="plan-meal-foods">
            {k.yields.map(p => (
              <li key={`${p.food_key}${p.method}`}>
                <span>{p.food_key} · {METHODS[p.method]}<small className="muted"> · {p.samples} {p.samples === 1 ? "pesata" : "pesate"}</small></span>
                <span className="qty">{formatFactor(p.factor)}
                  {!actor.assisting && <button type="button" className="icon-btn" aria-label={`Dimentica ${p.food_key}`} onClick={() => forget(p)}><Trash2 size={16} strokeWidth={1.5} /></button>}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
