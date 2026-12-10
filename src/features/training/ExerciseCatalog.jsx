import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { loadCatalog } from "./trainingApi.js";
import { ChevronRight, PlayCircle, Plus, Search, Trash2 } from "lucide-react";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { EQUIPMENT, MUSCLE_AREAS, areaOf, catalogSections, equipmentOf, filterCatalog, guessEquipment } from "../../lib/exerciseCatalog.js";

const blank = { name: "", instructions: "", video_url: "", bodyweight: false, muscle_group: "", equipment: "" };

// Catalogo esercizi del professionista: si riusa in tutte le schede.
// Nave 10/12: zona › gruppo muscolare come categorie, attrezzo come filtro, ricerca tollerante,
// scheda di inserimento in un pannello con scelte a tocco invece dei menu a tendina.
export default function ExerciseCatalog() {
  const actor = useActor();
  const [list, setList] = useState(undefined);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState(null);
  const [group, setGroup] = useState(null);
  const [equipment, setEquipment] = useState(null);
  const [editing, setEditing] = useState(null); // null | "new" | id
  const [form, setForm] = useState(blank);
  const [error, setError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const readOnly = actor.assisting;

  const reload = () => loadCatalog(actor.id).then(setList).catch(() => setList([]));
  useEffect(() => { reload(); }, [actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = ex => {
    setEditing(ex ? ex.id : "new");
    setForm(ex ? { ...blank, ...ex, video_url: ex.video_url || "", equipment: equipmentOf(ex) || "", muscle_group: ex.muscle_group || "" }
      : { ...blank, muscle_group: group || "", equipment: equipment || "" });
    setError(""); setConfirmDelete(false);
  };
  const close = () => setEditing(null);
  const urlOk = !form.video_url.trim() || /^https?:\/\//.test(form.video_url.trim());
  const formArea = areaOf(form.muscle_group);
  const [pickArea, setPickArea] = useState(null);
  const shownArea = pickArea || formArea;
  useEffect(() => { setPickArea(null); }, [editing]);

  const save = async event => {
    event.preventDefault();
    if (!form.name.trim()) { setError("Scrivi il nome dell'esercizio."); return; }
    if (!urlOk) { setError("Il link al video deve iniziare con https://"); return; }
    const row = { owner_id: actor.id, name: form.name.trim(), instructions: form.instructions, video_url: form.video_url.trim() || null,
      bodyweight: form.bodyweight, muscle_group: form.muscle_group || null, equipment: form.equipment || null };
    setBusy(true);
    const { error: err } = editing === "new"
      ? await supabase.from("exercises").insert(row)
      : await supabase.from("exercises").update(row).eq("id", editing);
    setBusy(false);
    if (err) { setError("Non riesco a salvare. Riprova."); return; }
    close(); reload();
  };

  const remove = async id => {
    setBusy(true);
    const { error: err } = await supabase.from("exercises").delete().eq("id", id);
    setBusy(false);
    if (err) { setError("Non riesco a eliminarlo. Riprova."); return; }
    close(); reload();
  };

  const shown = useMemo(() => filterCatalog(list, { query, area, group, equipment }), [list, query, area, group, equipment]);
  const sections = useMemo(() => catalogSections(shown), [shown]);
  const filtered = Boolean(query.trim() || area || group || equipment);
  const chooseArea = a => { setArea(area === a ? null : a); setGroup(null); };

  return (
    <section className="hf-page hf-flow editor excat">
      <Band eyebrow={list ? `${list.length} esercizi` : "Libreria"} title="Catalogo esercizi"
        sub="Gli esercizi che crei qui si scelgono velocemente quando scrivi una scheda. Gli atleti che segui vedono istruzioni e video." />

      <div className="hf-card excat-filters">
        <div className="excat-searchrow">
          <label className="ios-search">
            <Search size={18} strokeWidth={1.75} aria-hidden="true" />
            <input type="search" placeholder="Cerca per nome, muscolo o attrezzo" aria-label="Cerca un esercizio" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
          {!readOnly && <button className="btn" type="button" onClick={() => open(null)}><Plus size={18} strokeWidth={2} aria-hidden="true" /><span>Nuovo</span></button>}
        </div>
        <div className="excat-chips" role="group" aria-label="Zona">
          {MUSCLE_AREAS.map(([a]) => <button key={a} type="button" className="chip" aria-pressed={area === a} onClick={() => chooseArea(a)}>{a}</button>)}
        </div>
        {area && (
          <div className="excat-chips sub" role="group" aria-label={`Gruppi di ${area}`}>
            {MUSCLE_AREAS.find(([a]) => a === area)[1].map(g => <button key={g} type="button" className="chip" aria-pressed={group === g} onClick={() => setGroup(group === g ? null : g)}>{g}</button>)}
          </div>
        )}
        <div className="excat-chips" role="group" aria-label="Attrezzo">
          {EQUIPMENT.map(x => <button key={x} type="button" className="chip ghost" aria-pressed={equipment === x} onClick={() => setEquipment(equipment === x ? null : x)}>{x}</button>)}
        </div>
        {filtered && (
          <p className="muted excat-count" role="status">
            <span className="num">{shown.length}</span> di <span className="num">{list?.length || 0}</span>
            <button type="button" className="btn link" onClick={() => { setQuery(""); setArea(null); setGroup(null); setEquipment(null); }}>Togli i filtri</button>
          </p>
        )}
      </div>

      {list === undefined && <p className="muted">Caricamento…</p>}
      {list && list.length === 0 && <div className="notice">Il catalogo è vuoto. Puoi anche scrivere gli esercizi direttamente nella scheda.</div>}
      {list && list.length > 0 && shown.length === 0 && <div className="notice">Nessun esercizio con questi filtri.</div>}
      {sections.map(([g, items]) => (
        <section key={g} className="excat-section" aria-label={g}>
          <h2 className="ios-header">{g}<span className="num"> · {items.length}</span></h2>
          <ul className="ios-group">
            {items.map(ex => (
              <li key={ex.id}>
                <button type="button" className="ios-row excat-row" onClick={() => !readOnly && open(ex)} disabled={readOnly}>
                  <span className="ios-label">{ex.name}
                    <small>{[equipmentOf(ex), ex.instructions?.trim() && "istruzioni"].filter(Boolean).join(" · ") || "Senza attrezzo"}</small>
                  </span>
                  {ex.video_url && <PlayCircle size={18} strokeWidth={1.75} className="excat-video" aria-label="Con video" />}
                  {!readOnly && <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <Sheet open={Boolean(editing)} onClose={close} title={editing === "new" ? "Nuovo esercizio" : "Modifica esercizio"} wide>
        <form className="ios-form excat-form" onSubmit={save} noValidate>
          {error && <div className="notice error" role="alert">{error}</div>}
          <ul className="ios-group">
            <li className="ios-row">
              <label className="ios-label" htmlFor="ex-name">Nome</label>
              <input id="ex-name" className="ios-input" placeholder="es. Rematore con manubrio" value={form.name}
                onChange={e => setForm(f => ({ ...f, name: e.target.value }))}
                onBlur={() => !form.equipment && guessEquipment(form.name) && setForm(f => ({ ...f, equipment: guessEquipment(f.name), bodyweight: f.bodyweight || guessEquipment(f.name) === "Corpo libero" }))} />
            </li>
          </ul>

          <h3 className="ios-header">Gruppo muscolare{form.muscle_group ? ` · ${form.muscle_group}` : ""}</h3>
          <div className="ios-chips" role="group" aria-label="Zona del corpo">
            {MUSCLE_AREAS.map(([a]) => <button key={a} type="button" className="chip" aria-pressed={shownArea === a} onClick={() => setPickArea(a)}>{a}</button>)}
          </div>
          {shownArea && (
            <div className="ios-chips sub" role="group" aria-label="Gruppo muscolare">
              {MUSCLE_AREAS.find(([a]) => a === shownArea)[1].map(g => (
                <button key={g} type="button" className="chip" aria-pressed={form.muscle_group === g}
                  onClick={() => setForm(f => ({ ...f, muscle_group: f.muscle_group === g ? "" : g }))}>{g}</button>
              ))}
            </div>
          )}

          <h3 className="ios-header">Attrezzo</h3>
          <div className="ios-chips" role="group" aria-label="Attrezzo">
            {EQUIPMENT.map(x => (
              <button key={x} type="button" className="chip" aria-pressed={form.equipment === x}
                onClick={() => setForm(f => ({ ...f, equipment: f.equipment === x ? "" : x, bodyweight: x === "Corpo libero" ? f.equipment !== x : f.bodyweight }))}>{x}</button>
            ))}
          </div>
          <ul className="ios-group">
            <li className="ios-row">
              <label className="ios-label" htmlFor="ex-bw">Corpo libero<small>Il carico registrato è la zavorra aggiunta</small></label>
              <input id="ex-bw" type="checkbox" role="switch" className="ios-switch" checked={form.bodyweight}
                onChange={e => setForm(f => ({ ...f, bodyweight: e.target.checked }))} />
            </li>
          </ul>

          <h3 className="ios-header">Per l'atleta</h3>
          <ul className="ios-group">
            <li className="ios-row stacked">
              <label className="ios-label" htmlFor="ex-instr">Istruzioni</label>
              <textarea id="ex-instr" className="ios-area" rows={3} placeholder="Posizione, esecuzione, errori da evitare" value={form.instructions}
                onChange={e => setForm(f => ({ ...f, instructions: e.target.value }))} />
            </li>
            <li className="ios-row">
              <label className="ios-label" htmlFor="ex-video">Video</label>
              <input id="ex-video" className="ios-input" inputMode="url" placeholder="https://" value={form.video_url}
                aria-invalid={!urlOk} onChange={e => setForm(f => ({ ...f, video_url: e.target.value }))} />
            </li>
          </ul>

          <button className="btn block lg" type="submit" disabled={busy}>{busy ? "Salvo…" : "Salva"}</button>
          {editing && editing !== "new" && (confirmDelete ? (
            <div className="notice history-delete" role="alert">
              <p style={{ margin: 0 }}>Eliminare «{form.name}» dal catalogo? Nelle schede già scritte resta con il suo nome.</p>
              <div className="history-delete-actions">
                <button type="button" className="btn danger" disabled={busy} onClick={() => remove(editing)}>Elimina</button>
                <button type="button" className="btn ghost" onClick={() => setConfirmDelete(false)}>Annulla</button>
              </div>
            </div>
          ) : (
            <button type="button" className="btn link danger block history-delete-btn" onClick={() => setConfirmDelete(true)}>
              <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina dal catalogo
            </button>
          ))}
        </form>
      </Sheet>
    </section>
  );
}
