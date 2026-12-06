import { useMemo, useState } from "react";
import { Check, Search } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { SEASONS, allProduce, produceText, seasonOf, seasonal, splitPortion } from "../../lib/seasons.js";

// Frutta e verdura del pasto (prove iPhone 5/12 sera): suggerimenti di stagione a un tocco, e un pannello con
// le stagioni (quella di adesso al centro), la ricerca e più frutti insieme. Con più frutti la porzione si divide
// in grammi secondo la tabella del nutrizionista. Il valore resta { text } (leggibile ovunque) + { items }.
export default function ProducePicker({ kind, value, table, portions = 1, planned = null, onSave, disabled }) {
  const [open, setOpen] = useState(false);
  const [season, setSeason] = useState(seasonOf());
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState([]);
  const [free, setFree] = useState("");
  const fruit = kind === "fruit";
  const max = fruit ? 3 : 6;
  const saved = value?.items?.map(i => i.name) || [];
  const text = value?.text || "";

  // Suggerimenti: prima i frutti della tabella che sono di stagione, poi gli altri di stagione.
  const quick = useMemo(() => {
    const now = seasonal(kind, seasonOf());
    const inTable = (table?.entries || []).map(e => e.name).filter(n => now.some(x => x.toLowerCase() === n.toLowerCase()));
    return [...new Set([...inTable, ...now])].slice(0, 6);
  }, [kind, table]);

  const list = query.trim()
    ? [...new Set([...allProduce(kind), ...(table?.entries || []).map(e => e.name)])].filter(n => n.toLowerCase().includes(query.trim().toLowerCase()))
    : [...new Set([...seasonal(kind, season), ...(fruit ? (table?.entries || []).map(e => e.name) : [])])];

  const build = names => {
    if (!names.length) return undefined;
    const items = fruit ? splitPortion(names, table, portions, planned) : names.map(name => ({ name }));
    return { text: produceText(items), items };
  };
  const pickOne = name => onSave(saved.length === 1 && saved[0] === name ? undefined : build([name]));
  const start = () => { setPicked(saved); setFree(value?.items ? "" : text); setQuery(""); setSeason(seasonOf()); setOpen(true); };
  const toggle = name => setPicked(p => (p.includes(name) ? p.filter(x => x !== name) : p.length >= max ? p : [...p, name]));
  const done = () => {
    const t = free.trim();
    onSave(picked.length ? build(picked) : t ? { text: t } : undefined);
    setOpen(false);
  };
  const preview = fruit && picked.length ? splitPortion(picked, table, portions, planned) : null;
  const seasonIndex = SEASONS.findIndex(s => s.key === seasonOf());
  // Stagione di adesso al centro: quella prima, adesso, quella dopo, poi l'ultima.
  const ordered = [-1, 0, 1, 2].map(d => SEASONS[(seasonIndex + d + 4) % 4]);

  return (
    <div className="produce">
      {text && (
        <div className="ios-row produce-current">
          <Check size={16} strokeWidth={2.5} aria-hidden="true" className="rc-ok" />
          <span className="ios-label">{text}</span>
        </div>
      )}
      {!disabled && (
        <div className="produce-quick" role="group" aria-label={fruit ? "Frutta di stagione" : "Verdura di stagione"}>
          {quick.map(n => (
            <button key={n} type="button" className={`chip${saved.length === 1 && saved[0] === n ? " on" : ""}`} aria-pressed={saved.length === 1 && saved[0] === n} onClick={() => pickOne(n)}>{n}</button>
          ))}
          <button type="button" className="chip more" onClick={start}>{fruit ? "Altra frutta, più frutti…" : "Altra verdura…"}</button>
        </div>
      )}
      <Sheet open={open} onClose={() => setOpen(false)} title={fruit ? "Frutta" : "Verdura"}>
        <div className="stack produce-sheet">
          <div className="seg" role="tablist" aria-label="Stagione">
            {ordered.map(s => (
              <button key={s.key} type="button" role="tab" className="seg-btn" aria-selected={!query && season === s.key} onClick={() => { setQuery(""); setSeason(s.key); }}>
                {s.label}
              </button>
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
              const g = preview?.find(p => p.name === n)?.grams;
              return (
                <button key={n} type="button" className="ios-row" aria-pressed={on} onClick={() => toggle(n)} disabled={!on && picked.length >= max}>
                  <span className={`ios-tick${on ? " on" : ""}`} aria-hidden="true">{on && <Check size={14} strokeWidth={3} />}</span>
                  <span className="ios-label">{n}</span>
                  {g ? <span className="ios-value num">{g} g</span> : null}
                </button>
              );
            })}
            {list.length === 0 && <p className="muted" style={{ margin: 0, padding: "0.75rem 1rem" }}>Nessun risultato: scrivilo qui sotto.</p>}
          </div>
          <label className="stack" style={{ gap: "0.35rem" }}>
            <span className="muted hint">Oppure scrivi tu</span>
            <input className="input" type="text" value={free} maxLength={200} placeholder={fruit ? "Es. macedonia" : "Es. minestrone di verdure"} onChange={e => setFree(e.target.value)} disabled={picked.length > 0} />
          </label>
          {preview && <p className="produce-preview num">{produceText(preview)}</p>}
          <button type="button" className="btn lg block" onClick={done}>{picked.length || free.trim() ? "Fatto" : "Togli la scelta"}</button>
        </div>
      </Sheet>
    </div>
  );
}
