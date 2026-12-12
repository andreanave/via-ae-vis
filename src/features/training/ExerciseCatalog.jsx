import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { loadCatalog } from "./trainingApi.js";
import { ArrowUpDown, Check, ChevronRight, Dumbbell, ExternalLink, PlayCircle, Plus, Search, Settings2, SlidersHorizontal, TriangleAlert, X } from "lucide-react";
import GymSheet from "./GymSheet.jsx";
import { loadGymData, loadGyms, setGymMark } from "./gymApi.js";
import { gymStatus, nextMark } from "../../lib/gyms.js";
import { EQUIPMENT_GROUPS, availability, equipmentLabel, missingText, needsOf } from "../../lib/gymEquipment.js";
import Band from "../../ui/Band.jsx";
import FilterMenu from "../../ui/FilterMenu.jsx";
import "../../styles/contenuti-1212.css";
import BodyFigure from "../../ui/BodyFigure.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { AREAS, EQUIPMENT, NO_GROUP, areaOf, duplicatePairs, equipmentOf, filterExercises, guessEquipment, sections, similarExercises, sortExercises } from "../../lib/exerciseCatalog.js";

const blank = { name: "", instructions: "", video_url: "", bodyweight: false, muscle_group: "", equipment: "", needs: null };
const SORTS = [["gruppo", "Per gruppo"], ["nome", "A-Z"], ["recenti", "Recenti"]];
const GYM_FILTERS = [["", "Tutti"], ["si", "Sì"], ["no", "No"], ["da-segnare", "Da segnare"]];

// Modulo dell'esercizio in un pannello (Nave 10/12): nome con avviso sui doppioni, zona → gruppo a scelta rapida,
// attrezzo a pulsanti (Corpo libero accende il carico come zavorra), video con anteprima, istruzioni.
function ExerciseForm({ open, editing, initial, catalog, onClose, onSaved, ownerId }) {
  const [form, setForm] = useState(initial);
  const [area, setArea] = useState(areaOf(initial.muscle_group));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [needsOpen, setNeedsOpen] = useState(false);
  useEffect(() => { setNeedsOpen(false); setForm(initial); setArea(initial.muscle_group ? areaOf(initial.muscle_group) : ""); setError(""); setConfirmDelete(false); }, [initial]);

  const urlOk = !form.video_url.trim() || /^https?:\/\//.test(form.video_url.trim());
  const similar = useMemo(() => similarExercises(catalog, form.name, editing === "new" ? null : editing).slice(0, 3), [catalog, form.name, editing]);
  const guessed = !form.equipment && guessEquipment(form.name);
  const equipment = form.equipment || guessed || "";
  const setEquipment = value => setForm(f => ({ ...f, equipment: value, bodyweight: value === "Corpo libero" ? true : f.equipment === "Corpo libero" ? false : f.bodyweight }));

  const save = async event => {
    event.preventDefault();
    if (!form.name.trim()) { setError("Scrivi il nome dell'esercizio."); return; }
    if (!urlOk) { setError("Il link al video deve iniziare con https://"); return; }
    setBusy(true);
    const row = { owner_id: ownerId, name: form.name.trim(), instructions: form.instructions, video_url: form.video_url.trim() || null,
      bodyweight: form.bodyweight, muscle_group: form.muscle_group || null, equipment: equipment || null,
      needs: form.needs?.length ? form.needs : null };
    const { error: err } = editing === "new"
      ? await supabase.from("exercises").insert(row)
      : await supabase.from("exercises").update(row).eq("id", editing);
    setBusy(false);
    if (err) { setError("Non riesco a salvare. Riprova."); return; }
    onSaved();
  };
  const remove = async () => {
    setBusy(true);
    const { error: err } = await supabase.from("exercises").delete().eq("id", editing);
    setBusy(false);
    if (err) { setError("Non riesco a eliminarlo. Riprova."); return; }
    onSaved();
  };

  return (
    <Sheet open={open} onClose={onClose} title={editing === "new" ? "Nuovo esercizio" : "Modifica esercizio"} wide>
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

        <h3 className="ios-header">Zona e gruppo muscolare</h3>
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
          <li className="ios-row">
            <label className="ios-label" htmlFor="ex-video">Video</label>
            <input id="ex-video" className="ios-input" inputMode="url" placeholder="https://" value={form.video_url}
              aria-invalid={!urlOk} onChange={e => setForm({ ...form, video_url: e.target.value })} />
            {urlOk && form.video_url.trim() && (
              <a className="icon-btn" href={form.video_url.trim()} target="_blank" rel="noreferrer" aria-label="Apri il video"><ExternalLink size={18} strokeWidth={1.75} /></a>
            )}
          </li>
          <li className="ios-row stacked">
            <label className="ios-label" htmlFor="ex-instr">Istruzioni</label>
            <textarea id="ex-instr" className="ios-area" rows={3} placeholder="Posizione, esecuzione, errori da evitare" value={form.instructions}
              onChange={e => setForm({ ...form, instructions: e.target.value })} />
          </li>
        </ul>

        <button className="btn block" type="submit" disabled={busy}>{busy ? "Salvo…" : "Salva"}</button>
        {editing !== "new" && (
          confirmDelete ? (
            <div className="actions">
              <button className="btn danger" type="button" disabled={busy} onClick={remove}>Sì, elimina</button>
              <button className="btn ghost" type="button" onClick={() => setConfirmDelete(false)}>Annulla</button>
              <span className="muted hint">Le schede che lo usano tengono il nome.</span>
            </div>
          ) : <button className="btn link danger" type="button" onClick={() => setConfirmDelete(true)}>Elimina esercizio</button>
        )}
      </form>
    </Sheet>
  );
}

// Attrezzatura in un menu a due livelli (Nave 10/12, come i filtri delle app da palestra).
const EQUIPMENT_MENU = [
  { value: "Corpo libero" },
  "-",
  { label: "Pesi liberi", children: [{ value: "Bilanciere" }, { value: "Manubri" }, { value: "Kettlebell" }] },
  { label: "Macchine e cavi", children: [{ value: "Macchina" }, { value: "Cavi" }, { value: "Multipower" }] },
  { label: "Altri", children: [{ value: "Elastici" }, { value: "Altro" }] },
];

// Catalogo esercizi del professionista: si riusa in tutte le schede.
// 10/12: zone e gruppi a due livelli, attrezzo, solo con video, ordinamento e avviso sui doppioni.
export default function ExerciseCatalog() {
  const actor = useActor();
  const [list, setList] = useState(undefined);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [group, setGroup] = useState("");
  const [equipment, setEquipmentFilter] = useState("");
  const [video, setVideo] = useState(false);
  const [sort, setSort] = useState("gruppo");
  const [editing, setEditing] = useState(null); // null | "new" | id
  const [initial, setInitial] = useState(blank);
  const readOnly = actor.assisting;
  // Palestre (Nave 10/12): scelta una palestra, ogni riga ha "C'è" / "No" per segnare cosa si può fare lì.
  const [params, setParams] = useSearchParams();
  const gymId = params.get("palestra") || "";
  const [gyms, setGyms] = useState([]);
  const [gymData, setGymData] = useState(null); // { marks, equipment }
  const marks = gymData?.marks || null;
  const setMarks = m => setGymData(d => ({ ...d, marks: m }));
  const [gymFilter, setGymFilter] = useState("");
  const [gymSheet, setGymSheet] = useState(false); // false | true (elenco) | "attrezzi"
  const [markError, setMarkError] = useState("");
  const gym = gyms.find(g => g.id === gymId) || null;
  const pickGym = id => { setGymFilter(""); setParams(id ? { palestra: id } : {}, { replace: true }); };
  const reloadGyms = () => loadGyms(actor.id).then(setGyms).catch(() => {});
  useEffect(() => { reloadGyms(); }, [actor.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const reloadGymData = () => { setGymData(null); if (gymId) loadGymData(gymId).then(setGymData).catch(() => setGymData({ marks: new Map(), equipment: new Set() })); };
  useEffect(reloadGymData, [gymId]); // eslint-disable-line react-hooks/exhaustive-deps
  const mark = async (ex, pressed) => {
    const value = nextMark(gymStatus(marks, ex.id), pressed);
    const before = marks;
    const next = new Map(marks);
    if (value) next.set(ex.id, value === "si"); else next.delete(ex.id);
    setMarks(next); setMarkError("");
    try { await setGymMark(gymId, ex.id, value); } catch { setMarks(before); setMarkError("Non riesco a salvare. Riprova."); }
  };

  const reload = () => loadCatalog(actor.id).then(setList).catch(() => setList([]));
  useEffect(() => { reload(); }, [actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const open = ex => {
    setInitial(ex ? { ...blank, ...ex, video_url: ex.video_url || "", instructions: ex.instructions || "", equipment: ex.equipment || "" }
      : { ...blank, name: query.trim(), muscle_group: group || "" });
    setEditing(ex ? ex.id : "new");
  };
  const all = list || [];
  const gymOn = Boolean(gym && gymData);
  // Cosa si può fare in palestra: attrezzatura della palestra, poi le eccezioni segnate sull'esercizio (12/12).
  const here = useMemo(() => new Map(gymOn ? all.map(ex => [ex.id, availability(gymData, ex)]) : []), [all, gymOn, gymData]);
  const shown = useMemo(() => {
    const list = filterExercises(all, { query, area, group, equipment, video });
    const byGym = gymOn && gymFilter ? list.filter(ex => (here.get(ex.id)?.status || "da-segnare") === gymFilter) : list;
    return sortExercises(byGym, sort);
  }, [all, query, area, group, equipment, video, sort, gymOn, here, gymFilter]);
  const gymCounts = gymOn ? all.reduce((acc, ex) => { acc[here.get(ex.id)?.status || "da-segnare"] += 1; return acc; }, { si: 0, no: 0, "da-segnare": 0 }) : null;
  const dups = useMemo(() => duplicatePairs(all), [all]);
  const filtersOn = [area, group, equipment, video, gymOn && gymFilter].filter(Boolean).length;
  const reset = () => { setArea(""); setGroup(""); setEquipmentFilter(""); setVideo(false); setQuery(""); setGymFilter(""); };
  const eqOption = o => ({ value: o.value, label: o.value, count: all.filter(e => equipmentOf(e) === o.value).length });
  const countIn = a => all.filter(e => areaOf(e.muscle_group) === a).length;

  const row = ex => {
    const av = gymOn ? here.get(ex.id) : null;
    const state = av?.status || "";
    const why = av ? (av.by === "segno" ? "Segnato a mano" : av.status === "no" ? missingText(av.missing) : av.status === "si" ? "" : "Da segnare") : "";
    return (
      <li key={ex.id} className={gymOn ? "ex-gym-line" : undefined}>
        <button type="button" className="ios-row ex-line" onClick={() => !readOnly && open(ex)} disabled={readOnly}>
          <span className="ios-label">{ex.name}
            <small>{[sort !== "gruppo" && ex.muscle_group, equipmentOf(ex), ex.video_url && "Video"].filter(Boolean).join(" · ") || "Senza dettagli"}</small>
            {why && <small className={`ex-why ${state || "da-segnare"}`}>{why}</small>}
          </span>
          {!readOnly && !gymOn && <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />}
        </button>
        {gymOn && (
          <div className="gym-marks" role="group" aria-label={`${ex.name} a ${gym.name}`}>
            <button type="button" className={`gym-mark si${av?.by === "attrezzi" ? " auto" : ""}`} aria-pressed={state === "si"} disabled={readOnly} onClick={() => mark(ex, "si")}>
              {state === "si" && <Check size={14} strokeWidth={2.75} aria-hidden="true" />}Sì
            </button>
            <button type="button" className={`gym-mark no${av?.by === "attrezzi" ? " auto" : ""}`} aria-pressed={state === "no"} disabled={readOnly} onClick={() => mark(ex, "no")}>
              {state === "no" && <X size={14} strokeWidth={2.75} aria-hidden="true" />}No
            </button>
          </div>
        )}
      </li>
    );
  };

  return (
    <section className="hf-page hf-flow editor ex-catalog">
      <Band eyebrow={list ? `${list.length} esercizi` : "Libreria"} title="Catalogo esercizi"
        sub="Gli esercizi che crei qui si scelgono velocemente quando scrivi una scheda. Gli atleti che segui vedono istruzioni e video."
        actions={!readOnly && <button className="btn sm on-band" type="button" onClick={() => open(null)}><Plus size={16} strokeWidth={2} aria-hidden="true" />Nuovo</button>} />

      <div className="ex-tools">
        <label className="ios-search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Cerca per nome, gruppo o attrezzo" aria-label="Cerca un esercizio" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        <div className="ex-gym">
          <div className="ex-chips-scroll" role="radiogroup" aria-label="Palestra">
            <span className="ex-gym-label"><Dumbbell size={16} strokeWidth={1.75} aria-hidden="true" />Palestra</span>
            <button type="button" role="radio" className="chip" aria-checked={!gym} aria-pressed={!gym} onClick={() => pickGym("")}>Nessuna</button>
            {gyms.map(g => (
              <button key={g.id} type="button" role="radio" className="chip" aria-checked={gymId === g.id} aria-pressed={gymId === g.id} onClick={() => pickGym(g.id)}>{g.name}</button>
            ))}
          </div>
          {!readOnly && (
            <button type="button" className="icon-btn" aria-label="Gestisci le palestre" onClick={() => setGymSheet(true)}>
              {gyms.length ? <Settings2 size={18} strokeWidth={1.75} aria-hidden="true" /> : <Plus size={18} strokeWidth={2} aria-hidden="true" />}
            </button>
          )}
        </div>
        {gymOn && (
          <>
            <div className="ex-gym-eq">
              <p className="ex-gym-hint muted">
                {gymData.equipment.size
                  ? `${gym.name}: ${gymData.equipment.size} attrezzi segnati. Gli esercizi si filtrano da soli; Sì e No sulla riga valgono come eccezione.`
                  : `Segna l'attrezzatura di ${gym.name}: gli esercizi si filtrano da soli, senza segnarli uno a uno.`}
              </p>
              {!readOnly && <button type="button" className="btn sm secondary" onClick={() => setGymSheet("attrezzi")}>Attrezzatura</button>}
            </div>
            <div className="seg ex-gym-seg" role="radiogroup" aria-label={`Esercizi a ${gym.name}`}>
              {GYM_FILTERS.map(([k, label]) => (
                <button key={k || "tutti"} type="button" role="radio" className="seg-btn" aria-checked={gymFilter === k} aria-selected={gymFilter === k} onClick={() => setGymFilter(k)}>
                  {label} <span className="num">{k ? gymCounts[k] : all.length}</span>
                </button>
              ))}
            </div>
            {markError && <div className="notice error" role="alert">{markError}</div>}
          </>
        )}
        <div className="ex-chips-scroll ex-zones" role="radiogroup" aria-label="Zona del corpo">
          <button type="button" role="radio" className="zone-tile" aria-checked={!area} aria-pressed={!area} onClick={() => { setArea(""); setGroup(""); }}>
            <BodyFigure zone="" /><span>Tutti <span className="num muted">{all.length}</span></span>
          </button>
          {AREAS.map(a => (
            <button key={a.name} type="button" role="radio" className="zone-tile" aria-checked={area === a.name} aria-pressed={area === a.name}
              onClick={() => { setArea(area === a.name ? "" : a.name); setGroup(""); }}>
              <BodyFigure zone={a.name} /><span>{a.name} <span className="num muted">{countIn(a.name)}</span></span>
            </button>
          ))}
          {countIn(NO_GROUP) > 0 && (
            <button type="button" role="radio" className="zone-tile" aria-checked={area === NO_GROUP} aria-pressed={area === NO_GROUP}
              onClick={() => { setArea(area === NO_GROUP ? "" : NO_GROUP); setGroup(""); }}>
              <BodyFigure zone="" /><span>Senza gruppo <span className="num muted">{countIn(NO_GROUP)}</span></span>
            </button>
          )}
        </div>
        {area && area !== NO_GROUP && (
          <div className="ex-chips-scroll sub" role="radiogroup" aria-label={`Gruppi di ${area}`}>
            {AREAS.find(a => a.name === area).groups.map(g => (
              <button key={g} type="button" role="radio" className="chip" aria-checked={group === g} aria-pressed={group === g} onClick={() => setGroup(group === g ? "" : g)}>{g}</button>
            ))}
          </div>
        )}
        <div className="ex-toolbar">
          <FilterMenu label="Attrezzatura" icon={SlidersHorizontal} anyLabel="Qualsiasi attrezzatura" value={equipment} onChange={setEquipmentFilter}
            options={EQUIPMENT_MENU.map(o => (o === "-" ? o : o.children ? { ...o, children: o.children.map(eqOption) } : eqOption(o)))} />
          <button type="button" className={`fm-btn${video ? " on" : ""}`} aria-pressed={video} onClick={() => setVideo(v => !v)}>
            <PlayCircle size={16} strokeWidth={1.75} aria-hidden="true" /><span>Con video</span>
          </button>
          <FilterMenu compact label="Ordina" icon={ArrowUpDown} value={sort} onChange={setSort} options={SORTS.map(([value, label]) => ({ value, label }))} />
        </div>
        {(filtersOn > 0 || query) && (
          <p className="muted ex-count" role="status">
            {shown.length} di {all.length} esercizi
            <button type="button" className="btn link" onClick={reset}><X size={14} strokeWidth={2} aria-hidden="true" />Togli i filtri</button>
          </p>
        )}
      </div>

      {dups.length > 0 && !readOnly && !query && !filtersOn && (
        <div className="notice ex-dups">
          <strong>Forse doppioni:</strong> {dups.slice(0, 3).map(([a, b]) => `«${a.name}» e «${b.name}»`).join("; ")}. Aprili per unire o eliminare quello in più.
        </div>
      )}

      {list === undefined && <p className="muted">Caricamento…</p>}
      {list && list.length === 0 && <div className="notice">Il catalogo è vuoto. Puoi anche scrivere gli esercizi direttamente nella scheda.</div>}
      {list && list.length > 0 && shown.length === 0 && (
        <div className="notice">Nessun esercizio con questi filtri.{!readOnly && query.trim() && <> <button type="button" className="btn link" onClick={() => open(null)}>Crea «{query.trim()}»</button></>}</div>
      )}
      {shown.length > 0 && sort === "gruppo" && sections(shown).map(([g, items]) => (
        <div key={g} className="ex-section">
          <h3 className="ios-header">{g} <span className="num">{items.length}</span></h3>
          <ul className="ios-group">{items.map(row)}</ul>
        </div>
      ))}
      {shown.length > 0 && sort !== "gruppo" && <ul className="ios-group">{shown.map(row)}</ul>}

      <GymSheet open={Boolean(gymSheet)} onClose={() => setGymSheet(false)} ownerId={actor.id} gyms={gyms} catalog={all}
        editGym={gymSheet === "attrezzi" ? gym : null}
        onChanged={async () => { const list = await loadGyms(actor.id).catch(() => gyms); setGyms(list); if (gymId && !list.some(g => g.id === gymId)) pickGym(""); else reloadGymData(); }} />
      <ExerciseForm open={Boolean(editing)} editing={editing} initial={initial} catalog={all} ownerId={actor.id}
        onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />
    </section>
  );
}
