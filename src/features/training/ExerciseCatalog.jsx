import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { loadCatalog } from "./trainingApi.js";
import { ArrowUpDown, Building2, Check, PersonStanding, ChevronRight, PlayCircle, Plus, Search, SlidersHorizontal, TriangleAlert, X } from "lucide-react";
import { BASE_EXERCISES } from "../../lib/baseExercises.js";
import { VideoButton, VideoField } from "./ExerciseVideo.jsx";
import { cleanVideoUrl } from "../../lib/exerciseVideo.js";
import GymSheet from "./GymSheet.jsx";
import { loadGymData, loadGyms, setGymMark } from "./gymApi.js";
import { gymStatus, nextMark } from "../../lib/gyms.js";
import { EQUIPMENT_GROUPS, availability, equipmentLabel, missingText, needsOf } from "../../lib/gymEquipment.js";
import Band from "../../ui/Band.jsx";
import FilterMenu from "../../ui/FilterMenu.jsx";
import "../../styles/contenuti-1212.css";
import SplitView from "../../ui/desk/SplitView.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import { confirmLeave, useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { AREAS, EQUIPMENT, NO_GROUP, areaOf, duplicatePairs, equipmentOf, filterExercises, guessEquipment, sections, similarExercises, sortExercises } from "../../lib/exerciseCatalog.js";
import { isSolo } from "../../lib/soloState.js";

const blank = { name: "", instructions: "", video_url: "", bodyweight: false, muscle_group: "", equipment: "", needs: null };
const SORTS = [["gruppo", "Per gruppo"], ["nome", "A-Z"], ["recenti", "Recenti"]];
const GYM_FILTERS = [["", "Tutti"], ["si", "Sì"], ["no", "No"], ["da-segnare", "Da segnare"]];

// Modulo dell'esercizio in un pannello (Nave 10/12): nome con avviso sui doppioni, zona → gruppo a scelta rapida,
// attrezzo a pulsanti (Corpo libero accende il carico come zavorra), video con anteprima, istruzioni.
function ExerciseForm({ editing, initial, catalog, onSaved, ownerId }) {
  const [form, setForm] = useState(initial);
  const [area, setArea] = useState(areaOf(initial.muscle_group));
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [needsOpen, setNeedsOpen] = useState(false);
  useEffect(() => { setNeedsOpen(false); setForm(initial); setArea(initial.muscle_group ? areaOf(initial.muscle_group) : ""); setError(""); setConfirmDelete(false); }, [initial]);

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
        <VideoField id="ex-video" name={form.name} value={form.video_url} onChange={v => setForm(f => ({ ...f, video_url: v }))} />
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
  const [video, setVideo] = useState(""); // "" | "si" | "no"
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

  // Coach nuovo (Nave 21/12): gli esercizi comuni diventano suoi, da cambiare o eliminare come gli altri.
  const [loadingBase, setLoadingBase] = useState(false);
  const [baseError, setBaseError] = useState(false);
  const addBase = async () => {
    setLoadingBase(true); setBaseError(false);
    const { error } = await supabase.from("exercises").insert(BASE_EXERCISES.map(e => ({ ...e, owner_id: actor.id })));
    if (error) setBaseError(true); else await reload();
    setLoadingBase(false);
  };

  const table = useDesk() !== "phone";
  const open = async ex => {
    if (editing && !(await confirmLeave())) return;
    setInitial(ex ? { ...blank, ...ex, video_url: ex.video_url || "", instructions: ex.instructions || "", equipment: ex.equipment || "" }
      : { ...blank, name: query.trim(), muscle_group: group || "" });
    setEditing(ex ? ex.id : "new");
  };
  const close = async () => { if (await confirmLeave()) setEditing(null); };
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
  const reset = () => { setArea(""); setGroup(""); setEquipmentFilter(""); setVideo(""); setQuery(""); setGymFilter(""); };
  const eqOption = o => ({ value: o.value, label: o.value, count: all.filter(e => equipmentOf(e) === o.value).length });
  const countIn = a => all.filter(e => areaOf(e.muscle_group) === a).length;

  const gymMarks = (ex, av) => {
    const state = av?.status || "";
    return (
      <div className="gym-marks" role="group" aria-label={`${ex.name} a ${gym.name}`}>
        <button type="button" className={`gym-mark si${av?.by === "attrezzi" ? " auto" : ""}`} aria-pressed={state === "si"} disabled={readOnly} onClick={() => mark(ex, "si")}>
          {state === "si" && <Check size={14} strokeWidth={2.75} aria-hidden="true" />}Sì
        </button>
        <button type="button" className={`gym-mark no${av?.by === "attrezzi" ? " auto" : ""}`} aria-pressed={state === "no"} disabled={readOnly} onClick={() => mark(ex, "no")}>
          {state === "no" && <X size={14} strokeWidth={2.75} aria-hidden="true" />}No
        </button>
      </div>
    );
  };
  const whyOf = av => (av ? (av.by === "segno" ? "Segnato a mano" : av.status === "no" ? missingText(av.missing) : av.status === "si" ? "" : "Da segnare") : "");
  const row = ex => {
    const av = gymOn ? here.get(ex.id) : null;
    const state = av?.status || "";
    const why = whyOf(av);
    return (
      <li key={ex.id} className={gymOn ? "ex-gym-line" : undefined}>
        <button type="button" className="ios-row ex-line" onClick={() => !readOnly && open(ex)} disabled={readOnly}>
          <span className="ios-label">{ex.name}
            <small>{[sort !== "gruppo" && ex.muscle_group, equipmentOf(ex), ex.video_url && "Video"].filter(Boolean).join(" · ") || "Senza dettagli"}</small>
            {why && <small className={`ex-why ${state || "da-segnare"}`}>{why}</small>}
          </span>
          {!readOnly && !gymOn && <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />}
        </button>
        {gymOn && gymMarks(ex, av)}
      </li>
    );
  };

  // Su computer e tablet: tabella con le colonne che si ordinano, il modulo si apre accanto.
  const columns = [
    { key: "name", label: "Esercizio", width: "40%", sort: ex => ex.name, render: ex => <strong className="dt-strong">{ex.name}</strong> },
    { key: "group", label: "Gruppo", sort: ex => ex.muscle_group, render: ex => ex.muscle_group || <span className="dt-none">—</span> },
    { key: "equipment", label: "Attrezzo", sort: ex => equipmentOf(ex), render: ex => equipmentOf(ex) || <span className="dt-none">—</span> },
    { key: "instructions", label: "Istruzioni", from: "desk", sort: ex => (ex.instructions ? 1 : 0), first: "desc", render: ex => (ex.instructions ? "Sì" : <span className="dt-none">—</span>) },
    { key: "video", label: "Video", sort: ex => (ex.video_url ? 1 : 0), first: "desc", render: ex => (ex.video_url
      ? <VideoButton className="cell-link" url={ex.video_url} name={ex.name} instructions={ex.instructions} label={`Guarda il video di ${ex.name}`}><PlayCircle size={18} strokeWidth={1.6} aria-hidden="true" /></VideoButton> : <span className="dt-none">—</span>) },
    ...(gymOn ? [{ key: "gym", label: gym.name, sort: ex => here.get(ex.id)?.status, render: ex => { const av = here.get(ex.id); return <span className="gym-cell">{gymMarks(ex, av)}{whyOf(av) && <small>{whyOf(av)}</small>}</span>; } }] : []),
  ];

  return (
    <section className="hf-page hf-flow editor ex-catalog">
      <Band eyebrow={list ? `${list.length} esercizi` : "Libreria"} title="Catalogo esercizi"
        back={isSolo() ? { to: "/allenamento/scheda", label: "La mia scheda" } : undefined}
        sub={`Gli esercizi che crei qui si scelgono velocemente quando scrivi una scheda.${isSolo() ? "" : " Gli atleti che segui vedono istruzioni e video."}`}
        actions={!readOnly && <button className="btn sm on-band primary" type="button" onClick={() => open(null)}><Plus size={16} strokeWidth={2} aria-hidden="true" />{table ? "Nuovo esercizio" : "Nuovo"}</button>} />

      <SplitView className="ex-split" open={Boolean(editing)} onClose={close} width={460} wide title={editing === "new" ? "Nuovo esercizio" : "Modifica esercizio"}
        detail={editing && <ExerciseForm key={editing} editing={editing} initial={initial} catalog={all} ownerId={actor.id}
          onSaved={() => { setEditing(null); reload(); }} />}>
      <div className="ex-tools">
        <label className="ios-search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Cerca per nome, gruppo o attrezzo" aria-label="Cerca un esercizio" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        {/* Nave 13/12: «troppe cose che si aprono e si spostano». Palestra e zona del corpo sono menu come gli altri
            filtri, sulla stessa riga; sotto compare solo quello che serve per la palestra scelta. */}
        <div className="ex-toolbar wrap">
          {!isSolo() && <FilterMenu label="Palestra" icon={Building2} anyLabel="Nessuna palestra" value={gymId || ""}
            onChange={v => (v === "__gestisci" ? setGymSheet(true) : pickGym(v))}
            options={[...gyms.map(g => ({ value: g.id, label: g.name })), ...(!readOnly ? ["-", { value: "__gestisci", label: gyms.length ? "Gestisci le palestre…" : "Aggiungi una palestra…" }] : [])]} />}
          <FilterMenu label="Zona" icon={PersonStanding} anyLabel={`Tutto il corpo · ${all.length}`} value={group ? `g:${group}` : area ? `a:${area}` : ""}
            onChange={v => { if (!v) { setArea(""); setGroup(""); } else if (v.startsWith("a:")) { setArea(v.slice(2)); setGroup(""); } else { const g = v.slice(2); setArea(AREAS.find(x => x.groups.includes(g))?.name || ""); setGroup(g); } }}
            options={[...AREAS.map(x => ({ label: `${x.name} · ${countIn(x.name)}`, children: [{ value: `a:${x.name}`, label: `Tutto ${x.name.toLowerCase()}`, count: countIn(x.name) }, ...x.groups.map(g => ({ value: `g:${g}`, label: g }))] })),
              ...(countIn(NO_GROUP) > 0 ? [{ value: `a:${NO_GROUP}`, label: "Senza gruppo", count: countIn(NO_GROUP) }] : [])]} />
          <FilterMenu label="Attrezzatura" icon={SlidersHorizontal} anyLabel="Qualsiasi attrezzatura" value={equipment} onChange={setEquipmentFilter}
            options={EQUIPMENT_MENU.map(o => (o === "-" ? o : o.children ? { ...o, children: o.children.map(eqOption) } : eqOption(o)))} />
          {/* «Senza video» serve al coach per completare il catalogo (Nave 24/12). */}
          <FilterMenu label="Video" icon={PlayCircle} anyLabel="Con e senza video" value={video} onChange={setVideo}
            options={[{ value: "si", label: "Con video", count: all.filter(e => e.video_url).length }, { value: "no", label: "Senza video", count: all.filter(e => !e.video_url).length }]} />
          {!table && <FilterMenu compact label="Ordina" icon={ArrowUpDown} value={sort} onChange={setSort} options={SORTS.map(([value, label]) => ({ value, label }))} />}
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
      {list && list.length === 0 && (
        <div className="notice">
          <p style={{ margin: 0 }}>Il catalogo è vuoto. Puoi partire dagli {BASE_EXERCISES.length} esercizi più comuni e poi cambiarli, oppure scrivere i tuoi.</p>
          {!readOnly && <button type="button" className="btn secondary" style={{ marginTop: "0.75rem" }} disabled={loadingBase} onClick={addBase}>{loadingBase ? "Carico…" : "Carica gli esercizi comuni"}</button>}
          {baseError && <p role="alert" style={{ margin: "0.5rem 0 0" }}>Non riesco a caricarli. Riprova.</p>}
        </div>
      )}
      {list && list.length > 0 && shown.length === 0 && (
        <div className="notice">Nessun esercizio con questi filtri.{!readOnly && query.trim() && <> <button type="button" className="btn link" onClick={() => open(null)}>Crea «{query.trim()}»</button></>}</div>
      )}
      {table && shown.length > 0 && (
        <DataTable label="Esercizi" columns={columns} rows={shown} onOpen={readOnly ? undefined : open} activeKey={editing || undefined} />
      )}
      {!table && shown.length > 0 && sort === "gruppo" && sections(shown).map(([g, items]) => (
        <div key={g} className="ex-section">
          <h3 className="ios-header">{g} <span className="num">{items.length}</span></h3>
          <ul className="ios-group">{items.map(row)}</ul>
        </div>
      ))}
      {!table && shown.length > 0 && sort !== "gruppo" && <ul className="ios-group">{shown.map(row)}</ul>}
      </SplitView>

      <GymSheet open={Boolean(gymSheet)} onClose={() => setGymSheet(false)} ownerId={actor.id} gyms={gyms} catalog={all}
        editGym={gymSheet === "attrezzi" ? gym : null}
        onChanged={async () => { const list = await loadGyms(actor.id).catch(() => gyms); setGyms(list); if (gymId && !list.some(g => g.id === gymId)) pickGym(""); else reloadGymData(); }} />
    </section>
  );
}
