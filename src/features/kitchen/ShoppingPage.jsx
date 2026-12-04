import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronLeft, Minus, Plus, RefreshCw, Share2, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, shortDay } from "../../lib/kitchen/planDays.js";
import { AISLES, buildShopping, manualItem, mergeShopping, portionHint, shoppingText } from "../../lib/kitchen/shopping.js";
import { createList, loadLatestList, updateList } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";
import { readMenuResult } from "./MenuPage.jsx";

// Lista della spesa: dai pasti del piano dei prossimi giorni, per reparto, da spuntare al supermercato.
export default function ShoppingPage() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const [list, setList] = useState(undefined);
  const [days, setDays] = useState(7);
  const [fromTomorrow, setFromTomorrow] = useState(true);
  const [skip, setSkip] = useState(new Set());
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { loadLatestList(actor.id).then(setList).catch(() => setList(null)); }, [actor.id]);
  const mealNames = useMemo(() => [...new Set((k.content?.dayTypes || []).flatMap(d => d.meals.map(m => m.name)))], [k.content]);
  const readOnly = actor.assisting;

  const generate = async () => {
    setBusy(true); setError("");
    try {
      const start = fromTomorrow ? addDays(k.today, 1) : k.today;
      // Se c'è un menu della settimana, la spesa segue le sue scelte.
      const fresh = buildShopping({ content: k.content, start, days, picks: readMenuResult(actor.id), habits: k.habits, skip: new Set([...skip].map(s => s.toLowerCase())) });
      const items = mergeShopping(list?.items || [], fresh);
      const values = { start_day: start, days, skip_meals: [...skip], items };
      setList(list && list.start_day === start ? await updateList(list.id, values) : await createList(actor.id, { ...values, items: mergeShopping([], fresh).concat((list?.items || []).filter(i => i.manual && !i.checked)) }));
    } catch { setError("Non sono riuscito a creare la lista. Controlla la connessione e riprova."); }
    setBusy(false);
  };
  const save = async items => {
    const before = list;
    setList({ ...list, items });
    try { setList(await updateList(list.id, { items })); } catch { setList(before); setError("Modifica non salvata. Riprova."); }
  };
  const toggle = id => save(list.items.map(i => (i.id === id ? { ...i, checked: !i.checked } : i)));
  const addManual = e => {
    e.preventDefault();
    const item = manualItem(extra);
    if (!item) return;
    setExtra("");
    save([...list.items, item]);
  };
  const clearChecked = () => save(list.items.filter(i => !i.checked));
  const share = async () => {
    const text = shoppingText(list.items, `Spesa dal ${shortDay(list.start_day)} per ${list.days} giorni`);
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    } catch { /* condivisione annullata */ }
  };

  const head = (
    <div>
      <Link to="/cucina" className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />Cucina</Link>
      <div className="page-head" style={{ marginTop: "0.5rem" }}>
        <span className="eyebrow">{list ? `Dal ${shortDay(list.start_day)} · ${list.days} giorni` : "Dal tuo piano"}</span>
        <h1>Lista della spesa</h1>
      </div>
    </div>
  );
  if (k.loading || list === undefined) return <section className="stack kitchen">{head}<p className="muted">Caricamento…</p></section>;
  if (!k.content) return <section className="stack kitchen">{head}<p className="muted">Serve un piano alimentare attivo.</p></section>;

  const left = list?.items.filter(i => !i.checked).length || 0;
  const setup = (
    <section className="panel stack" aria-label="Per quanti giorni">
      <div className="seg" role="tablist" aria-label="Da quando">
        <button type="button" role="tab" className="seg-btn" aria-selected={!fromTomorrow} onClick={() => setFromTomorrow(false)}>Da oggi</button>
        <button type="button" role="tab" className="seg-btn" aria-selected={fromTomorrow} onClick={() => setFromTomorrow(true)}>Da domani</button>
      </div>
      <div className="kitchen-row">
        <span>Per quanti giorni</span>
        <div className="kitchen-stepper" role="group" aria-label="Giorni">
          <button type="button" className="step-btn" aria-label="Meno" disabled={days <= 1} onClick={() => setDays(days - 1)}><Minus size={18} strokeWidth={1.5} /></button>
          <span className="num">{days}</span>
          <button type="button" className="step-btn" aria-label="Più" disabled={days >= 14} onClick={() => setDays(days + 1)}><Plus size={18} strokeWidth={1.5} /></button>
        </div>
      </div>
      <div>
        <span className="muted">Pasti che fai fuori casa (non li conto)</span>
        <div className="chips">
          {mealNames.map(m => (
            <button key={m} type="button" className={`chip${skip.has(m) ? " on" : ""}`} aria-pressed={skip.has(m)}
              onClick={() => { const s = new Set(skip); s.has(m) ? s.delete(m) : s.add(m); setSkip(s); }}>{m}</button>
          ))}
        </div>
      </div>
      {!readOnly && (
        <button type="button" className="btn" disabled={busy} onClick={generate}>
          <RefreshCw strokeWidth={1.5} aria-hidden="true" />{list ? "Aggiorna la lista" : "Crea la lista"}
        </button>
      )}
      {list && <small className="muted">Aggiornando tengo le spunte e le cose che hai aggiunto tu.</small>}
    </section>
  );

  return (
    <section className="stack kitchen">
      {head}
      {error && <div className="notice error" role="alert">{error}</div>}
      {!list ? setup : (
        <>
          <div className="kitchen-row">
            <span className="num">{left} da prendere</span>
            <div className="kitchen-actions">
              <button type="button" className="btn ghost sm" onClick={share}><Share2 strokeWidth={1.5} aria-hidden="true" />{copied ? "Copiata" : "Condividi"}</button>
            </div>
          </div>
          {AISLES.map(([key, label]) => {
            const items = list.items.filter(i => i.aisle === key);
            if (!items.length) return null;
            return (
              <section key={key} className="kitchen-aisle" aria-label={label}>
                <h2 className="eyebrow">{label}</h2>
                <ul>
                  {items.map(i => {
                    const hint = portionHint(k.content, i.name);
                    return (
                      <li key={i.id} className={i.checked ? "done" : ""}>
                        <label>
                          <input type="checkbox" className="check round" checked={Boolean(i.checked)} disabled={readOnly} onChange={() => toggle(i.id)} />
                          <span className="kitchen-item"><span>{i.name}</span>{hint && i.unit === "porzione" && <small>es. {hint}</small>}</span>
                          <span className="qty num">{i.text}</span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          {!readOnly && (
            <form className="kitchen-add" onSubmit={addManual}>
              <input className="input" placeholder="Aggiungi altro: caffè, detersivo…" value={extra} maxLength={120} onChange={e => setExtra(e.target.value)} aria-label="Aggiungi una voce" />
              <button type="submit" className="btn secondary" disabled={!extra.trim()} aria-label="Aggiungi"><Plus strokeWidth={1.5} aria-hidden="true" /></button>
            </form>
          )}
          {!readOnly && list.items.some(i => i.checked) && (
            <button type="button" className="btn link" onClick={clearChecked}><Trash2 size={16} strokeWidth={1.5} aria-hidden="true" /> Togli le voci spuntate</button>
          )}
          <details className="panel">
            <summary>Rifai la lista per altri giorni</summary>
            {setup}
          </details>
        </>
      )}
    </section>
  );
}
