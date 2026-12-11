import { useMemo, useState } from "react";
import { Minus, Plus, Search, X } from "lucide-react";
import { SEASONS, inSeason, monthsLabel, seasonLabel, seasonOf, seasonal, splitPortion } from "../../lib/seasons.js";

// Frutta e verdura di stagione con le porzioni del nutrizionista e il calcolatore del mix (Nave 6/12 notte,
// con un'altra app come riferimento): la stagione di adesso in evidenza, i frutti del piano divisi tra di stagione
// e fuori stagione, "+ Mix" per comporre una porzione con più frutti (la dose di ciascuno divisa per quanti sono).
export default function SeasonalPortions({ fruitTable, vegTable }) {
  const now = seasonOf();
  const [kind, setKind] = useState("fruit");
  const [season, setSeason] = useState(now);
  const [query, setQuery] = useState("");
  const [mix, setMix] = useState([]);
  const [portions, setPortions] = useState(1);
  const [ruleOpen, setRuleOpen] = useState(false);
  const idx = SEASONS.findIndex(s => s.key === now);
  const ordered = [0, 1, 2, 3].map(d => SEASONS[(idx + d) % 4]);
  const table = kind === "fruit" ? fruitTable : vegTable;
  const q = query.trim().toLowerCase();

  // Voci della tabella del piano: di stagione prima, poi fuori stagione (più chiare). Con la ricerca, tutte.
  const entries = (table?.entries || []).filter(e => !q || e.name.toLowerCase().includes(q));
  const fresh = entries.filter(e => inSeason(kind, e.name, season));
  const other = entries.filter(e => !inSeason(kind, e.name, season));
  // Consigli: di stagione ma non nella tabella del piano (solo nomi, senza grammi inventati).
  const tips = useMemo(() => seasonal(kind, season)
    .filter(n => !(table?.entries || []).some(e => e.name.toLowerCase().startsWith(n.toLowerCase().slice(0, 4))))
    .filter(n => !q || n.toLowerCase().includes(q)), [kind, season, table, q]);
  const parts = mix.length ? splitPortion(mix, fruitTable, portions) : [];
  const total = parts.reduce((n, p) => n + p.grams, 0);
  const toggle = name => setMix(m => (m.includes(name) ? m.filter(x => x !== name) : m.length >= 4 ? m : [...m, name]));

  const row = (e, off) => (
    <li key={e.name} className={`sp-row${off ? " off" : ""}`}>
      <span className="sp-name">
        <strong>{e.name}</strong>
        <small className="muted">{[e.household?.raw, seasonLabel(kind, e.name)].filter(Boolean).join(" · ")}</small>
      </span>
      <span className="sp-qty num">{e.qty} {e.unit}</span>
      {kind === "fruit" && e.unit === "g" && (
        <button type="button" className={`sp-mix${mix.includes(e.name) ? " on" : ""}`} aria-pressed={mix.includes(e.name)} onClick={() => toggle(e.name)}
          aria-label={mix.includes(e.name) ? `Togli ${e.name} dal mix` : `Aggiungi ${e.name} al mix`}>
          {mix.includes(e.name) ? <X size={14} strokeWidth={2.25} aria-hidden="true" /> : <Plus size={14} strokeWidth={2.25} aria-hidden="true" />}Mix
        </button>
      )}
    </li>
  );

  return (
    <div className="stack sp">
      <div className="seg" role="tablist" aria-label="Frutta o verdura">
        <button type="button" role="tab" className="seg-btn" aria-selected={kind === "fruit"} onClick={() => setKind("fruit")}>Frutta</button>
        <button type="button" role="tab" className="seg-btn" aria-selected={kind === "veg"} onClick={() => { setKind("veg"); setMix([]); }}>Verdura</button>
      </div>
      <div className="chip-row sp-seasons" role="radiogroup" aria-label="Stagione">
        {ordered.map(s => (
          <button key={s.key} type="button" role="radio" aria-checked={season === s.key} className={`sp-season${season === s.key ? " on" : ""}`} onClick={() => setSeason(s.key)}>
            {s.label}<small>{monthsLabel(s.key)}</small>{s.key === now && <span className="sp-now">ora</span>}
          </button>
        ))}
      </div>
      <label className="sp-search"><Search size={18} strokeWidth={1.75} aria-hidden="true" />
        <input type="search" className="input" placeholder={kind === "fruit" ? "Cerca un frutto" : "Cerca una verdura"} value={query} onChange={e => setQuery(e.target.value)} />
      </label>

      {kind === "fruit" && mix.length > 0 && (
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
            {parts.map(p => <li key={p.name}><span>{p.name}</span><span className="num">{p.grams} g</span></li>)}
          </ul>
          <small className="muted">{mix.length > 1 ? `Ogni frutto pesa ${mix.length === 2 ? "metà" : mix.length === 3 ? "un terzo" : "un quarto"} della sua dose` : "La dose intera del frutto"}{portions > 1 ? `, per ${portions} porzioni` : ""} · totale <span className="num">{total} g</span></small>
          <button type="button" className="btn ghost sm" onClick={() => setMix([])}>Svuota il mix</button>
        </section>
      )}

      {table?.rule && (
        <button type="button" className="sp-rule" aria-expanded={ruleOpen} onClick={() => setRuleOpen(v => !v)}>
          <span className={ruleOpen ? "" : "clamp"}>{table.rule}</span>
        </button>
      )}

      {table ? (
        <>
          {fresh.length > 0 && <><h3 className="ios-header">Di stagione · {fresh.length}</h3><ul className="ios-group sp-list">{fresh.map(e => row(e, false))}</ul></>}
          {other.length > 0 && <><h3 className="ios-header">Fuori stagione · {other.length}</h3><ul className="ios-group sp-list">{other.map(e => row(e, true))}</ul></>}
          {!entries.length && <p className="muted" style={{ margin: 0 }}>Nessuna voce del piano con questo nome.</p>}
        </>
      ) : (
        <p className="muted" style={{ margin: 0 }}>{kind === "veg" ? "Il piano non ha una tabella delle verdure: segui i grammi scritti nei pasti." : "Il piano non ha una tabella della frutta."}</p>
      )}

      {tips.length > 0 && (
        <>
          <h3 className="ios-header">{kind === "fruit" ? "Altra frutta" : "Verdura"} di stagione{table ? " (non nella tabella)" : ""}</h3>
          <div className="sp-tips">{tips.map(n => <span key={n} className="sp-tip">{n}</span>)}</div>
          {table && <small className="muted">Non sono nel piano: chiedi al coach prima di usarli come sostituti.</small>}
        </>
      )}
    </div>
  );
}
