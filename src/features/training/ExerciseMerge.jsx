import { isSolo } from "../../lib/soloState.js";
import { useEffect, useMemo, useState } from "react";
import { Check, ChevronLeft, Search } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import MuscleFigure from "../../ui/MuscleFigure.jsx";
import { equipmentOf, missingInfo, pairKey, searchExercises, similarity } from "../../lib/exerciseCatalog.js";
import { mergeExercises } from "./trainingApi.js";

const infoOf = (ex, usage) => {
  const u = usage?.get(ex.id);
  const people = u?.athletes.length || 0;
  return [ex.muscle_group || "Senza gruppo", equipmentOf(ex), usage && (people ? `${people} ${people === 1 ? "atleta" : "atleti"}` : u ? "In vecchie schede" : "Mai usato")].filter(Boolean).join(" · ");
};
// Di partenza resta quello più usato e, a parità, quello più completo.
const score = (ex, usage) => (usage?.get(ex.id)?.athletes.length || 0) * 100 + (usage?.get(ex.id)?.programs || 0) * 10 - missingInfo(ex).length;

// Unione di due esercizi (Nave 24/12). what: null | { pairs } (doppioni trovati) | { ex } (scelto dalla scheda dell'esercizio).
export default function ExerciseMerge({ what, catalog, usage, onClose, onDone, onDistinct }) {
  const [pair, setPair] = useState(null);
  const [keep, setKeep] = useState(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const choose = (a, b) => { setPair([a, b]); setKeep(score(b, usage) > score(a, usage) ? b.id : a.id); setError(""); };
  useEffect(() => { setPair(null); setQuery(""); setError(""); }, [what?.ex?.id, Boolean(what)]); // eslint-disable-line react-hooks/exhaustive-deps

  const others = useMemo(() => {
    if (!what?.ex) return [];
    const rest = catalog.filter(x => x.id !== what.ex.id);
    if (query.trim()) return searchExercises(rest, query);
    const near = x => similarity(x.name, what.ex.name) + (x.muscle_group && x.muscle_group === what.ex.muscle_group ? 0.3 : 0);
    return rest.map(x => [near(x), x]).filter(([n]) => n >= 0.3).sort((a, b) => b[0] - a[0]).slice(0, 12).map(([, x]) => x);
  }, [what, catalog, query]);

  const kept = pair?.find(x => x.id === keep);
  const gone = pair?.find(x => x.id !== keep);
  const run = async () => {
    setBusy(true); setError("");
    try { await mergeExercises(kept.id, gone.id); onDone(kept, gone); } catch { setError("Non riesco a unirli. Riprova."); } finally { setBusy(false); }
  };

  return (
    <Sheet open={Boolean(what)} onClose={onClose} title={pair ? "Quale tieni?" : what?.ex ? "Unisci a un altro" : "Possibili doppioni"}>
      {pair ? (
        <div className="exm">
          <button type="button" className="ios-back" onClick={() => setPair(null)}><ChevronLeft size={18} strokeWidth={2} aria-hidden="true" />Indietro</button>
          <ul className="ios-group" role="radiogroup" aria-label="Esercizio che resta">
            {pair.map(ex => (
              <li key={ex.id}>
                <button type="button" role="radio" aria-checked={keep === ex.id} className="ios-row" onClick={() => setKeep(ex.id)}>
                  <MuscleFigure group={ex.muscle_group} zoom size={44} />
                  <span className="ios-label">{ex.name}<small>{infoOf(ex, usage)}</small><small>{missingInfo(ex).length ? `Senza ${missingInfo(ex).join(", ")}` : "Completo"}</small></span>
                  <span className={`ios-tick${keep === ex.id ? " on" : ""}`} aria-hidden="true">{keep === ex.id && <Check size={14} strokeWidth={3} />}</span>
                </button>
              </li>
            ))}
          </ul>
          <p className="ios-foot">
            Le schede con «{gone.name}» passano a «{kept.name}» e tengono il nome {isSolo() ? "di prima" : "che vede l'atleta"}, quindi lo storico dei carichi resta intero.
            Video, istruzioni e regolazioni del macchinario si aggiungono dove mancano. «{gone.name}» va tra gli archiviati.
          </p>
          {error && <div className="notice error" role="alert">{error}</div>}
          <div className="sheet-cta"><button type="button" className="btn" disabled={busy} onClick={run}>{busy ? "Unisco…" : "Unisci"}</button></div>
        </div>
      ) : what?.ex ? (
        <div className="exm">
          <label className="ios-search">
            <Search size={18} strokeWidth={1.75} aria-hidden="true" />
            <input type="search" placeholder="Cerca l'altro esercizio" aria-label="Cerca l'altro esercizio" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          <ul className="ios-group">
            {others.map(x => (
              <li key={x.id}>
                <button type="button" className="ios-row" onClick={() => choose(what.ex, x)}>
                  <MuscleFigure group={x.muscle_group} zoom size={40} />
                  <span className="ios-label">{x.name}<small>{infoOf(x, usage)}</small></span>
                </button>
              </li>
            ))}
            {others.length === 0 && <li className="ios-row muted">{query.trim() ? "Nessun esercizio con questo nome." : "Nessuno simile: cercalo per nome."}</li>}
          </ul>
        </div>
      ) : (
        <div className="exm">
          {(what?.pairs || []).map(([a, b]) => (
            <div key={pairKey(a, b)} className="exm-pair">
              <p><strong>{a.name}</strong><br /><strong>{b.name}</strong></p>
              <div className="exm-acts">
                <button type="button" className="btn ghost" onClick={() => onDistinct(a, b)}>Sono diversi</button>
                <button type="button" className="btn secondary" onClick={() => choose(a, b)}>Unisci</button>
              </div>
            </div>
          ))}
          {what && !what.pairs?.length && <p className="muted">Nessun doppione da controllare.</p>}
        </div>
      )}
    </Sheet>
  );
}
