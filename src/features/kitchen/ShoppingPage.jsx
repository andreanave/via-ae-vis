import { useEffect, useMemo, useState } from "react";
import { Check, ListRestart, Plus, Share2, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, planDays, shortDay } from "../../lib/kitchen/planDays.js";
import { AISLES, manualItem, mergeShopping, portionHint, shoppingText } from "../../lib/kitchen/shopping.js";
import { defaultSelection, mealSlots, selectedPortions, shoppingFromPortions } from "../../lib/kitchen/selection.js";
import { createList, loadLatestList, updateList } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";
import MealPicker, { AvoidNote } from "./MealPicker.jsx";
import Band from "../../ui/Band.jsx";
import KitchenTabs, { KITCHEN_BACK, KITCHEN_TITLE } from "./KitchenTabs.jsx";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";

// Pannello "Nuova lista": periodo, pasti e porzioni, alimenti scelti; la lista segue le scelte.
function ListSetup({ k, list, onCreate, busy }) {
  const [fromTomorrow, setFromTomorrow] = useState(true);
  const [days, setDays] = useState(7);
  const [supps, setSupps] = useState(true);
  const start = fromTomorrow ? addDays(k.today, 1) : k.today;
  const slots = useMemo(() => mealSlots(k.content, start, days), [k.content, start, days]);
  const [selection, setSelection] = useState(null);
  useEffect(() => {
    setSelection(prev => {
      const base = defaultSelection(slots, null, k.habits, k.avoid);
      if (!prev) return base;
      return Object.fromEntries(slots.map(s => [s.key, prev[s.key] ? { ...prev[s.key], count: prev[s.key].count === 0 ? 0 : s.days.length, off: (prev[s.key].off || []).filter(d => s.days.includes(d)) } : base[s.key]]));
    });
  }, [slots]);
  if (!selection) return null;
  const portions = selectedPortions(slots, selection, k.avoid);
  const create = () => {
    const supplements = supps ? planDays(k.content, start, days).flatMap(d => d.supplements) : [];
    onCreate({ start, days, items: shoppingFromPortions(portions, supplements),
      skip: slots.filter(s => !selection[s.key].count).map(s => s.name) });
  };
  return (
    <div className="stack">
      <div className="ios-group">
        <div className="ios-row">
          <span className="ios-label">Da</span>
          <div className="seg sm" role="tablist" aria-label="Da quando">
            <button type="button" role="tab" className="seg-btn" aria-selected={!fromTomorrow} onClick={() => setFromTomorrow(false)}>Oggi</button>
            <button type="button" role="tab" className="seg-btn" aria-selected={fromTomorrow} onClick={() => setFromTomorrow(true)}>Domani</button>
          </div>
        </div>
        <div className="ios-row">
          <span className="ios-label">Giorni<small>{shortDay(start)} – {shortDay(addDays(start, days - 1))}</small></span>
          <Stepper value={days} onChange={v => setDays(v || 1)} min={1} max={14} label="Giorni" />
        </div>
        <label className="ios-row">
          <span className="ios-label">Integratori</span>
          <input type="checkbox" className="ios-switch" checked={supps} onChange={e => setSupps(e.target.checked)} />
        </label>
      </div>
      <MealPicker compact title="Pasti da comprare" note={<AvoidNote k={k} />} content={k.content} start={start} days={days} slots={slots} selection={selection} onChange={setSelection} avoid={k.avoid} habits={k.habits} />
      <button type="button" className="btn lg" disabled={busy || !portions.length} onClick={create}>
        {list ? "Rifai la lista" : "Crea la lista"} · {portions.length} {portions.length === 1 ? "pasto" : "pasti"}
      </button>
      {list && <small className="muted">Tengo le spunte e le cose che hai aggiunto tu.</small>}
    </div>
  );
}

// Lista della spesa per reparto, da spuntare al supermercato.
export default function ShoppingPage() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const [list, setList] = useState(undefined);
  const [setupOpen, setSetupOpen] = useState(false);
  const [extra, setExtra] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => { loadLatestList(actor.id).then(setList).catch(() => setList(null)); }, [actor.id]);
  const readOnly = actor.assisting;

  const create = async ({ start, days, items: fresh, skip }) => {
    setBusy(true); setError("");
    try {
      // Rifacendo la lista tengo le spunte e le voci aggiunte a mano.
      const values = { start_day: start, days, skip_meals: skip, items: mergeShopping(list?.items || [], fresh) };
      setList(list ? await updateList(list.id, values) : await createList(actor.id, values));
      setSetupOpen(false);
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
  const share = async () => {
    const text = shoppingText(list.items, `Spesa dal ${shortDay(list.start_day)} per ${list.days} giorni`);
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2500); }
    } catch { /* condivisione annullata */ }
  };

  const left = list?.items.filter(i => !i.checked).length || 0;
  const total = list?.items.length || 0;
  const head = (
    <Band back={KITCHEN_BACK} eyebrow={list ? `Spesa dal ${shortDay(list.start_day)} · ${list.days} giorni` : "Spesa dal tuo piano"} title={KITCHEN_TITLE}
      actions={list && !readOnly && <Menu label="Azioni sulla lista" buttonClass="icon-btn on-band" items={[
        { label: copied ? "Copiata" : "Condividi", icon: Share2, onSelect: share },
        { label: "Nuova lista", icon: ListRestart, onSelect: () => setSetupOpen(true) },
        ...(list.items.some(i => i.checked) ? [{ label: "Togli le voci spuntate", icon: Trash2, onSelect: () => save(list.items.filter(i => !i.checked)) }] : []),
      ]} />}><KitchenTabs current="spesa" /></Band>
  );
  if (k.loading || list === undefined) return <section className="hf-page hf-flow kitchen">{head}<p className="muted">Caricamento…</p></section>;
  if (!k.content) return <section className="hf-page hf-flow kitchen">{head}<p className="muted">Serve un piano alimentare attivo.</p></section>;

  return (
    <section className="hf-page hf-flow kitchen shopping">
      {head}
      {error && <div className="notice error" role="alert">{error}</div>}
      {!list ? <ListSetup k={k} list={null} onCreate={create} busy={busy} /> : (
        <>
          <div className="shop-progress">
            <span className="num"><strong>{total - left}</strong> di {total} presi</span>
            <span className="stat-bar" aria-hidden="true"><span style={{ width: `${total ? ((total - left) / total) * 100 : 0}%` }} /></span>
          </div>
          {AISLES.map(([key, label]) => {
            const all = list.items.filter(i => i.aisle === key);
            if (!all.length) return null;
            // Al supermercato la lista deve accorciarsi: quello che hai già preso scende in fondo al reparto.
            const items = [...all.filter(i => !i.checked), ...all.filter(i => i.checked)];
            const done = all.length - all.filter(i => !i.checked).length;
            return (
              <section key={key} aria-label={label} className={`shop-aisle${done === all.length ? " all-done" : ""}`}>
                <h3 className="ios-header">{label}<span className="num">{done} di {all.length}</span></h3>
                <div className="ios-group">
                  {items.map(i => {
                    const hint = portionHint(k.content, i.name);
                    return (
                      <button key={i.id} type="button" className={`ios-row shop-row${i.checked ? " done" : ""}`} disabled={readOnly} aria-pressed={Boolean(i.checked)} onClick={() => toggle(i.id)}>
                        <span className={`ios-tick${i.checked ? " on" : ""}`} aria-hidden="true">{i.checked && <Check size={14} strokeWidth={3} />}</span>
                        <span className="ios-label">{i.name}{hint && i.unit === "porzione" && <small>es. {hint}</small>}</span>
                        <span className="ios-value num">{i.text}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
          {!readOnly && (
            <form className="ios-group shop-add" onSubmit={addManual}>
              <label className="ios-row">
                <Plus size={18} strokeWidth={2} aria-hidden="true" />
                <input className="ios-input" placeholder="Aggiungi altro: caffè, detersivo…" value={extra} maxLength={120} onChange={e => setExtra(e.target.value)} aria-label="Aggiungi una voce" />
                {extra.trim() && <button type="submit" className="btn sm">Aggiungi</button>}
              </label>
            </form>
          )}
        </>
      )}
      <Sheet open={setupOpen} onClose={() => setSetupOpen(false)} title="Nuova lista">
        {setupOpen && <ListSetup k={k} list={list} onCreate={create} busy={busy} />}
      </Sheet>
    </section>
  );
}
