// Ricalibrazione del pasto dopo una sostituzione e pasto composto sul target del piano (Nave 7/12).
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Lock, Scale, Trash2, Unlock } from "lucide-react";
import { searchFoods } from "../../lib/foodApi.js";
import { per100Of, reference, referenceOrEqual } from "../../lib/foodReference.js";
import { ROLE_LABEL, slotRole } from "../../lib/foodRules.js";
import { sourceLabel } from "../../lib/foodSources.js";
import { composedOf, dropCompensation, isAdded, isCompensation, sameFood, swapsOf } from "../../lib/dayPlan.js";
import { mealFoods } from "../../lib/dayVariations.js";
import { compensate, composeMeal, extrasFor } from "../../lib/mealRecalc.js";
import { componentGrams, macroDelta, noSwap } from "../../lib/substitution.js";
import { freeTextGroup, groupTitle } from "../../lib/mealChecklist.js";
import NumberField from "../../ui/NumberField.jsx";

const fmt = v => (Math.abs(v) < 10 ? (Math.round(v * 10) / 10).toLocaleString("it-IT") : Math.round(v).toLocaleString("it-IT"));
const signed = v => { const r = Math.abs(v) < 10 ? Math.round(v * 10) / 10 : Math.round(v); return r === 0 ? "0" : `${r > 0 ? "+" : "−"}${fmt(Math.abs(r))}`; };
const LABELS = [["carbs_g", "Carboidrati", "g"], ["protein_g", "Proteine", "g"], ["fat_g", "Grassi", "g"], ["kcal", "Calorie", ""]];

// Quanto le sostituzioni del pasto lo hanno spostato rispetto al piano (ricalibrazioni comprese).
export function swapsDelta(swaps) {
  const out = { carbs_g: 0, protein_g: 0, fat_g: 0, kcal: 0 };
  for (const sw of swaps) {
    const d = macroDelta(sw.replaces.per100, sw.replaces.grams, sw.per100, sw.grams);
    for (const k of Object.keys(out)) out[k] += d[k] ?? 0;
  }
  return out;
}

const keyed = change => (change.extra ? `${change.name} ${change.to} g in più` : `${change.name} ${change.from} → ${change.to} g`);
export const waysText = way => way.changes.map(keyed).join(", ");

/**
 * Come riportare in pari il pasto dopo una sostituzione (Nave 7/12 e 25/12): ritoccando gli ingredienti del piano o
 * aggiungendo un alimento che porta quello che manca. diet: esclusioni dell'atleta, undefined finché non si conoscono
 * (nel dubbio non si aggiunge niente); allowExtras: il coach lascia scegliere alimenti fuori dal piano.
 */
export function useCompensation(meal, choices, { diet, allowExtras = true, active = true } = {}) {
  const [refs, setRefs] = useState([]);
  const plain = useMemo(() => dropCompensation(choices), [choices]);
  // Ingredienti che si possono ritoccare: in grammi, come da piano, non frutta o verdura a porzione.
  const foods = useMemo(() => (active && meal ? mealFoods(meal, plain).filter(f => !f.sw && componentGrams(f.component) !== null && !/^(Frutta|Verdura)$/.test(f.title)) : []), [active, meal, plain]);
  const wanted = foods.map(f => `${f.key}:${f.name}:${f.grams}`).join("|");
  useEffect(() => {
    let on = true;
    Promise.all(foods.map(f => referenceOrEqual(f.name, f.grams, f.equals).catch(() => null).then(ref => ref && {
      key: f.key, name: f.name, grams: f.grams, per100: ref.per100, role: slotRole({ groupTitle: f.title, name: f.name, per100: ref.per100 }), ref, food: f,
    }))).then(list => on && setRefs(list.filter(Boolean)));
    return () => { on = false; };
  }, [wanted]); // eslint-disable-line react-hooks/exhaustive-deps

  return useMemo(() => {
    const real = active && meal && !composedOf(choices) ? swapsEntries(meal, plain) : [];
    const names = active && meal ? mealFoods(meal, plain).map(f => (f.sw && !f.sw.skipped ? f.sw.name : f.name)) : [];
    const ways = (delta, without = null, name = "") => compensate(delta, refs.filter(r => r.key !== without && r.food.key.split("~")[0] !== without),
      allowExtras && diet !== undefined ? extrasFor({ mealName: meal?.name, names: [...names, name], avoid: diet }) : []);
    const delta = swapsDelta(real.map(([, sw]) => sw));
    const applied = Object.values(choices || {}).map(v => (v && typeof v === "object" ? v.custom : null)).filter(isCompensation);
    return {
      delta, applied, ways: real.length && !applied.length ? ways(delta) : [],
      // Un alimento ancora da scegliere al posto di quello in key: come si pareggia il pasto, tenendo conto degli altri cambi.
      waysFor: (key, d, name) => {
        const others = swapsDelta(real.filter(([k]) => k !== key).map(([, sw]) => sw));
        return ways(Object.fromEntries(Object.keys(others).map(k => [k, others[k] + (d[k] ?? 0)])), key, name);
      },
      entries: way => way.changes.map(ch => {
        if (ch.extra) return [ch.key, { custom: { foodId: null, versionId: null, source: null, name: ch.name, grams: ch.to, unit: "g", by: "aggiunta",
          per100: ch.extra.per100, replaces: { name: "", grams: 0, per100: ch.extra.per100 } } }];
        const r = refs.find(x => x.key === ch.key);
        return [ch.key, { custom: { foodId: r.ref.food.id, versionId: r.ref.food.version_id || null, source: r.ref.food.source || null, name: r.name, grams: ch.to, unit: "g", by: "ricalibra",
          per100: r.per100, replaces: { name: r.name, grams: ch.from, per100: r.per100, refName: r.ref.food.name }, optionKey: r.food.optionKey, first: r.food.first,
          ...(r.food.part === undefined ? {} : { part: r.food.part }) } }];
      }),
    };
  }, [active, meal, choices, plain, refs, diet, allowExtras]);
}
// Le sostituzioni vere del pasto con la loro chiave: gli alimenti tolti o ridotti apposta non si compensano.
const swapsEntries = (meal, choices) => {
  const valid = new Set(swapsOf(meal, choices));
  return Object.entries(choices || {}).map(([k, v]) => [k, v && typeof v === "object" ? v.custom : null])
    .filter(([, sw]) => valid.has(sw) && !sw.skipped && !sameFood(sw));
};

const listed = d => LABELS.filter(([k]) => Math.abs(d[k]) >= (k === "kcal" ? 10 : 1)).map(([k, l, u]) => `${signed(d[k])}${u ? ` ${u}` : ""} ${l.toLowerCase()}`);

/**
 * Proposta "Ricalibra il pasto": compare dopo una sostituzione che sposta i valori, con uno o più modi per riportarli
 * in pari. Dopo «Applica» resta il riepilogo, con la possibilità di annullare.
 */
export function RecalibrateCard({ comp, disabled, onApply, onUndo }) {
  const [picked, setPicked] = useState(0);
  const [dismissed, setDismissed] = useState("");
  const box = useRef(null);
  const { ways, delta, applied } = comp;
  const id = JSON.stringify(delta);
  useEffect(() => { setPicked(0); }, [id]);
  const shown = ways.length > 0 && dismissed !== id;
  // Appena scelto l'alimento la proposta deve vedersi, anche se il pasto è lungo. Non all'apertura della pagina.
  const seen = useRef(null);
  useEffect(() => {
    if (seen.current !== null && seen.current !== id && shown) box.current?.scrollIntoView?.({ block: "center", behavior: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    if (shown || seen.current === null) seen.current = id;
  }, [id, shown]);

  if (applied.length) {
    return (
      <section className="hf-card recalc-card" aria-label="Pasto compensato">
        <p style={{ margin: 0 }}><strong>Pasto compensato.</strong> {applied.map(sw => (isAdded(sw) ? `${sw.name} ${sw.grams} g in più` : `${sw.name} da ${sw.replaces.grams} a ${sw.grams} g`)).join(", ")}.</p>
        <button type="button" className="btn link" disabled={disabled} onClick={onUndo}>Annulla la compensazione</button>
      </section>
    );
  }
  if (!shown) return null;
  const way = ways[Math.min(picked, ways.length - 1)];
  const moved = listed(delta), left = listed(way.after);
  const lines = w => w.changes.map(ch => (
    <span key={ch.key} className="recalc-line"><span>{ch.extra ? `Aggiungi ${ch.name.replace(/^./u, c => c.toLowerCase())}` : ch.name}</span><span className="qty num">{ch.extra ? `${ch.to} g` : `${ch.from} → ${ch.to} g`}</span></span>
  ));

  return (
    <section ref={box} className="hf-card recalc-card" aria-labelledby="ricalibra">
      <div className="hf-head">
        <span className="hf-head-icon alt" aria-hidden="true"><Scale size={16} strokeWidth={2} /></span>
        <h2 id="ricalibra">Ricalibra il pasto</h2>
      </div>
      <p className="muted" style={{ margin: 0 }}>Con questo cambio il pasto ha {moved.join(", ")}. {ways.length > 1 ? "Scegli come compensare:" : "Basta un ritocco:"}</p>
      {ways.length > 1 ? (
        <div className="ios-group" role="radiogroup" aria-label="Come compensare">
          {ways.map((w, i) => (
            <button key={waysText(w)} type="button" role="radio" aria-checked={w === way} className="ios-row alt-row" onClick={() => setPicked(i)}>
              <span className={`ios-tick${w === way ? " on" : ""}`} aria-hidden="true">{w === way && <Check size={14} strokeWidth={3} />}</span>
              <span className="recalc-lines">{lines(w)}</span>
            </button>
          ))}
        </div>
      ) : <div className="ios-group"><div className="ios-row"><span className="recalc-lines">{lines(way)}</span></div></div>}
      <p className="muted hint" style={{ margin: 0 }}>
        {left.length ? `Resta ${left.join(", ")}${way.level === "ok" ? ", dentro la tolleranza" : ""}.` : "Il pasto torna pari al piano."} Tutto il resto non cambia.
      </p>
      <div className="actions">
        <button type="button" className="btn secondary" onClick={() => setDismissed(id)}>Lascia così</button>
        <button type="button" className="btn" style={{ flex: 1 }} disabled={disabled} onClick={() => onApply(comp.entries(way))}>Applica</button>
      </div>
    </section>
  );
}

/**
 * "Componi il pasto": l'atleta sceglie gli alimenti (es. pinsa, tartare, zucchine, olio), l'app trova
 * le grammature che centrano il target del pasto nel piano. Una quantità toccata a mano resta bloccata.
 * target: { carbs_g, protein_g, fat_g, kcal }; initial: pasto composto già salvato (o null).
 */
// Alimenti del pasto del piano come punto di partenza del compositore: quelli in grammi, con i valori del catalogo.
// Frutta e verdura restano alla loro quantità, gli altri si muovono attorno alla quantità del piano.
export async function planSeed(groups, chosen) {
  const comps = groups.flatMap(g => (freeTextGroup(g) ? [] : chosen(g).components.map(c => ({ c, g, sw: c.swap || chosen(g).custom || null }))))
    .filter(({ c }) => componentGrams(c) !== null && !noSwap(c.name));
  const missing = [];
  const rows = await Promise.all(comps.map(async ({ c, g, sw }) => {
    // Un alimento già sostituito porta con sé i suoi valori; gli altri si cercano nel catalogo.
    const ref = sw ? { food: { id: sw.foodId, version_id: sw.versionId, source: sw.source || null }, per100: sw.per100 } : await reference(c.name);
    if (!ref) { missing.push(c.name); return null; }
    const role = slotRole({ groupTitle: groupTitle(g), name: c.name, per100: ref.per100 });
    const grams = componentGrams(c);
    const keep = role === "veg" || role === "fruit" || /latte|bevanda/i.test(c.name);
    return { foodId: ref.food.id, versionId: ref.food.version_id || null, name: c.name, per100: ref.per100, source: ref.food.source, role,
      ...(keep ? { grams, fixed: true } : { prefer: grams }) };
  }));
  return { items: rows.filter(Boolean), missing };
}

export function MealComposer({ target, initial, onSave, busy, seed = null }) {
  const [items, setItems] = useState(() => (initial?.items || []).map(i => ({ ...i, fixed: true })));
  const [q, setQ] = useState("");
  const [results, setResults] = useState(null);
  const [seeding, setSeeding] = useState(false);
  const [missing, setMissing] = useState([]);
  const startFromPlan = () => {
    setSeeding(true);
    seed().then(r => { setItems(r.items); setMissing(r.missing); }).finally(() => setSeeding(false));
  };

  useEffect(() => {
    if (q.trim().length < 2) { setResults(null); return undefined; }
    let active = true;
    const t = setTimeout(() => searchFoods(q.trim(), 12)
      .then(rows => active && setResults((rows || []).filter(f => f.kcal !== null)))
      .catch(() => active && setResults([])), 300);
    return () => { active = false; clearTimeout(t); };
  }, [q]);

  const result = useMemo(() => (items.length ? composeMeal(items, target) : null), [items, target]);
  const gramsOf = i => result?.rows[items.indexOf(i)]?.grams ?? i.grams;

  const add = f => {
    const per100 = per100Of(f);
    const name = [f.name, f.brand].filter(Boolean).join(" · ");
    setItems(list => [...list, { foodId: f.id, versionId: f.version_id || null, name, per100, source: f.source, role: slotRole({ name: f.name, per100 }) }]);
    setQ(""); setResults(null);
  };
  const update = (i, patch) => setItems(list => list.map(x => (x === i ? { ...x, ...patch } : x)));
  const remove = i => setItems(list => list.filter(x => x !== i));

  const save = () => onSave({
    items: items.map(i => ({ foodId: i.foodId, versionId: i.versionId, name: i.name, grams: gramsOf(i), per100: i.per100, source: i.source, role: i.role })),
    target,
  });

  return (
    <div className="stack composer">
      <p className="muted" style={{ margin: 0 }}>
        Scegli gli alimenti che vuoi usare: l'app calcola le grammature sul target del pasto. Se una quantità è fissa
        (una pinsa intera, una confezione) scrivila e resta bloccata. La verdura resta alla sua porzione.
      </p>
      {seed && !items.length && (
        <button type="button" className="btn secondary" style={{ width: "100%" }} disabled={seeding} onClick={startFromPlan}>
          {seeding ? "Cerco i valori…" : "Parti dagli alimenti del piano"}
        </button>
      )}
      {missing.length > 0 && (
        <p className="freq-warn hint" style={{ margin: 0 }}>
          Non ho trovato nel catalogo: {missing.join(", ")}. Cercalo qui sotto e aggiungilo, se no il calcolo sposta gli altri alimenti.
        </p>
      )}
      <input className="input ios-search-input" type="search" placeholder="Aggiungi un alimento" aria-label="Aggiungi un alimento"
        value={q} onChange={e => setQ(e.target.value)} />
      {results && (
        <ul className="sub-list" aria-label="Risultati">
          {results.length ? results.map(f => (
            <li key={f.id}><button type="button" onClick={() => add(f)}>
              <span className="line"><span>{[f.name, f.brand].filter(Boolean).join(" · ")}</span><span className="qty">{Math.round(f.kcal)} kcal</span></span>
              <small className="muted">{sourceLabel(f.source)}</small>
            </button></li>
          )) : <li className="muted">Nessun risultato: prova un altro nome.</li>}
        </ul>
      )}

      {items.length > 0 && (
        <div className="ios-group" aria-label="Alimenti del pasto">
          {items.map(i => (
            <div key={`${i.foodId}-${items.indexOf(i)}`} className="ios-row composer-row">
              <span className="meal-food">
                <strong>{i.name}</strong>
                <small>
                  <select className="role-select" aria-label={`Ruolo di ${i.name}`} value={i.role} onChange={e => update(i, { role: e.target.value })}>
                    {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                  </select>
                  {i.source && <>{" · "}{sourceLabel(i.source)}</>}
                </small>
              </span>
              <NumberField className="input grams-input num" max={1000} aria-label={`Grammi di ${i.name}`}
                value={gramsOf(i)} onChange={v => update(i, { grams: v || 0, fixed: true })} />
              <button type="button" className={`icon-btn${i.fixed ? " locked" : ""}`} aria-pressed={Boolean(i.fixed)} aria-label={i.fixed ? `Sblocca ${i.name}: la calcola l'app` : `Blocca ${i.name} a questa quantità`}
                onClick={() => update(i, i.fixed ? { fixed: false, grams: undefined } : { fixed: true, grams: gramsOf(i) })}>
                {i.fixed ? <Lock size={16} strokeWidth={2} /> : <Unlock size={16} strokeWidth={2} />}
              </button>
              <button type="button" className="icon-btn" aria-label={`Togli ${i.name}`} onClick={() => remove(i)}><Trash2 size={16} strokeWidth={2} /></button>
            </div>
          ))}
        </div>
      )}

      {result && (
        <table className="compose-table">
          <thead><tr><th scope="col" /><th scope="col">Calcolato</th><th scope="col">Target</th><th scope="col">Scostamento</th></tr></thead>
          <tbody>
            {LABELS.map(([k, l, u]) => (
              <tr key={k}><th scope="row">{l}</th><td className="num">{fmt(result.total[k])}{u && ` ${u}`}</td>
                <td className="num">{fmt(target[k] ?? 0)}{u && ` ${u}`}</td><td className="num">{signed(result.diff[k])}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {result && (
        <p className={`hint ${result.level === "ok" ? "muted" : "freq-warn"}`} style={{ margin: 0 }}>
          {result.level === "ok" ? "Centrato sul target, dentro la tolleranza." : "Con questi alimenti il target non si centra senza quantità fuori misura: aggiungi o cambia un alimento."}
          {items.some(i => !["label", "manufacturer"].includes(i.source)) && " Alcuni valori sono generici: con l'etichetta del tuo prodotto il calcolo diventa definitivo."}
        </p>
      )}
      <button type="button" className="btn" style={{ width: "100%" }} disabled={!items.length || busy} onClick={save}>Salva questo pasto</button>
    </div>
  );
}
