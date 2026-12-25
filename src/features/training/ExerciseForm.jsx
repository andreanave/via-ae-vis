import { useEffect, useMemo, useState } from "react";
import { ChevronRight, TriangleAlert } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { VideoField } from "./ExerciseVideo.jsx";
import { cleanVideoUrl } from "../../lib/exerciseVideo.js";
import { EQUIPMENT_GROUPS, equipmentLabel, needsOf } from "../../lib/gymEquipment.js";
import { useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { AREAS, EQUIPMENT, NO_GROUP, areaOf, guessEquipment, similarExercises } from "../../lib/exerciseCatalog.js";
import MuscleFigure from "../../ui/MuscleFigure.jsx";

export const blankExercise = { name: "", instructions: "", video_url: "", bodyweight: false, muscle_group: "", equipment: "", needs: null };

// Modulo dell'esercizio in un pannello (Nave 10/12): nome con avviso sui doppioni, zona → gruppo a scelta rapida,
// attrezzo a pulsanti (Corpo libero accende il carico come zavorra), video con anteprima, istruzioni.
export default function ExerciseForm({ editing, initial, catalog, onSaved, ownerId }) {
  const [form, setForm] = useState(initial);
  const [area, setArea] = useState(areaOf(initial.muscle_group));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [needsOpen, setNeedsOpen] = useState(false);
  useEffect(() => { setNeedsOpen(false); setForm(initial); setArea(initial.muscle_group ? areaOf(initial.muscle_group) : ""); setError(""); }, [initial]);

  // Con il modulo aperto accanto all'elenco è facile toccare un'altra riga: prima l'avviso.
  useUnsavedGuard(form !== initial && JSON.stringify(form) !== JSON.stringify(initial), "l'esercizio");

  const videoUrl = cleanVideoUrl(form.video_url); // null = non è un link
  const similar = useMemo(() => similarExercises(catalog, form.name, editing === "new" ? null : editing).slice(0, 3), [catalog, form.name, editing]);
  const guessed = !form.equipment && guessEquipment(form.name);
  const equipment = form.equipment || guessed || "";
  const setEquipment = value => setForm(f => ({ ...f, equipment: value, bodyweight: value === "Corpo libero" ? true : f.equipment === "Corpo libero" ? false : f.bodyweight }));

  const save = async event => {
    event.preventDefault();
    if (!form.name.trim()) { setError("Scrivi il nome dell'esercizio."); return; }
    if (videoUrl === null) { setError("Il link del video non è valido: copialo dal pulsante Condividi."); return; }
    setBusy(true);
    const row = { owner_id: ownerId, name: form.name.trim(), instructions: form.instructions, video_url: videoUrl || null,
      bodyweight: form.bodyweight, muscle_group: form.muscle_group || null, equipment: equipment || null,
      needs: form.needs?.length ? form.needs : null };
    const { data, error: err } = editing === "new"
      ? await supabase.from("exercises").insert(row).select("id").single()
      : await supabase.from("exercises").update(row).eq("id", editing);
    setBusy(false);
    if (err) { setError("Non riesco a salvare. Riprova."); return; }
    onSaved(data?.id || editing);
  };

  return (
    <form className="ios-form ex-form" onSubmit={save} noValidate>
      {error && <div className="notice error" role="alert">{error}</div>}
      <ul className="ios-group">
        <li className="ios-row stacked">
          <label className="ios-label" htmlFor="ex-name">Nome</label>
          <input id="ex-name" className="ios-input" autoComplete="off" placeholder="es. Panca piana con bilanciere" value={form.name}
            onChange={e => setForm({ ...form, name: e.target.value })} />
        </li>
      </ul>
      {similar.length > 0 && (
        <p className="ex-similar" role="status">
          <TriangleAlert size={16} strokeWidth={1.75} aria-hidden="true" />
          <span>C'è già un esercizio simile: {similar.map(s => `«${s.name}»`).join(", ")}. Controlla che non sia un doppione.</span>
        </p>
      )}

      <div className="exf-group">
        <h3 className="ios-header">Zona e gruppo muscolare</h3>
        <MuscleFigure group={form.muscle_group} area={area} zoom size={56} />
      </div>
      <div className="ios-chips" role="radiogroup" aria-label="Zona del corpo">
        {AREAS.map(a => (
          <button key={a.name} type="button" role="radio" className="chip" aria-checked={area === a.name} aria-pressed={area === a.name}
            onClick={() => { setArea(a.name); if (!a.groups.includes(form.muscle_group)) setForm({ ...form, muscle_group: a.groups.length === 1 ? a.groups[0] : "" }); }}>{a.name}</button>
        ))}
      </div>
      {area && area !== NO_GROUP && (
        <div className="ios-chips sub" role="radiogroup" aria-label={`Gruppo muscolare: ${area}`}>
          {AREAS.find(a => a.name === area).groups.map(g => (
            <button key={g} type="button" role="radio" className="chip" aria-checked={form.muscle_group === g} aria-pressed={form.muscle_group === g}
              onClick={() => setForm({ ...form, muscle_group: form.muscle_group === g ? "" : g })}>{g}</button>
          ))}
        </div>
      )}

      <h3 className="ios-header">Attrezzo{guessed ? " · dedotto dal nome" : ""}</h3>
      <div className="ios-chips" role="radiogroup" aria-label="Attrezzo">
        {EQUIPMENT.map(eq => (
          <button key={eq} type="button" role="radio" className="chip" aria-checked={equipment === eq} aria-pressed={equipment === eq}
            onClick={() => setEquipment(equipment === eq ? "" : eq)}>{eq}</button>
        ))}
      </div>
      {(() => {
        // Cosa serve in palestra (12/12): dedotto da nome e attrezzo, il coach lo cambia solo se serve.
        const chosen = form.needs?.length ? form.needs : null;
        const guessedNeeds = needsOf({ ...form, equipment, needs: null });
        const current = chosen || guessedNeeds || [];
        const toggle = id => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id); else next.add(id);
          setForm(f => ({ ...f, needs: [...next] }));
        };
        return (
          <div className="ex-needs">
            <button type="button" className="ios-row ex-needs-row" aria-expanded={needsOpen} onClick={() => setNeedsOpen(o => !o)}>
              <span className="ios-label">In palestra serve
                <small>{current.length ? current.map(equipmentLabel).join(", ") : guessedNeeds ? "Niente: si fa ovunque" : "Non lo capisco dal nome: scegli tu o segnalo palestra per palestra"}{!chosen && current.length ? " · dedotto" : ""}</small></span>
              <ChevronRight size={18} strokeWidth={1.75} className={`ios-chevron${needsOpen ? " down" : ""}`} aria-hidden="true" />
            </button>
            {needsOpen && (
              <div className="ex-needs-pick">
                {EQUIPMENT_GROUPS.map(g => (
                  <div key={g.name} className="ios-chips" role="group" aria-label={g.name}>
                    {g.items.map(([id, label]) => (
                      <button key={id} type="button" className="chip" aria-pressed={current.includes(id)} onClick={() => toggle(id)}>{label}</button>
                    ))}
                  </div>
                ))}
                {chosen && <button type="button" className="btn link" onClick={() => setForm(f => ({ ...f, needs: null }))}>Torna a quello dedotto dal nome</button>}
              </div>
            )}
          </div>
        );
      })()}
      <ul className="ios-group">
        <li className="ios-row">
          <label className="ios-label" htmlFor="ex-bw">Carico come zavorra<small>A corpo libero si registra solo il peso aggiunto</small></label>
          <input id="ex-bw" type="checkbox" role="switch" className="ios-switch" checked={form.bodyweight} onChange={e => setForm({ ...form, bodyweight: e.target.checked })} />
        </li>
      </ul>

      <h3 className="ios-header">Video e istruzioni</h3>
      <ul className="ios-group">
        <VideoField id="ex-video" name={form.name} value={form.video_url} onChange={v => setForm(f => ({ ...f, video_url: v }))} />
        <li className="ios-row stacked">
          <label className="ios-label" htmlFor="ex-instr">Istruzioni</label>
          <textarea id="ex-instr" className="ios-area" rows={3} placeholder="Posizione, esecuzione, errori da evitare" value={form.instructions}
            onChange={e => setForm({ ...form, instructions: e.target.value })} />
        </li>
      </ul>

      <button className="btn block" type="submit" disabled={busy}>{busy ? "Salvo…" : "Salva"}</button>
    </form>
  );
}
