import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, ChevronLeft, Minus, Plus, Snowflake } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { formatQty } from "../../lib/fiber/planDay.js";
import { addDays, shortDay, weekdayName } from "../../lib/kitchen/planDays.js";
import { buildPrep, cookableMeals, itemFactor, portionCooked, prepStatus } from "../../lib/kitchen/mealPrep.js";
import { cookedFromRaw, formatFactor, learnYield, METHODS } from "../../lib/kitchen/yields.js";
import { createPrep, deletePrep, loadPrep, saveYield, updatePrep } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";

const fmt = g => Number(g).toLocaleString("it-IT");

function Stepper({ value, min, max, onChange, label }) {
  return (
    <div className="kitchen-stepper" role="group" aria-label={label}>
      <button type="button" className="step-btn" aria-label="Meno" disabled={value <= min} onClick={() => onChange(value - 1)}><Minus size={18} strokeWidth={1.5} /></button>
      <span className="num">{value}</span>
      <button type="button" className="step-btn" aria-label="Più" disabled={value >= max} onClick={() => onChange(value + 1)}><Plus size={18} strokeWidth={1.5} /></button>
    </div>
  );
}

// Una pentola: alimento, porzioni, crudo da pesare, cotto atteso o pesato.
function BatchCard({ item, onMethod, onWeigh, busy, editable }) {
  const [cooked, setCooked] = useState(item.cookedTotal ? String(item.cookedTotal) : "");
  const expected = cookedFromRaw(item.rawTotal, item.factor);
  const n = item.portions.length;
  return (
    <article className="panel kitchen-batch">
      <div className="kitchen-batch-head">
        <strong>{item.name}</strong>
        <span className="badge">{n} {n === 1 ? "porzione" : "porzioni"}</span>
      </div>
      <div className="kitchen-batch-nums">
        <div><span className="num-lg num">{fmt(item.rawTotal)} g</span><small>da pesare crudi</small></div>
        <div><span className="num-lg num">{item.cookedTotal ? fmt(item.cookedTotal) : `~${fmt(expected)}`} g</span>
          <small>{item.cookedTotal ? `cotti, pesati da te · ${formatFactor(itemFactor(item))}` : `cotti attesi · ${formatFactor(item.factor)}${item.source === "tua" ? " (tua resa)" : ""}`}</small></div>
      </div>
      {onMethod && item.methods?.length > 1 && (
        <div className="seg" role="tablist" aria-label={`Cottura di ${item.name}`}>
          {item.methods.map(m => (
            <button key={m} type="button" role="tab" className="seg-btn" aria-selected={m === item.method} onClick={() => onMethod(item, m)}>{METHODS[m]}</button>
          ))}
        </div>
      )}
      {!onMethod && item.methods?.length > 1 && <small className="muted">{METHODS[item.method]}</small>}
      {editable && (
        <form className="kitchen-weigh" onSubmit={e => { e.preventDefault(); onWeigh(item, Number(cooked.replace(",", "."))); }}>
          <label htmlFor={`cotto-${item.key}`}>Peso cotto totale</label>
          <div className="kitchen-weigh-row">
            <input id={`cotto-${item.key}`} className="input num" inputMode="decimal" placeholder={String(expected)}
              value={cooked} onChange={e => setCooked(e.target.value.replace(/[^\d,.]/g, ""))} />
            <span className="muted">g</span>
            <button type="submit" className="btn secondary" disabled={busy || !(Number(cooked.replace(",", ".")) > 0)}>Salva</button>
          </div>
        </form>
      )}
      {!editable && <ul className="kitchen-portions">
        {item.portions.map((p, i) => (
          <li key={`${p.day}${p.mealKey}${i}`}>
            <span>{shortDay(p.day)} · {p.mealName}</span>
            <span className="qty num">{p.raw} g → {portionCooked(item, p)} g</span>
          </li>
        ))}
      </ul>}
    </article>
  );
}

// Nuovo meal prep: giorni, pasti, cosa cuocere e quanto pesa ogni porzione.
function NewPrep({ k, actor }) {
  const navigate = useNavigate();
  const meals = useMemo(() => cookableMeals(k.content), [k.content]);
  const [fromTomorrow, setFromTomorrow] = useState(new Date().getHours() >= 15);
  const [days, setDays] = useState(3);
  const [chosen, setChosen] = useState(() => new Set(meals.filter(m => m.cook).map(m => m.name)));
  const [methods, setMethods] = useState({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const start = fromTomorrow ? addDays(k.today, 1) : k.today;
  const prep = useMemo(() => buildPrep({ content: k.content, start, days, meals: [...chosen], habits: k.habits, personal: k.yields, methods }),
    [k.content, start, days, chosen, k.habits, k.yields, methods]);
  const toggle = name => { const s = new Set(chosen); s.has(name) ? s.delete(name) : s.add(name); setChosen(s); };
  const end = addDays(start, days - 1);

  const save = async () => {
    setBusy(true); setError("");
    try {
      const title = `${weekdayName(start)[0].toUpperCase()}${weekdayName(start).slice(1)} → ${weekdayName(end)}`;
      const items = prep.items.map(({ methods: _m, source: _s, ...rest }) => rest);
      const saved = await createPrep(actor.id, { title, start_day: start, days, cooked_on: k.today, meals: [...chosen], items });
      navigate(`/cucina/prep/${saved.id}`, { replace: true });
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); setBusy(false); }
  };

  return (
    <>
      <div className="page-head">
        <span className="eyebrow">Meal prep</span>
        <h1>Cucina per più giorni</h1>
      </div>
      <section className="panel stack" aria-label="Periodo">
        <div className="seg" role="tablist" aria-label="Da quando">
          <button type="button" role="tab" className="seg-btn" aria-selected={!fromTomorrow} onClick={() => setFromTomorrow(false)}>Da oggi</button>
          <button type="button" role="tab" className="seg-btn" aria-selected={fromTomorrow} onClick={() => setFromTomorrow(true)}>Da domani</button>
        </div>
        <div className="kitchen-row">
          <span>Per quanti giorni<small className="muted">{shortDay(start)} – {shortDay(end)}</small></span>
          <Stepper value={days} min={1} max={5} onChange={setDays} label="Giorni" />
        </div>
        <div>
          <span className="muted">Quali pasti</span>
          <div className="chips">
            {meals.map(m => (
              <button key={m.name} type="button" className={`chip${chosen.has(m.name) ? " on" : ""}`} aria-pressed={chosen.has(m.name)} onClick={() => toggle(m.name)}>{m.name}</button>
            ))}
          </div>
        </div>
        {days > 3 && <p className="hint">Oltre i 3 giorni carne e cereali cotti è meglio congelarli: te lo segno sulle porzioni.</p>}
      </section>

      {prep.items.length === 0 ? <p className="muted">In questi pasti non c'è niente da cuocere.</p> : (
        <>
          <p className="meal-hint">Uso gli alimenti che scegli più spesso nel diario. Pesa i crudi indicati, cuoci, poi pesa il cotto: ti dico quanto mettere in ogni contenitore.</p>
          {prep.items.map(item => (
            <BatchCard key={item.key} item={item} onMethod={(it, m) => setMethods({ ...methods, [it.foodKey]: m })} />
          ))}
        </>
      )}
      {prep.extras.length > 0 && (
        <section className="panel">
          <h2 className="panel-title">Da aggiungere al momento</h2>
          <ul className="plan-meal-foods">
            {prep.extras.map(e => <li key={`${e.name}${e.unit}`}><span>{e.name}</span><span className="qty">{formatQty({ qty: Math.round(e.qty * 10) / 10, unit: e.unit, size: e.size })}</span></li>)}
          </ul>
        </section>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {!actor.assisting && prep.items.length > 0 && (
        <div className="sticky-actions">
          <button type="button" className="btn lg" style={{ flex: 1 }} disabled={busy} onClick={save}>Inizio a cucinare</button>
        </div>
      )}
    </>
  );
}

// Meal prep salvato: pesate, contenitori, porzioni mangiate e da congelare.
function SavedPrep({ id, k, actor }) {
  const navigate = useNavigate();
  const [prep, setPrep] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { loadPrep(id).then(setPrep).catch(() => setPrep(null)); }, [id]);
  if (prep === undefined) return <p className="muted">Caricamento…</p>;
  if (!prep) return <p className="muted">Questo meal prep non c'è più.</p>;
  const status = prepStatus(prep, k.logs, k.today);
  const editable = !actor.assisting && prep.athlete_id === actor.id;

  const weigh = async (item, cooked) => {
    setBusy(true); setError("");
    try {
      const items = prep.items.map(i => (i.key === item.key ? { ...i, cookedTotal: cooked } : i));
      setPrep(await updatePrep(prep.id, { items }));
      const prev = k.yields.find(y => y.food_key === item.foodKey && y.method === item.method);
      const learned = learnYield(prev, item.rawTotal, cooked);
      if (learned) {
        const row = await saveYield(actor.id, { food_key: item.foodKey, method: item.method, ...learned });
        k.setYields([...k.yields.filter(y => !(y.food_key === row.food_key && y.method === row.method)), row]);
      }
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
      <div className="page-head">
        <span className="eyebrow">Meal prep · cucinato {shortDay(prep.cooked_on)}</span>
        <h1>{prep.title}</h1>
      </div>
      <div className="day-macros">
        <div><span className="num">{status.left}</span><small>rimaste</small></div>
        <div><span className="num">{status.total - status.left}</span><small>mangiate</small></div>
        <div><span className="num">{prep.items.length}</span><small>alimenti</small></div>
        <div><span className="num">{status.freeze.length}</span><small>da congelare</small></div>
      </div>
      {error && <div className="notice error" role="alert">{error}</div>}

      <section className="panel" aria-label="Contenitori">
        <h2 className="panel-title">Contenitori</h2>
        <ul className="kitchen-boxes">
          {status.meals.map(m => (
            <li key={`${m.day}${m.mealKey}`} className={m.eaten || m.past ? "done" : ""}>
              <div className="kitchen-box-head">
                <strong>{shortDay(m.day)} · {m.mealName}</strong>
                {m.eaten && <span className="badge"><Check size={12} strokeWidth={2} aria-hidden="true" /> mangiato</span>}
                {!m.eaten && m.freeze && <span className="badge warn"><Snowflake size={12} strokeWidth={1.5} aria-hidden="true" /> congela</span>}
              </div>
              <ul className="plan-meal-foods">
                {m.foods.map(f => <li key={f.name}><span>{f.name}</span><span className="qty">{f.cooked} g cotto</span></li>)}
              </ul>
            </li>
          ))}
        </ul>
        {status.freeze.length > 0 && <p className="hint">Congela subito i contenitori segnati: tirali fuori dal freezer la sera prima, te lo ricordo in "Stasera per domani".</p>}
      </section>

      <h2 className="eyebrow" style={{ margin: "0.5rem 0 0" }}>Pentole e pesate</h2>
      {editable && <p className="muted kitchen-hint">Pesa tutto il cotto scolato, senza pentola: ogni porzione si ricalcola e l'app ricorda la tua resa.</p>}
      {prep.items.map(item => <BatchCard key={item.key} item={item} editable={editable} busy={busy} onWeigh={weigh} />)}

      {editable && (
        <div className="kitchen-actions">
          <button type="button" className="btn ghost" disabled={busy} onClick={archive}>Ho finito le porzioni</button>
          <button type="button" className="btn link danger" disabled={busy} onClick={remove}>Elimina</button>
        </div>
      )}
    </>
  );
}

export default function PrepPage() {
  const { id } = useParams();
  const actor = useActor();
  const k = useKitchen(actor.id);
  return (
    <section className="stack kitchen">
      <Link to="/cucina" className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />Cucina</Link>
      {k.loading ? <p className="muted">Caricamento…</p>
        : !k.content ? <p className="muted">Serve un piano alimentare attivo.</p>
          : id ? <SavedPrep id={id} k={k} actor={actor} /> : <NewPrep k={k} actor={actor} />}
    </section>
  );
}
