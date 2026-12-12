import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Archive, Check, ChevronDown, CookingPot, Scale, Snowflake, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { formatQty } from "../../lib/fiber/planDay.js";
import { addDays, shortDay, weekdayName } from "../../lib/kitchen/planDays.js";
import { portionCooked, prepStatus } from "../../lib/kitchen/mealPrep.js";
import { cookableMeals } from "../../lib/kitchen/mealPrep.js";
import { defaultSelection, mealSlots, prepFromPortions, selectedPortions } from "../../lib/kitchen/selection.js";
import { createPrep, deletePrep, loadPrep, saveCookingLog, updatePrep } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";
import MealPicker, { AvoidNote } from "./MealPicker.jsx";
import Band from "../../ui/Band.jsx";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import "../../styles/orari-prep-1012.css";

const fmt = g => Number(g).toLocaleString("it-IT");
const cap = s => s[0].toUpperCase() + s.slice(1);

// Nuovo meal prep: periodo, pasti e porzioni, alimenti dal menu a tendina; poi il riepilogo di cosa cuocere.
function NewPrep({ k, actor }) {
  const navigate = useNavigate();
  const [fromTomorrow, setFromTomorrow] = useState(new Date().getHours() >= 15);
  const [days, setDays] = useState(3);
  const start = fromTomorrow ? addDays(k.today, 1) : k.today;
  const slots = useMemo(() => mealSlots(k.content, start, days), [k.content, start, days]);
  const cookable = useMemo(() => cookableMeals(k.content).filter(m => m.cook).map(m => m.name), [k.content]);
  const [selection, setSelection] = useState(null);
  // Cambiando periodo si riparte dalla proposta, tenendo le scelte già fatte sugli stessi pasti.
  useEffect(() => {
    setSelection(prev => {
      const base = defaultSelection(slots, cookable.filter(n => /pranzo|cena/i.test(n)).length ? cookable.filter(n => /pranzo|cena/i.test(n)) : cookable, k.habits, k.avoid);
      if (!prev) return base;
      return Object.fromEntries(slots.map(s => [s.key, prev[s.key] ? { ...prev[s.key], count: prev[s.key].count === 0 ? 0 : s.days.length, off: (prev[s.key].off || []).filter(d => s.days.includes(d)) } : base[s.key]]));
    });
  }, [slots, cookable]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const portions = useMemo(() => (selection ? selectedPortions(slots, selection, k.avoid) : []), [slots, selection, k.avoid]);
  const prep = useMemo(() => prepFromPortions(portions), [portions]);
  const end = addDays(start, days - 1);

  const save = async () => {
    setBusy(true); setError("");
    try {
      const title = `${cap(weekdayName(start))} → ${weekdayName(end)}`;
      const meals = [...new Set(portions.map(p => p.mealName))];
      const saved = await createPrep(actor.id, { title, start_day: start, days, cooked_on: k.today, meals, items: prep.items });
      navigate(`/cucina/prep/${saved.id}`, { replace: true });
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); setBusy(false); }
  };
  if (!selection) return null;

  return (
    <>
      <Band back={{ to: "/cucina", label: "Meal prep" }} eyebrow="Meal prep" title="Cucina per più giorni" />
      <div className="ios-group">
        <div className="ios-row">
          <span className="ios-label">Da</span>
          <div className="seg sm" role="tablist" aria-label="Da quando">
            <button type="button" role="tab" className="seg-btn" aria-selected={!fromTomorrow} onClick={() => setFromTomorrow(false)}>Oggi</button>
            <button type="button" role="tab" className="seg-btn" aria-selected={fromTomorrow} onClick={() => setFromTomorrow(true)}>Domani</button>
          </div>
        </div>
        <div className="ios-row">
          <span className="ios-label">Giorni<small>{shortDay(start)} – {shortDay(end)}</small></span>
          <Stepper value={days} onChange={v => setDays(v || 1)} min={1} max={7} label="Giorni" />
        </div>
      </div>

      <MealPicker title="Cosa prepari" note={<AvoidNote k={k} />} content={k.content} start={start} days={days} slots={slots} selection={selection} onChange={setSelection} avoid={k.avoid} habits={k.habits} />
      {days > 3 && <p className="hint">Oltre i 3 giorni carne e cereali cotti è meglio congelarli: te lo segno sui contenitori.</p>}

      {prep.items.length > 0 && (
        <>
          <h3 className="ios-header">Da cuocere in tutto</h3>
          <div className="ios-group">
            {prep.items.map(item => (
              <div key={item.key} className="ios-row">
                <span className="ios-label"><strong>{item.name}</strong><small>{item.portions.length === 1 ? "per 1 pasto" : `per ${item.portions.length} pasti`}</small></span>
                <span className="ios-value num">{fmt(item.rawTotal)} g crudi</span>
              </div>
            ))}
          </div>
        </>
      )}
      {prep.extras.length > 0 && (
        <details className="ios-details">
          <summary>Da aggiungere al momento · {prep.extras.length}<ChevronDown size={16} strokeWidth={2} aria-hidden="true" /></summary>
          <div className="ios-group">
            {prep.extras.map(e => (
              <div key={`${e.name}${e.unit}`} className="ios-row"><span className="ios-label">{e.name}</span>
                <span className="ios-value num">{formatQty({ qty: Math.round(e.qty * 10) / 10, unit: e.unit, size: e.size })}</span></div>
            ))}
          </div>
        </details>
      )}
      {portions.length > 0 && prep.items.length === 0 && <p className="muted">In questi pasti non c'è niente da cuocere.</p>}
      {error && <div className="notice error" role="alert">{error}</div>}
      {!actor.assisting && (
        <div className="sticky-actions mp-cta">
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy || !prep.items.length} onClick={save}>
            Inizio a cucinare{portions.length ? ` · ${portions.length} ${portions.length === 1 ? "contenitore" : "contenitori"}` : ""}
          </button>
        </div>
      )}
    </>
  );
}

// Meal prep salvato: pentole da pesare a cotto, contenitori, porzioni mangiate e da congelare.
function SavedPrep({ id, k, actor }) {
  const navigate = useNavigate();
  const [prep, setPrep] = useState(undefined);
  const [weigh, setWeigh] = useState(null);
  const [cooked, setCooked] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { loadPrep(id).then(setPrep).catch(() => setPrep(null)); }, [id]);
  if (prep === undefined) return <p className="muted">Caricamento…</p>;
  if (!prep) return <p className="muted">Questo meal prep non c'è più.</p>;
  const status = prepStatus(prep, k.logs, k.today);
  const editable = !actor.assisting && prep.athlete_id === actor.id;

  const saveWeigh = async e => {
    e.preventDefault();
    const value = Number(cooked.replace(",", "."));
    if (!(value > 0)) return;
    setBusy(true); setError("");
    try {
      const items = prep.items.map(i => (i.key === weigh.key ? { ...i, cookedTotal: value } : i));
      setPrep(await updatePrep(prep.id, { items }));
      // La pesata finisce anche nel diario crudo e cotto.
      await saveCookingLog(actor.id, { food_name: weigh.name, raw_g: weigh.rawTotal, cooked_g: value, cooked_on: prep.cooked_on,
        portions: weigh.portions.length, method: null, notes: `Meal prep ${prep.title}` }).catch(() => null);
      setWeigh(null);
    } catch { setError("Non sono riuscito a salvare la pesata."); }
    setBusy(false);
  };
  const archive = async () => {
    setBusy(true);
    try { await updatePrep(prep.id, { status: "archived" }); navigate("/cucina"); } catch { setError("Non sono riuscito a chiudere il meal prep."); setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await deletePrep(prep.id); navigate("/cucina"); } catch { setError("Non sono riuscito a eliminarlo."); setBusy(false); }
  };

  return (
    <>
      <Band back={{ to: "/cucina", label: "Meal prep" }} eyebrow={`Meal prep · cucinato ${shortDay(prep.cooked_on)}`} title={prep.title}
        actions={editable && <Menu label="Azioni sul meal prep" buttonClass="icon-btn on-band" items={[
          { label: "Ho finito le porzioni", icon: Archive, onSelect: archive },
          "-",
          { label: "Elimina", icon: Trash2, danger: true, onSelect: remove },
        ]} />} />
      <div className="day-macros">
        <div><span className="num">{status.left}</span><small>rimaste</small></div>
        <div><span className="num">{status.total - status.left}</span><small>mangiate</small></div>
        <div><span className="num">{status.freeze.length}</span><small>da congelare</small></div>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}

      <h3 className="ios-header">Pentole</h3>
      <div className="ios-group">
        {prep.items.map(item => (
          <button key={item.key} type="button" className="ios-row" disabled={!editable} onClick={() => { setWeigh(item); setCooked(item.cookedTotal ? String(item.cookedTotal) : ""); }}>
            <span className="row-icon" aria-hidden="true"><CookingPot size={18} strokeWidth={1.5} /></span>
            <span className="ios-label"><strong>{item.name}</strong>
              <small className="num">{fmt(item.rawTotal)} g crudi · {item.portions.length} {item.portions.length === 1 ? "porzione" : "porzioni"}</small></span>
            {item.cookedTotal
              ? <span className="ios-value num">{fmt(item.cookedTotal)} g cotti</span>
              : editable && <span className="mp-edit"><Scale size={14} strokeWidth={2} aria-hidden="true" />Pesa il cotto</span>}
          </button>
        ))}
      </div>
      {editable && prep.items.some(i => !i.cookedTotal) && <p className="muted hint">Dopo la cottura pesa tutto il cotto scolato, senza pentola: divido il peso tra i contenitori.</p>}

      <h3 className="ios-header">Contenitori</h3>
      <ul className="ios-group boxes">
        {status.meals.map(m => (
          <li key={`${m.day}${m.mealKey}`} className={`box-row${m.eaten || m.past ? " done" : ""}`}>
            <div className="box-head">
              <strong>{cap(shortDay(m.day))} · {m.mealName}</strong>
              {m.eaten && <span className="badge"><Check size={12} strokeWidth={2} aria-hidden="true" /> mangiato</span>}
              {!m.eaten && m.freeze && <span className="badge warn"><Snowflake size={12} strokeWidth={1.5} aria-hidden="true" /> congela</span>}
            </div>
            <small className="num">{m.foods.map(f => (f.cooked ? `${f.name} ${f.cooked} g cotto` : `${f.name} ${f.raw} g crudo`)).join(" · ")}</small>
          </li>
        ))}
      </ul>
      {status.freeze.length > 0 && <p className="hint">Congela subito i contenitori segnati: tirali fuori la sera prima, la sera prima te lo ricordo nella Home, tra le cose da fare.</p>}

      <Sheet open={Boolean(weigh)} onClose={() => setWeigh(null)} title={weigh ? `Peso cotto · ${weigh.name}` : ""}>
        {weigh && (
          <form className="stack" onSubmit={saveWeigh}>
            <div className="ios-group">
              <div className="ios-row"><span className="ios-label">Crudo messo in pentola</span><span className="ios-value num">{fmt(weigh.rawTotal)} g</span></div>
              <label className="ios-row"><span className="ios-label">Cotto, pesato</span>
                <input className="ios-input num" inputMode="decimal" autoFocus placeholder="0" value={cooked} onChange={e => setCooked(e.target.value.replace(/[^\d,.]/g, ""))} />
                <span className="ios-value">g</span></label>
            </div>
            {Number(cooked.replace(",", ".")) > 0 && (
              <div className="ios-group">
                {weigh.portions.map((p, i) => (
                  <div key={`${p.day}${p.mealKey}${i}`} className="ios-row"><span className="ios-label">{cap(shortDay(p.day))} · {p.mealName}</span>
                    <span className="ios-value num">{portionCooked({ ...weigh, cookedTotal: Number(cooked.replace(",", ".")) }, p)} g</span></div>
                ))}
              </div>
            )}
            <p className="muted hint" style={{ margin: 0 }}>La pesata resta anche nel tuo diario crudo e cotto.</p>
            <button type="submit" className="btn lg" disabled={busy || !(Number(cooked.replace(",", ".")) > 0)}>Salva</button>
          </form>
        )}
      </Sheet>
    </>
  );
}

export default function PrepPage() {
  const { id } = useParams();
  const actor = useActor();
  const k = useKitchen(actor.id);
  return (
    <section className="hf-page hf-flow kitchen">
      {k.loading ? <><Band back={{ to: "/cucina", label: "Meal prep" }} eyebrow="Meal prep" title="Meal prep" /><p className="muted">Caricamento…</p></>
        : !k.content ? <><Band back={{ to: "/cucina", label: "Meal prep" }} eyebrow="Meal prep" title="Meal prep" /><p className="muted">Serve un piano alimentare attivo.</p></>
          : id ? <SavedPrep id={id} k={k} actor={actor} /> : <NewPrep k={k} actor={actor} />}
    </section>
  );
}
