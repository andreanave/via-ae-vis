import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Dumbbell, Plus, Search } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { groupCatalog } from "../../lib/programEdit.js";
import MuscleFigure from "../../ui/MuscleFigure.jsx";
import { AREAS, NO_GROUP, activeOnly, areaOf, equipmentOf, searchExercises } from "../../lib/exerciseCatalog.js";
import { availableOnly, countMarks, gymStatus } from "../../lib/gyms.js";

// Scelta degli esercizi dalla libreria del coach (5/12, come le app che usa Nave):
// gruppi muscolari, poi gli esercizi del gruppo; la ricerca scavalca i gruppi.
// "multi": si spuntano più esercizi e si aggiungono insieme, da soli o in superset.
// Senza "multi" (per cambiare esercizio) il tocco sceglie subito.
// gym ({ name, marks }): palestra dell'atleta (10/12). Ogni riga dice se c'è; quelli che mancano si nascondono di base.
// startGroup (24/12): per cambiare un esercizio si parte dal suo gruppo muscolare, dove stanno le alternative.
export default function ExercisePicker({ open, onClose, catalog: everything, gym = null, multi = true, onPick, title = "Aggiungi esercizi", startGroup = null }) {
  const full = useMemo(() => activeOnly(everything), [everything]);
  const [onlyGym, setOnlyGym] = useState(true);
  const marks = gym?.marks || null;
  const hidden = marks ? countMarks(full, marks).no : 0;
  const catalog = useMemo(() => (marks && onlyGym ? availableOnly(full, marks) : full), [full, marks, onlyGym]);
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState(null);
  const [picked, setPicked] = useState([]);
  const [superset, setSuperset] = useState(false);

  const groups = useMemo(() => groupCatalog(catalog), [catalog]);
  const q = query.trim().toLowerCase();
  // Ricerca che ignora accenti e trattini e cerca anche gruppo e attrezzo ("curl cavo", "leg press").
  const list = q
    ? searchExercises(catalog, query)
    : group ? (groups.find(([g]) => g === group)?.[1] || []) : null;

  useEffect(() => { if (open) setGroup(startGroup || null); }, [open, startGroup]);

  const close = () => { setQuery(""); setGroup(null); setPicked([]); setSuperset(false); onClose(); };
  const choose = item => {
    if (!multi) { onPick([item], false); close(); return; }
    setPicked(p => (p.some(x => x.key === item.key) ? p.filter(x => x.key !== item.key) : [...p, item]));
  };
  const asItem = c => ({ key: c.id, name: c.name, exercise_id: c.id, bodyweight: c.bodyweight });
  const free = q && !full.some(c => c.name.toLowerCase() === q) ? { key: `libero:${q}`, name: query.trim(), exercise_id: null, bodyweight: false } : null;
  const isPicked = key => picked.some(x => x.key === key);

  return (
    <Sheet open={open} onClose={close} title={group && !q ? group : title} wide>
      <div className="picker">
        <label className="ios-search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Cerca esercizi" aria-label="Cerca esercizi" value={query} onChange={e => setQuery(e.target.value)} />
        </label>

        {gym && (
          <label className="picker-gym">
            <Dumbbell size={18} strokeWidth={1.75} aria-hidden="true" />
            <span>Solo ciò che c'è in palestra<small>{gym.name}{!marks ? "" : hidden ? ` · ${hidden} ${hidden === 1 ? "esercizio non c'è" : "esercizi non ci sono"}` : " · nessuno segnato come assente"}</small></span>
            <input type="checkbox" role="switch" className="ios-switch" checked={onlyGym} onChange={e => setOnlyGym(e.target.checked)} />
          </label>
        )}

        {group && !q && (
          <button type="button" className="ios-back" onClick={() => setGroup(null)}><ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />Gruppi</button>
        )}

        {/* Gruppi divisi per zona del corpo (10/12): due livelli, come nel catalogo. */}
        {!list && groups.length === 0 && <ul className="ios-group"><li className="ios-row muted">La libreria è vuota: scrivi il nome dell'esercizio qui sopra.</li></ul>}
        {!list && [...AREAS.map(a => a.name), NO_GROUP].map(area => {
          const inArea = groups.filter(([g]) => areaOf(g) === area);
          if (!inArea.length) return null;
          return (
            <div key={area}>
              <h3 className="ios-header">{area}</h3>
              <ul className="ios-group">
                {inArea.map(([g, items]) => (
                  <li key={g}>
                    <button type="button" className="ios-row" onClick={() => setGroup(g)}>
                      <MuscleFigure group={g === NO_GROUP ? "" : g} zoom size={40} />
                      <span className="ios-label">{g}</span>
                      <span className="ios-value">{items.length}</span>
                      <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        {list && (
          <ul className="ios-group">
            {list.map(c => {
              const it = asItem(c);
              const here = gym ? gymStatus(marks, c.id) : "";
              return (
                <li key={c.id}>
                  <button type="button" className="ios-row" aria-pressed={multi ? isPicked(it.key) : undefined} onClick={() => choose(it)}>
                    <MuscleFigure group={c.muscle_group} zoom size={40} />
                    <span className="ios-label">{c.name}<small>{[q && c.muscle_group, equipmentOf(c)].filter(Boolean).join(" · ")}</small></span>
                    {here && <span className={`gym-badge ${here}`}>{here === "si" ? "C'è" : "Non c'è"}</span>}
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
