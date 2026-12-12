import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, ChevronRight, Dumbbell, House, Pencil, Plus } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { deleteGym, loadGymData, saveGym, saveGymEquipment } from "./gymApi.js";
import GymEquipment from "./GymEquipment.jsx";

const GymIcon = ({ gym }) => (gym.kind === "casa"
  ? <House size={18} strokeWidth={1.75} className="gym-icon" aria-hidden="true" />
  : <Dumbbell size={18} strokeWidth={1.75} className="gym-icon" aria-hidden="true" />);
const gymSub = g => [g.kind === "casa" ? "Home gym" : g.city, g.equipmentCount ? `${g.equipmentCount} attrezzi` : "Attrezzatura da segnare"].filter(Boolean).join(" · ");

// Palestre del coach in un pannello (Nave 10/12). Con onChoose si sceglie la palestra di un atleta;
// da qui si crea, si rinomina o si elimina una palestra e si va a segnare cosa c'è nel catalogo esercizi.
// 12/12: ogni palestra (o home gym dell'atleta) ha la sua attrezzatura, che filtra gli esercizi da sola.
export default function GymSheet({ open, onClose, ownerId, gyms, currentId = null, onChoose, onChanged, athleteName = "", catalog = [], editGym = null }) {
  const navigate = useNavigate();
  const [editing, setEditing] = useState(null); // null | {id?, name, city, kind}
  const [equipment, setEquipment] = useState(new Set());
  const [savedEquipment, setSavedEquipment] = useState(new Set());
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (!open) { setEditing(null); setConfirm(false); setError(""); } }, [open]);
  useEffect(() => { if (open && editGym) edit({ ...editGym }); }, [open, editGym?.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const edit = gym => {
    setEditing(gym); setError("");
    const empty = new Set();
    setEquipment(empty); setSavedEquipment(empty);
    if (gym.id) loadGymData(gym.id).then(d => { setEquipment(new Set(d.equipment)); setSavedEquipment(d.equipment); }).catch(() => {});
  };

  const save = async event => {
    event.preventDefault();
    if (!editing.name.trim()) { setError("Scrivi il nome della palestra."); return; }
    setBusy(true); setError("");
    try {
      const gym = await saveGym(ownerId, editing);
      await saveGymEquipment(gym.id, editing.id ? savedEquipment : new Set(), equipment);
      await onChanged?.();
      setEditing(null);
      if (!editing.id && onChoose) onChoose(gym.id);
      if (editGym) onClose();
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
      <Sheet open={open} onClose={() => (editGym ? onClose() : setEditing(null))} title={editing.id ? (editing.kind === "casa" ? "Modifica home gym" : "Modifica palestra") : "Nuova palestra"} wide>
        <form className="ios-form" onSubmit={save} noValidate>
          {error && <div className="notice error" role="alert">{error}</div>}
          <div className="seg" role="radiogroup" aria-label="Tipo">
            {[["palestra", "Palestra"], ["casa", "Home gym"]].map(([k, l]) => (
              <button key={k} type="button" role="radio" className="seg-btn" aria-checked={(editing.kind || "palestra") === k} aria-selected={(editing.kind || "palestra") === k}
                onClick={() => setEditing({ ...editing, kind: k })}>{l}</button>
            ))}
          </div>
          <ul className="ios-group">
            <li className="ios-row">
              <label className="ios-label" htmlFor="gym-name">Nome</label>
              <input id="gym-name" className="ios-input" autoComplete="off" placeholder={editing.kind === "casa" ? "es. Casa di Nave" : "es. RS Fitness Club"} value={editing.name}
                onChange={e => setEditing({ ...editing, name: e.target.value })} />
            </li>
            <li className="ios-row">
              <label className="ios-label" htmlFor="gym-city">Città</label>
              <input id="gym-city" className="ios-input" autoComplete="off" placeholder="es. Vercelli" value={editing.city || ""}
                onChange={e => setEditing({ ...editing, city: e.target.value })} />
            </li>
          </ul>
          <GymEquipment value={equipment} onChange={setEquipment} catalog={catalog} kind={editing.kind || "palestra"} />
          <div className="sheet-cta">
            <button className="btn block" type="submit" disabled={busy}>{busy ? "Salvo…" : "Salva"}</button>
          </div>
          <button className="btn ghost block" type="button" onClick={() => (editGym ? onClose() : setEditing(null))}>Annulla</button>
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
        {onChoose && <p className="muted gym-intro">Dove si allena {athleteName || "l'atleta"}: una palestra o la sua home gym. Quando scrivi la scheda vedi cosa si può fare lì e puoi nascondere il resto.</p>}
        {!onChoose && <p className="muted gym-intro">Le palestre e le home gym dei tuoi atleti. Per ognuna segni l'attrezzatura: gli esercizi si filtrano da soli.</p>}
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
                  <GymIcon gym={g} />
                  <span className="ios-label">{g.name}<small>{gymSub(g)}</small></span>
                  {currentId === g.id && <Check size={18} strokeWidth={2.25} className="gym-check" aria-hidden="true" />}
                </button>
              ) : (
                <button type="button" className="ios-row" onClick={() => { onClose(); navigate(`/esercizi?palestra=${g.id}`); }}>
                  <GymIcon gym={g} />
                  <span className="ios-label">{g.name}<small>{gymSub(g)}</small></span>
                  <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
                </button>
              )}
              <button type="button" className="icon-btn gym-edit" aria-label={`Modifica ${g.name}`} onClick={() => edit({ ...g })}>
                <Pencil size={16} strokeWidth={1.75} aria-hidden="true" />
              </button>
            </li>
          ))}
          <li>
            <button type="button" className="ios-row accent" onClick={() => edit({ name: "", city: "", kind: "palestra" })}>
              <Plus size={18} strokeWidth={2} aria-hidden="true" /><span className="ios-label">Nuova palestra</span>
            </button>
          </li>
          <li>
            <button type="button" className="ios-row accent" onClick={() => edit({ name: athleteName ? `Casa di ${athleteName}` : "", city: "", kind: "casa" })}>
              <House size={18} strokeWidth={1.75} aria-hidden="true" /><span className="ios-label">Nuova home gym<small>Per chi si allena a casa</small></span>
            </button>
          </li>
        </ul>
        {onChoose && currentId && (
          <button type="button" className="btn ghost block" onClick={() => { onClose(); navigate(`/esercizi?palestra=${currentId}`); }}>
            Vedi cosa si può fare qui
          </button>
        )}
      </div>
    </Sheet>
  );
}
