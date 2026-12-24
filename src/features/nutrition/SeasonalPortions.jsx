import { useState } from "react";
import { Minus, Plus, Search, X } from "lucide-react";
import "../../styles/frutta-2412.css";
import { MONTHS, freshNow, inSeason, monthOf, offList, searchProduce, seasonLabel, splitPortion } from "../../lib/seasons.js";
import OffListNote from "./OffListNote.jsx";
import VegSeason from "./VegSeason.jsx";

const cap = s => s[0].toUpperCase() + s.slice(1);

// Frutta e verdura di stagione con le porzioni del nutrizionista e il calcolatore del mix (Nave 6/12 notte):
// il mese di adesso in evidenza, i frutti del piano divisi tra di stagione e fuori stagione, "+ Mix" per comporre una
// porzione con più frutti. Dal 24/12 anche i frutti fuori elenco, con i grammi stimati e l'avviso, e la verdura a schede.
// vegPlan: [{ meal, qty }], la verdura che prevede il piano nel giorno guardato.
export default function SeasonalPortions({ fruits, vegTable, vegPlan = [] }) {
  const now = monthOf();
  const [kind, setKind] = useState("fruit");
  const [month, setMonth] = useState(now);
  const [query, setQuery] = useState("");
  const [mix, setMix] = useState([]);
  const [portions, setPortions] = useState(1);
  const [ruleOpen, setRuleOpen] = useState(false);
  const fruit = kind === "fruit";
  const table = fruit ? fruits.table : vegTable;
  const q = query.trim();

  const names = (table?.entries || []).map(e => e.name);
  const found = q ? searchProduce(kind, q, names) : names;
  const entries = (table?.entries || []).filter(e => found.includes(e.name));
  // null = non so quando è di stagione (un nome fuori dal calendario): non lo metto tra quelli fuori stagione.
  const fresh = entries.filter(e => inSeason(kind, e.name, month) !== false);
  const other = entries.filter(e => inSeason(kind, e.name, month) === false);
  // Di stagione ma fuori dalla tabella: con i grammi stimati, a meno che il coach voglia solo il suo elenco.
  const extra = !fruit || !table || fruits.onlyList ? [] : (q ? found.filter(n => !names.includes(n)) : freshNow("fruit", month).map(p => p.name))
    .filter(n => offList(table, n));
  const parts = mix.length ? splitPortion(mix, fruits.table, portions) : [];
  const total = parts.reduce((n, p) => n + (p.grams || 0), 0);
  const toggle = name => setMix(m => (m.includes(name) ? m.filter(x => x !== name) : m.length >= 4 ? m : [...m, name]));

  const mixButton = name => (
    <button type="button" className={`sp-mix${mix.includes(name) ? " on" : ""}`} aria-pressed={mix.includes(name)} onClick={() => toggle(name)}
      aria-label={mix.includes(name) ? `Togli ${name} dal mix` : `Aggiungi ${name} al mix`}>
      {mix.includes(name) ? <X size={14} strokeWidth={2.25} aria-hidden="true" /> : <Plus size={14} strokeWidth={2.25} aria-hidden="true" />}Mix
    </button>
  );
  const row = (e, off) => (
    <li key={e.name} className={`sp-row${off ? " off" : ""}`}>
      <span className="sp-name">
        <strong>{e.name}</strong>
        <small className="muted">{[e.approved ? "Aggiunta dal coach" : e.household?.raw, seasonLabel(kind, e.name, month)].filter(Boolean).join(" · ")}</small>
      </span>
      <span className="sp-qty num">{e.qty} {e.unit}</span>
      {fruit && e.unit === "g" && mixButton(e.name)}
    </li>
  );
  const guess = name => {
    const [p] = splitPortion([name], fruits.table);
    return (
      <li key={name} className="sp-row">
        <span className="sp-name"><strong>{name}</strong><small className="muted">{seasonLabel(kind, name, month)}</small></span>
        <span className="sp-qty num fv-soft">{p.grams ? `circa ${p.grams} g` : "non stimabile"}</span>
        {p.grams ? mixButton(name) : <span />}
      </li>
    );
  };

  return (
    <div className="stack sp">
      <div className="seg" role="tablist" aria-label="Frutta o verdura">
        <button type="button" role="tab" className="seg-btn" aria-selected={fruit} onClick={() => setKind("fruit")}>Frutta</button>
        <button type="button" role="tab" className="seg-btn" aria-selected={!fruit} onClick={() => { setKind("veg"); setMix([]); }}>Verdura</button>
      </div>
      <div className="chip-row sp-seasons" role="radiogroup" aria-label="Mese">
        {MONTHS.map((_, i) => ((now - 1 + i) % 12) + 1).map(m => (
          <button key={m} type="button" role="radio" aria-checked={month === m} className={`sp-season${month === m ? " on" : ""}`} onClick={() => setMonth(m)}>
            {cap(MONTHS[m - 1])}{m === now && <span className="sp-now">ora</span>}
          </button>
        ))}
      </div>
      <label className="sp-search"><Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <span className="sr-only">Cerca</span>
        <input type="search" className="input" placeholder={fruit ? "Cerca un frutto" : "Cerca una verdura"} value={query} onChange={e => setQuery(e.target.value)} />
      </label>

      {fruit && mix.length > 0 && (
        <section className="sp-calc" aria-live="polite" aria-label="Calcolatore del mix">
          <div className="sp-calc-head">
            <strong>Mix di {mix.length} {mix.length === 1 ? "frutto" : "frutti"}</strong>
            <div className="sp-stepper" role="group" aria-label="Porzioni">
              <button type="button" onClick={() => setPortions(p => Math.max(1, p - 1))} aria-label="Una porzione in meno" disabled={portions <= 1}><Minus size={16} strokeWidth={2} /></button>
              <span className="num">{portions} {portions === 1 ? "porzione" : "porzioni"}</span>
              <button type="button" onClick={() => setPortions(p => Math.min(4, p + 1))} aria-label="Una porzione in più" disabled={portions >= 4}><Plus size={16} strokeWidth={2} /></button>
            </div>
          </div>
          <ul className="sp-calc-list">
            {parts.map(p => <li key={p.name}><span>{p.name}{p.offList ? " (stima)" : ""}</span><span className="num">{p.grams} g</span></li>)}
          </ul>
          <small className="muted">{mix.length > 1 ? `Ogni frutto pesa ${mix.length === 2 ? "metà" : mix.length === 3 ? "un terzo" : "un quarto"} della sua dose` : "La dose intera del frutto"}{portions > 1 ? `, per ${portions} porzioni` : ""} · totale <span className="num">{total} g</span></small>
          <button type="button" className="btn ghost sm" onClick={() => setMix([])}>Svuota il mix</button>
        </section>
      )}
      {fruit && <OffListNote names={mix} fruits={fruits} />}

      {table?.rule && (
        <button type="button" className="sp-rule" aria-expanded={ruleOpen} onClick={() => setRuleOpen(v => !v)}>
          <span className={ruleOpen ? "" : "clamp"}>{table.rule}</span>
        </button>
      )}

      {table && (
        <>
          {fresh.length > 0 && <><h3 className="ios-header">Nel tuo elenco, di stagione</h3><ul className="ios-group sp-list">{fresh.map(e => row(e, false))}</ul></>}
          {extra.length > 0 && (
            <>
              <h3 className="ios-header">Fuori dal tuo elenco</h3>
              <ul className="ios-group sp-list">{extra.map(guess)}</ul>
              <small className="muted">Non è frutta consigliata nel tuo piano. I grammi sono una stima, con gli stessi carboidrati di una porzione del tuo elenco: aggiungila al mix per chiedere al coach.</small>
            </>
          )}
          {other.length > 0 && <><h3 className="ios-header">Nel tuo elenco, fuori stagione</h3><ul className="ios-group sp-list">{other.map(e => row(e, true))}</ul></>}
          {q && !entries.length && !extra.length && fruit && <p className="muted" style={{ margin: 0 }}>Nessun frutto con questo nome.</p>}
        </>
      )}
      {fruit && !table && (
        <>
          <p className="muted" style={{ margin: 0 }}>Il piano non ha una tabella della frutta: segui i grammi scritti nei pasti.</p>
          <ul className="ios-group sp-list">
            {(q ? found : freshNow("fruit", month).map(p => p.name)).map(n => (
              <li key={n} className="sp-row"><span className="sp-name"><strong>{n}</strong><small className="muted">{seasonLabel("fruit", n, month)}</small></span></li>
            ))}
          </ul>
        </>
      )}
      {!fruit && <VegSeason month={month} now={now} query={q} plan={vegPlan} />}
    </div>
  );
}
