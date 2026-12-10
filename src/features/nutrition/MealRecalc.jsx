// Ricalibrazione del pasto dopo una sostituzione e pasto composto sul target del piano (Nave 7/12).
import { useEffect, useMemo, useState } from "react";
import { Lock, Scale, Trash2, Unlock } from "lucide-react";
import { searchFoods } from "../../lib/foodApi.js";
import { per100Of, reference } from "../../lib/foodReference.js";
import { ROLE_LABEL, slotRole } from "../../lib/foodRules.js";
import { sourceLabel } from "../../lib/foodSources.js";
import { composeMeal, recalibrate } from "../../lib/mealRecalc.js";
import { componentGrams, macroDelta, noSwap } from "../../lib/substitution.js";
import { freeTextGroup, groupTitle } from "../../lib/mealChecklist.js";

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

/**
 * Proposta "Ricalibra il pasto": compare solo dopo una sostituzione fuori piano che sposta i valori,
 * e solo se ritoccando uno o due ingredienti del pasto lo scostamento si riassorbe.
 * groups: gruppi del pasto; chosen(g): opzione corrente; swaps: sostituzioni in corso.
 */
export function RecalibrateCard({ groups, chosen, swaps, disabled, onApply }) {
  const [refs, setRefs] = useState(null);
  const [dismissed, setDismissed] = useState(false);
  // Ingredienti che si possono ritoccare: un alimento solo, in grammi, non già sostituito, non frutta o verdura a porzione.
  const adjustable = useMemo(() => groups.map(g => ({ g, o: chosen(g) }))
    .filter(({ g, o }) => !o.custom && !freeTextGroup(g) && o.components.length === 1
      && componentGrams(o.components[0]) !== null && !noSwap(o.components[0].name)), [groups, chosen]);
  const real = swaps.some(sw => sw.by !== "ricalibra");
  const names = adjustable.map(({ o }) => o.components[0].name).join("|");

  useEffect(() => {
    if (!real || !adjustable.length) { setRefs([]); return undefined; }
    let active = true;
    Promise.all(adjustable.map(({ g, o }) => reference(o.components[0].name).then(ref => ref && {
      key: g.key, optionKey: o.key, name: o.components[0].name, grams: componentGrams(o.components[0]),
      per100: ref.per100, ref, role: slotRole({ groupTitle: groupTitle(g), name: o.components[0].name, per100: ref.per100 }),
    }))).then(list => active && setRefs(list.filter(Boolean)));
    return () => { active = false; };
  }, [real, names]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!real || dismissed || !refs?.length) return null;
  const delta = swapsDelta(swaps);
  const plan = recalibrate(delta, refs);
  if (!plan) return null;
  const byKey = new Map(refs.map(r => [r.key, r]));
  const moved = LABELS.filter(([k]) => Math.abs(delta[k]) >= (k === "kcal" ? 10 : 1)).map(([k, l, u]) => `${signed(delta[k])}${u ? ` ${u}` : ""} ${l.toLowerCase()}`);
  const left = LABELS.filter(([k]) => Math.abs(plan.after[k]) >= (k === "kcal" ? 10 : 1)).map(([k, l, u]) => `${signed(plan.after[k])}${u ? ` ${u}` : ""} ${l.toLowerCase()}`);

  const apply = () => onApply(plan.changes.map(ch => {
    const r = byKey.get(ch.key);
    return [ch.key, { custom: {
      foodId: r.ref.food.id, versionId: r.ref.food.version_id || null, name: r.name, grams: ch.to, unit: "g", by: "ricalibra",
      per100: r.per100, replaces: { name: r.name, grams: ch.from, per100: r.per100, refName: r.ref.food.name }, optionKey: r.optionKey,
    } }];
  }));

  return (
    <section className="hf-card recalc-card" aria-labelledby="ricalibra">
      <div className="hf-head">
        <span className="hf-head-icon alt" aria-hidden="true"><Scale size={16} strokeWidth={2} /></span>
        <h2 id="ricalibra">Ricalibra il pasto</h2>
      </div>
      <p className="muted" style={{ margin: 0 }}>La sostituzione porta {moved.join(", ")}. Basta ritoccare:</p>
      <div className="ios-group">
        {plan.changes.map(ch => (
          <div key={ch.key} className="ios-row">
            <span className="meal-food"><strong>{ch.name}</strong><small>{ROLE_LABEL[byKey.get(ch.key)?.role] || ""}</small></span>
            <span className="qty num">{ch.from} → {ch.to} g</span>
          </div>
        ))}
      </div>
      <p className="muted hint" style={{ margin: 0 }}>
        {left.length ? `Resta ${left.join(", ")}, dentro la tolleranza.` : "Il pasto torna pari al piano."} Tutto il resto non cambia.
      </p>
      <div className="actions">
        <button type="button" className="btn secondary" onClick={() => setDismissed(true)}>Va bene così</button>
        <button type="button" className="btn" style={{ flex: 1 }} disabled={disabled} onClick={apply}>Applica</button>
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
              <input className="input grams-input num" type="number" inputMode="numeric" min="0" max="1000" aria-label={`Grammi di ${i.name}`}
                value={gramsOf(i)} onChange={e => update(i, { grams: Number(e.target.value) || 0, fixed: true })} />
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
