import { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronRight, ChevronUp, Search } from "lucide-react";
import "../../styles/frutta-2412.css";
import Sheet from "../../ui/Sheet.jsx";
import { allProduce, findProduce, noPortionReason, offList, produceText, sameProduce, searchProduce, seasonLabel, seasonal, splitPortion, tableEntry, inSeason } from "../../lib/seasons.js";
import OffListNote from "./OffListNote.jsx";

const uniq = (names, kind) => names.filter((n, i) => names.findIndex(x => sameProduce(x, n, kind)) === i);

// Frutta e verdura del pasto: suggerimenti di stagione a un tocco, e un pannello con quella di stagione, l'elenco del
// nutrizionista, la ricerca e più frutti insieme. Con più frutti la porzione si divide in grammi secondo la tabella.
// fruits (da useFruits): tabella con i frutti aggiunti dal coach e richieste per quelli fuori elenco.
// Il valore resta { text } (leggibile ovunque) + { items }.
export default function ProducePicker({ kind, value, fruits, portions = 1, planned = null, onSave, disabled }) {
  const [open, setOpen] = useState(false);
  const [drop, setDrop] = useState(false);
  const [tab, setTab] = useState("season");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState([]);
  const [free, setFree] = useState("");
  const fruit = kind === "fruit";
  const table = fruit ? fruits.table : null;
  const max = fruit ? 3 : 6;
  const saved = value?.items?.map(i => i.name) || [];
  const text = value?.text || "";
  const allowed = n => !fruit || !fruits.onlyList || !offList(table, n);
  const entries = useMemo(() => (table?.entries || []).map(e => e.name), [table]);
  // Il nome come sta nella tabella del piano, se c'è («Pesca» e non «Pesche»), così resta uguale ovunque.
  const own = n => (fruit && tableEntry(table, n)?.name) || n;

  // Prima i frutti dell'elenco che sono di stagione, poi gli altri di stagione.
  const season = useMemo(() => uniq([...entries.filter(n => inSeason(kind, n)), ...seasonal(kind)], kind), [kind, entries]);
  const lists = { season, mine: entries, all: uniq([...entries, ...allProduce(kind)], kind).sort((a, b) => a.localeCompare(b, "it")) };
  const list = (query.trim() ? searchProduce(kind, query, entries) : lists[tab]).filter(allowed);
  const quick = season.filter(allowed).slice(0, 6);
  const tabs = [["season", "Di stagione"], ...(entries.length ? [["mine", "Il mio elenco"]] : []), ["all", "Tutta"]];

  const build = names => {
    if (!names.length) return undefined;
    const items = fruit ? splitPortion(names.map(own), table, portions, planned) : names.map(name => ({ name }));
    return { text: produceText(items), items };
  };
  const partOf = name => (fruit ? splitPortion([name], table, portions, planned)[0] : null);
  const gramsOf = name => partOf(name)?.grams || (planned ? Math.round(planned) : null);
  const start = () => { setPicked(saved); setFree(value?.items ? "" : text); setQuery(""); setTab("season"); setOpen(true); };
  const toggle = name => setPicked(p => (p.includes(name) ? p.filter(x => x !== name) : p.length >= max ? p : [...p, name]));
  const done = () => {
    const t = free.trim();
    onSave(picked.length ? build(picked) : t ? { text: t } : undefined);
    setOpen(false);
  };
  const preview = fruit && picked.length ? splitPortion(picked, table, portions, planned) : null;
  const hint = n => {
    if (!fruit) return seasonLabel(kind, n);
    const why = noPortionReason(n);
    if (why && offList(table, n)) return why;
    const household = tableEntry(table, n)?.household?.raw;
    if (offList(table, n)) return "Fuori dal tuo elenco";
    return household || (findProduce(kind, n) ? seasonLabel(kind, n) : "");
  };

  return (
    <div className="produce">
      {/* Tendina (revisione 6/12): ogni scelta con i grammi accanto, così si legge subito quanto ne va. */}
      <div className="produce-drop">
        <button type="button" className="produce-drop-head" aria-expanded={drop} disabled={disabled && !text} onClick={() => setDrop(d => !d)}>
          <span className="grow">{fruit ? "Che frutto" : "Che verdura"}</span>
          <span className="pick">{text || (disabled ? "—" : "Scegli")}</span>
          {!disabled && (drop ? <ChevronUp size={18} strokeWidth={2} aria-hidden="true" /> : <ChevronDown size={18} strokeWidth={2} aria-hidden="true" />)}
        </button>
        {drop && !disabled && (
          <div role="radiogroup" aria-label={fruit ? "Frutta" : "Verdura"}>
            {uniq([...saved, ...quick], kind).slice(0, 8).map(n => {
              const on = saved.length === 1 && saved[0] === n;
              const g = gramsOf(n);
              const off = fruit && offList(table, n);
              return (
                <button key={n} type="button" role="radio" aria-checked={on} className="produce-opt" onClick={() => { onSave(build([n])); setDrop(false); }}>
                  <span className="radio" aria-hidden="true" />
                  <span className="grow">{n}{off && <small className="fv-sub">Fuori dal tuo elenco</small>}</span>
                  {g ? <span className="num">{off && !planned ? "circa " : ""}{g} g</span> : null}
                </button>
              );
            })}
            <button type="button" className="produce-opt more" onClick={() => { setDrop(false); start(); }}>
              <span className="grow">{fruit ? "Altra frutta o dividi tra più frutti…" : "Altra verdura…"}</span>
              <ChevronRight size={18} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      {fruit && !drop && saved.length > 0 && <OffListNote names={saved} fruits={fruits} planned={planned} />}
      <Sheet open={open} onClose={() => setOpen(false)} title={fruit ? "Frutta" : "Verdura"}>
        <div className="stack produce-sheet">
          <div className="seg" role="tablist" aria-label="Quale elenco">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" role="tab" className="seg-btn" aria-selected={!query && tab === key} onClick={() => { setQuery(""); setTab(key); }}>{label}</button>
            ))}
          </div>
          <label className="ios-search">
            <Search size={16} strokeWidth={2} aria-hidden="true" />
            <span className="sr-only">Cerca</span>
            <input type="search" value={query} placeholder={fruit ? "Cerca un frutto" : "Cerca una verdura"} onChange={e => setQuery(e.target.value)} />
          </label>
          {fruit && <p className="muted hint" style={{ margin: 0 }}>Puoi sceglierne fino a 3: la porzione si divide fra i frutti{table ? " con i grammi del tuo piano" : ""}.</p>}
          <div className="ios-group produce-list">
            {list.map(n => {
              const on = picked.includes(n);
              const part = preview?.find(p => p.name === n) || partOf(n);
              return (
                <button key={n} type="button" className="ios-row" aria-pressed={on} onClick={() => toggle(n)} disabled={!on && picked.length >= max}>
                  <span className={`ios-tick${on ? " on" : ""}`} aria-hidden="true">{on && <Check size={14} strokeWidth={3} />}</span>
                  <span className="ios-label">{n}<small className="fv-sub">{hint(n)}</small></span>
                  {part?.grams ? <span className={`ios-value num${on ? "" : " fv-soft"}`}>{part.offList && part.estimate ? "circa " : ""}{part.grams} g</span> : null}
                </button>
              );
            })}
            {list.length === 0 && <p className="muted" style={{ margin: 0, padding: "0.75rem 1rem" }}>{fruit && fruits.onlyList && query ? "Non è tra la frutta del tuo elenco." : "Nessun risultato: scrivilo qui sotto."}</p>}
          </div>
          <label className="stack" style={{ gap: "0.35rem" }}>
            <span className="muted hint">Oppure scrivi tu</span>
            <input className="input" type="text" value={free} maxLength={200} placeholder={fruit ? "Es. macedonia" : "Es. minestrone di verdure"} onChange={e => setFree(e.target.value)} disabled={picked.length > 0} />
          </label>
          {fruit && picked.length > 0 && <OffListNote names={picked} fruits={fruits} planned={planned} />}
          {preview && <p className="produce-preview num">{produceText(preview)}</p>}
          <button type="button" className="btn lg block" onClick={done}>{picked.length || free.trim() ? "Fatto" : "Togli la scelta"}</button>
        </div>
      </Sheet>
    </div>
  );
}
