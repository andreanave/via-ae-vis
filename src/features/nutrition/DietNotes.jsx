import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { ALLERGENS } from "../../lib/planSuggestions.js";
import { loadDietNotes, saveDietNotes } from "./nutritionApi.js";
import { isSolo } from "../../lib/soloState.js";

const EMPTY = { lactose_intolerant: false, intolerances: [], allergens: [], other: "" };
// Intolleranze da elenco (Nave 13/12); il lattosio resta nella sua colonna perché lo usano i suggerimenti sul piano.
export const INTOLERANCES = {
  lattosio: "Lattosio", glutine: "Glutine (celiachia o sensibilità)", fruttosio: "Fruttosio", sorbitolo: "Sorbitolo e polioli",
  istamina: "Istamina", nichel: "Nichel", fodmap: "FODMAP (colon irritabile)", caffeina: "Caffeina", alcol: "Alcol",
};

// Intolleranze e allergie dell'atleta: servono ai suggerimenti sul piano. Le compila chi segue l'alimentazione.
export default function DietNotes({ athleteId, actorId, readOnly, onChange }) {
  const [notes, setNotes] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    loadDietNotes(athleteId)
      .then(n => { setNotes(n || EMPTY); onChange?.(n || EMPTY); })
      .catch(() => { setNotes(EMPTY); setError("Non riesco a caricare intolleranze e allergie."); });
  }, [athleteId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!notes) return null;
  const intol = [notes.lactose_intolerant && "lattosio", ...(notes.intolerances || [])].filter(Boolean);
  const summary = [...intol.map(k => ({ k, text: INTOLERANCES[k] || k, kind: "intol" })),
    ...(notes.allergens || []).map(a => ({ k: a, text: ALLERGENS[a]?.label || a, kind: "allergy" }))];
  const formIntol = [form.lactose_intolerant && "lattosio", ...(form.intolerances || [])].filter(Boolean);
  const toggleIntol = code => setForm(f => (code === "lattosio" ? { ...f, lactose_intolerant: !f.lactose_intolerant }
    : { ...f, intolerances: f.intolerances.includes(code) ? f.intolerances.filter(x => x !== code) : [...f.intolerances, code] }));

  const toggle = code => setForm(f => ({ ...f, allergens: f.allergens.includes(code)
    ? f.allergens.filter(a => a !== code) : [...f.allergens, code] }));

  const save = async () => {
    setBusy(true); setError("");
    try {
      const saved = await saveDietNotes({ athleteId, actorId, ...form });
      setNotes(saved); onChange?.(saved); setEditing(false);
    } catch { setError("Salvataggio non riuscito."); } finally { setBusy(false); }
  };

  if (!editing) {
    return (
      <div className="diet-notes compact">
        <div className="diet-notes-text">
          <div className="eyebrow">Intolleranze e allergie</div>
          {summary.length ? (
            <ul className="diet-tags">
              {summary.map(x => <li key={`${x.kind}${x.k}`} className={`diet-tag ${x.kind}`}>{x.kind === "allergy" ? "Allergia: " : "Intolleranza: "}{x.text}</li>)}
            </ul>
          ) : <p className="muted">Nessuna indicata.</p>}
          {notes.other && <p className="muted hint">{notes.other}</p>}
        </div>
        {error && <p className="notice error" role="alert">{error}</p>}
        {!readOnly && (
          <button type="button" className="icon-btn" title="Modifica" aria-label="Modifica intolleranze e allergie" onClick={() => {
            setForm({ lactose_intolerant: !!notes.lactose_intolerant, intolerances: notes.intolerances || [], allergens: notes.allergens || [], other: notes.other || "" });
            setEditing(true);
          }}><Pencil size={17} strokeWidth={1.75} aria-hidden="true" /></button>
        )}
      </div>
    );
  }

  return (
    <fieldset className="diet-notes editing">
      <legend className="eyebrow">Intolleranze e allergie</legend>
      <p className="muted hint">Servono ai suggerimenti sul piano. {isSolo() ? "Le vedi solo tu, e un coach se un giorno ti segue per l'alimentazione." : "Le vedono l'atleta e chi lo segue per l'alimentazione."}</p>
      <div className="muted hint" id="dn-int">Intolleranze</div>
      <div className="allergen-grid" role="group" aria-labelledby="dn-int">
        {Object.entries(INTOLERANCES).map(([code, label]) => (
          <button key={code} type="button" className={`chip${formIntol.includes(code) ? " on" : ""}`}
            aria-pressed={formIntol.includes(code)} onClick={() => toggleIntol(code)}>{label}</button>
        ))}
      </div>
      <div className="muted hint" id="dn-all">Allergie (14 allergeni UE)</div>
      <div className="allergen-grid" role="group" aria-labelledby="dn-all">
        {Object.entries(ALLERGENS).map(([code, a]) => (
          <button key={code} type="button" className={`chip${form.allergens.includes(code) ? " on" : ""}`}
            aria-pressed={form.allergens.includes(code)} onClick={() => toggle(code)}>{a.label}</button>
        ))}
      </div>
      <div className="field">
        <label htmlFor="dn-other">Altro (facoltativo)</label>
        <input id="dn-other" className="input" maxLength={500} value={form.other}
          onChange={e => setForm({ ...form, other: e.target.value })} placeholder="Es. non mangia carne di maiale" />
      </div>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div style={{ display: "flex", gap: "0.5rem" }}>
        <button type="button" className="btn" disabled={busy} onClick={save}>Salva</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => setEditing(false)}>Annulla</button>
      </div>
    </fieldset>
  );
}
