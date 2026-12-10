import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Dumbbell, Pencil, Plus } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { deleteGym, saveGym } from "./gymApi.js";

// Palestre del coach in un pannello (Nave 10/12). Con onChoose si sceglie la palestra di un atleta;
// da qui si crea, si rinomina o si elimina una palestra e si va a segnare cosa c'è nel catalogo esercizi.
export default function GymSheet({ open, onClose, ownerId, gyms, currentId = null, onChoose, onChanged, athleteName = "" }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(null); // null | {id?, name, city}
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (!open) { setEditing(null); setConfirm(false); setError(""); } }, [open]);

  const save = async event => {
    event.preventDefault();
    if (!editing.name.trim()) { setError("Scrivi il nome della palestra."); return; }
    setBusy(true); setError("");
    try {
      const gym = await saveGym(ownerId, editing);
      await onChanged?.();
      setEditing(null);
      if (!editing.id && onChoose) onChoose(gym.id);
    } catch (err) {
      setError(/duplicate|unique/i.test(err?.message || "") ? "Hai già una palestra con questo nome." : "Non riesco a salvare. Riprova.");
    }
    setBusy(false);
  };
  const remove = async () => {
    setBusy(true);
    try { await deleteGym(editing.id); await onChanged?.(); setEditing(null); setConfirm(false); }
    catch { setError("Non riesco a eliminarla. Riprova."); }
    setBusy(false);
  };

  if (editing) {
    return (
      <Sheet open={open} onClose={() => setEditing(null)} title={editing.id ? "Modifica palestra" : "Nuova palestra"}>
        <form className="ios-form" onSubmit={save} noValidate>
          {error && <div className="notice error" role="alert">{error}</div>}
          <ul className="ios-group">
            <li className="ios-row">
              <label className="ios-label" htmlFor="gym-name">Nome</label>
              <input id="gym-name" className="ios-input" autoComplete="off" placeholder="es. RS Fitness Club" value={editing.name}
                onChange={e => setEditing({ ...editing, name: e.target.value })} />
            </li>
            <li className="ios-row">
              <label className="ios-label" htmlFor="gym-city">Città</label>
              <input id="gym-city" className="ios-input" autoComplete="off" placeholder="es. Vercelli" value={editing.city || ""}
                onChange={e => setEditing({ ...editing, city: e.target.value })} />
            </li>
          </ul>
          <button className="btn block" type="submit" disabled={busy}>{busy ? "Salvo…" : "Salva"}</button>
          <button className="btn ghost block" type="button" onClick={() => setEditing(null)}>Annulla</button>
          {editing.id && (confirm ? (
            <div className="actions">
              <button className="btn danger" type="button" disabled={busy} onClick={remove}>Sì, elimina</button>
              <button className="btn ghost" type="button" onClick={() => setConfirm(false)}>No</button>
              <span className="muted hint">Gli atleti che ci si allenano restano senza palestra; il catalogo non cambia.</span>
            </div>
          ) : <button className="btn link danger" type="button" onClick={() => setConfirm(true)}>Elimina palestra</button>)}
        </form>
      </Sheet>
    );
  }

  return (
    <Sheet open={open} onClose={onClose} title={onChoose ? "Palestra" : "Palestre"}>
      <div className="gym-sheet">
        {onChoose && <p className="muted gym-intro">Dove si allena {athleteName || "l'atleta"}. Quando scrivi la scheda vedi cosa c'è in quella palestra e puoi nascondere gli esercizi che mancano.</p>}
        {!onChoose && <p className="muted gym-intro">Le palestre dove si allenano i tuoi atleti. In ognuna segni dal catalogo quali esercizi si possono fare.</p>}
        <ul className="ios-group">
          {onChoose && (
            <li>
              <button type="button" className="ios-row" aria-pressed={!currentId} onClick={() => onChoose(null)}>
                <span className="ios-label">Nessuna palestra<small>Si vedono tutti gli esercizi del catalogo</small></span>
                {!currentId && <Check size={18} strokeWidth={2.25} className="gym-check" aria-hidden="true" />}
              </button>
            </li>
          )}
          {gyms.map(g => (
            <li key={g.id} className="gym-line">
              {onChoose ? (
                <button type="button" className="ios-row" aria-pressed={currentId === g.id} onClick={() => onChoose(g.id)}>
                  <Dumbbell size={18} strokeWidth={1.75} className="gym-icon" aria-hidden="true" />
                  <span className="ios-label">{g.name}{g.city && <small>{g.city}</small>}</span>
                  {currentId === g.id && <Check size={18} strokeWidth={2.25} className="gym-check" aria-hidden="true" />}
                </button>
              ) : (
                <button type="button" className="ios-row" onClick={() => { onClose(); navigate(`/esercizi?palestra=${g.id}`); }}>
                  <Dumbbell size={18} strokeWidth={1.75} className="gym-icon" aria-hidden="true" />
                  <span className="ios-label">{g.name}<small>{[g.city, "Segna cosa c'è"].filter(Boolean).join(" · ")}</small></span>
                  <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
                </button>
              )}
              <button type="button" className="icon-btn gym-edit" aria-label={`Modifica ${g.name}`} onClick={() => setEditing({ ...g })}>
                <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="ios-row accent" onClick={() => setEditing({ name: "", city: "" })}>
              <Plus size={18} strokeWidth={2} aria-hidden="true" /><span className="ios-label">Nuova palestra</span>
            </button>
          </li>
        </ul>
        {onChoose && currentId && (
          <button type="button" className="btn ghost block" onClick={() => { onClose(); navigate(`/esercizi?palestra=${currentId}`); }}>
            Segna cosa c'è in questa palestra
          </button>
        )}
      </div>
    </Sheet>
  );
}
