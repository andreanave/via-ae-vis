import { useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Plus, Search } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { groupCatalog } from "../../lib/programEdit.js";

// Scelta degli esercizi dalla libreria del coach (5/12, come le app che usa Nave):
// gruppi muscolari, poi gli esercizi del gruppo; la ricerca scavalca i gruppi.
// "multi": si spuntano più esercizi e si aggiungono insieme, da soli o in superset.
// Senza "multi" (per cambiare esercizio) il tocco sceglie subito.
export default function ExercisePicker({ open, onClose, catalog, multi = true, onPick, title = "Aggiungi esercizi" }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(null);
  const [picked, setPicked] = useState([]);
  const [superset, setSuperset] = useState(false);

  const groups = useMemo(() => groupCatalog(catalog), [catalog]);
  const q = query.trim().toLowerCase();
  const list = q
    ? catalog.filter(c => c.name.toLowerCase().includes(q))
    : group ? (groups.find(([g]) => g === group)?.[1] || []) : null;

  const close = () => { setQuery(""); setGroup(null); setPicked([]); setSuperset(false); onClose(); };
  const choose = item => {
    if (!multi) { onPick([item], false); close(); return; }
    setPicked(p => (p.some(x => x.key === item.key) ? p.filter(x => x.key !== item.key) : [...p, item]));
  };
  const asItem = c => ({ key: c.id, name: c.name, exercise_id: c.id, bodyweight: c.bodyweight });
  const free = q && !catalog.some(c => c.name.toLowerCase() === q) ? { key: `libero:${q}`, name: query.trim(), exercise_id: null, bodyweight: false } : null;
  const isPicked = key => picked.some(x => x.key === key);

  return (
    <Sheet open={open} onClose={close} title={group && !q ? group : title} wide>
      <div className="picker">
        <label className="ios-search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Cerca esercizi" aria-label="Cerca esercizi" value={query} onChange={e => setQuery(e.target.value)} />
        </label>

        {group && !q && (
          <button type="button" className="ios-back" onClick={() => setGroup(null)}><ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />Gruppi</button>
        )}

        {!list && (
          <ul className="ios-group">
            {groups.map(([g, items]) => (
              <li key={g}>
                <button type="button" className="ios-row" onClick={() => setGroup(g)}>
                  <span className="ios-label">{g}</span>
                  <span className="ios-value">{items.length}</span>
                  <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
                </button>
              </li>
            ))}
            {groups.length === 0 && <li className="ios-row muted">La libreria è vuota: scrivi il nome dell'esercizio qui sopra.</li>}
          </ul>
        )}

        {list && (
          <ul className="ios-group">
            {list.map(c => {
              const it = asItem(c);
              return (
                <li key={c.id}>
                  <button type="button" className="ios-row" aria-pressed={multi ? isPicked(it.key) : undefined} onClick={() => choose(it)}>
                    <span className="ios-label">{c.name}{c.muscle_group && q && <small>{c.muscle_group}</small>}</span>
                    {multi && <span className={`ios-tick${isPicked(it.key) ? " on" : ""}`} aria-hidden="true">{isPicked(it.key) && <Check size={14} strokeWidth={3} />}</span>}
                  </button>
                </li>
              );
            })}
            {free && (
              <li>
                <button type="button" className="ios-row accent" aria-pressed={multi ? isPicked(free.key) : undefined} onClick={() => choose(free)}>
                  <Plus size={18} strokeWidth={2} aria-hidden="true" />
                  <span className="ios-label">Usa «{free.name}»<small>Esercizio fuori dalla libreria</small></span>
                  {multi && <span className={`ios-tick${isPicked(free.key) ? " on" : ""}`} aria-hidden="true">{isPicked(free.key) && <Check size={14} strokeWidth={3} />}</span>}
                </button>
              </li>
            )}
            {list.length === 0 && !free && <li className="ios-row muted">Nessun esercizio.</li>}
          </ul>
        )}

        {multi && (
          <div className="picker-bar">
            <div className="seg" role="tablist" aria-label="Come aggiungerli">
              <button type="button" role="tab" className="seg-btn" aria-selected={!superset} onClick={() => setSuperset(false)}>Regolare</button>
              <button type="button" role="tab" className="seg-btn" aria-selected={superset} onClick={() => setSuperset(true)}>Superset</button>
            </div>
            <button type="button" className="btn" disabled={!picked.length} onClick={() => { onPick(picked, superset && picked.length > 1); close(); }}>
              Aggiungi{picked.length ? ` (${picked.length})` : ""}
            </button>
          </div>
        )}
      </div>
    </Sheet>
  );
}
