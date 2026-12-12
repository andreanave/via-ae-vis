import { useEffect, useState } from "react";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { nameWithNickname } from "../../lib/format.js";
import { deleteGroup, saveGroup } from "./announcementsApi.js";

// Gruppi di atleti del coach (Nave 11/12): per filtrare l'elenco e mandare un comunicato solo a loro.
// L'atleta non vede i gruppi.
export default function GroupsSheet({ open, onClose, professionalId, links, groups, onChanged, readOnly }) {
  const [editing, setEditing] = useState(null); // { id?, name, links }
  const [picked, setPicked] = useState([]);
  const [state, setState] = useState("");
  useEffect(() => { if (!open) { setEditing(null); setState(""); } }, [open]);

  const edit = g => { setEditing(g); setPicked(g.links || []); setState(""); };
  const toggle = id => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const save = async () => {
    if (!editing.name.trim()) return;
    setState("saving");
    try {
      await saveGroup(professionalId, editing, picked);
      await onChanged();
      setEditing(null); setState("");
    } catch (e) {
      setState(/duplicate|unique/i.test(e?.message || "") ? "Esiste già un gruppo con questo nome." : "Non riesco a salvare il gruppo. Riprova.");
    }
  };
  const remove = async () => {
    setState("saving");
    try { await deleteGroup(editing.id); await onChanged(); setEditing(null); setState(""); } catch { setState("Non riesco a eliminare il gruppo."); }
  };

  return (
    <Sheet open={open} onClose={onClose} title={editing ? (editing.id ? "Modifica gruppo" : "Nuovo gruppo") : "Gruppi di atleti"}>
      {!editing && (
        <div className="ios-form">
          <p className="muted hint" style={{ margin: "0 0.5rem" }}>Servono a filtrare l'elenco e a mandare un comunicato solo a una parte degli atleti. Gli atleti non li vedono.</p>
          {groups.length > 0 && (
            <ul className="ios-group">
              {groups.map(g => (
                <li key={g.id}>
                  <button type="button" className="ios-row" onClick={() => edit(g)} disabled={readOnly}>
                    <span className="ios-label">{g.name}<small>{g.links.length === 1 ? "1 atleta" : `${g.links.length} atleti`}</small></span>
                    <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          {groups.length === 0 && <p className="muted" style={{ margin: "0 0.5rem" }}>Nessun gruppo. Per esempio «Gara di marzo» o «Solo dieta».</p>}
          {!readOnly && (
            <button type="button" className="btn block" onClick={() => edit({ name: "", links: [] })}>
              <Plus size={18} strokeWidth={2} aria-hidden="true" />Nuovo gruppo
            </button>
          )}
        </div>
      )}
      {editing && (
        <div className="ios-form">
          <ul className="ios-group">
            <li className="ios-row">
              <label className="ios-label" htmlFor="grp-name">Nome</label>
              <input id="grp-name" className="ios-input" maxLength={60} autoFocus placeholder="Es. Gara di marzo" value={editing.name}
                onChange={e => setEditing({ ...editing, name: e.target.value })} />
            </li>
          </ul>
          <h3 className="ios-header">Atleti · {picked.length}</h3>
          <ul className="ios-group">
            {links.map(l => (
              <li key={l.linkId}>
                <label className="ios-row">
                  <span className="ios-label">{nameWithNickname(l.full_name, l.nickname) || "Atleta"}</span>
                  <input type="checkbox" className="ios-switch" checked={picked.includes(l.linkId)} onChange={() => toggle(l.linkId)} />
                </label>
              </li>
            ))}
          </ul>
          {state && state !== "saving" && <div className="notice error" role="alert">{state}</div>}
          <div className="sheet-cta">
            <button type="button" className="btn block" disabled={!editing.name.trim() || state === "saving"} onClick={save}>
              {state === "saving" ? "Salvataggio…" : "Salva il gruppo"}
            </button>
            {editing.id && (
              <button type="button" className="btn link danger" disabled={state === "saving"} onClick={remove}>
                <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina il gruppo
              </button>
            )}
            <button type="button" className="btn link" onClick={() => setEditing(null)}>Indietro</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
