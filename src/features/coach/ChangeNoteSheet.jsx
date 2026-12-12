import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import Sheet from "../../ui/Sheet.jsx";
import { fromDay } from "../../lib/datedNotes.js";

// Nota del coach sul cambio di scheda o di dieta (Nave 11/12): l'atleta la legge in cima al piano nuovo.
// Si scrive sull'ultimo cambio di quella scheda o dieta (scheda nuova o esercizi cambiati, dieta nuova).
export default function ChangeNoteSheet({ open, onClose, refId, what = "scheda", readOnly }) {
  const [change, setChange] = useState(undefined);
  const [text, setText] = useState("");
  const [state, setState] = useState("");
  useEffect(() => {
    if (!open || !refId) return;
    setChange(undefined); setState("");
    supabase.from("plan_changes").select("id, kind, changed_on, note, note_seen_at").eq("ref_id", refId)
      .order("changed_on", { ascending: false }).order("created_at", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => { setChange(data || null); setText(data?.note || ""); });
  }, [open, refId]);

  const save = async () => {
    setState("saving");
    const { error } = await supabase.rpc("note_plan_change", { ref: refId, body: text });
    if (error) { setState("error"); return; }
    setState("saved");
    setTimeout(onClose, 500);
  };
  const day = change?.changed_on ? fromDay(change.changed_on) : "";
  const kind = change?.kind === "exercises" ? "Esercizi cambiati" : what === "dieta" ? "Dieta nuova" : "Scheda nuova";

  return (
    <Sheet open={open} onClose={onClose} title="Nota per l'atleta sul cambio">
      <div className="ios-form">
        {change === undefined && <p className="muted">Caricamento…</p>}
        {change === null && <p className="muted" style={{ margin: "0 0.5rem" }}>La {what} non è ancora mai stata attiva: la nota si scrive dopo averla attivata.</p>}
        {change && (
          <>
            <p className="muted hint" style={{ margin: "0 0.5rem" }}>
              {kind} {day}. L'atleta la trova in cima {what === "dieta" ? "al piano alimentare" : "all'allenamento"} finché non la segna come letta.
              {change.note && (change.note_seen_at ? " Letta." : " Non ancora letta.")}
            </p>
            <textarea className="ios-area big" rows={6} maxLength={2000} autoFocus readOnly={readOnly}
              placeholder={what === "dieta" ? "Es. Ho alzato i carboidrati a colazione per gli allenamenti del mattino." : "Es. Ho tolto la panca piana per la spalla: riproviamo tra tre settimane."}
              value={text} onChange={e => { setText(e.target.value); setState(""); }} />
            {state === "error" && <div className="notice error" role="alert">Non riesco a salvare la nota. Riprova.</div>}
            {!readOnly && (
              <div className="sheet-cta">
                <button type="button" className="btn block" disabled={state === "saving" || text.trim() === (change.note || "")} onClick={save}>
                  {state === "saving" ? "Salvataggio…" : state === "saved" ? "Salvata" : text.trim() ? "Salva la nota" : "Togli la nota"}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </Sheet>
  );
}
