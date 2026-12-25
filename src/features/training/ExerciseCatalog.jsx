import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ArrowUpDown, Building2, Check, ChevronRight, ClipboardCheck, Dumbbell, PersonStanding, PlayCircle, Plus, Search, Users, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { loadCatalog, loadExerciseUsage, updateExercises } from "./trainingApi.js";
import { BASE_EXERCISES } from "../../lib/baseExercises.js";
import { VideoButton } from "./ExerciseVideo.jsx";
import ExerciseDetail from "./ExerciseDetail.jsx";
import ExerciseForm, { blankExercise as blank } from "./ExerciseForm.jsx";
import ExerciseMerge from "./ExerciseMerge.jsx";
import GymSheet from "./GymSheet.jsx";
import { loadGymData, loadGyms, setGymMark } from "./gymApi.js";
import { gymStatus, nextMark } from "../../lib/gyms.js";
import { availability, missingText } from "../../lib/gymEquipment.js";
import Band from "../../ui/Band.jsx";
import ConfirmSheet from "../../ui/ConfirmSheet.jsx";
import FilterMenu from "../../ui/FilterMenu.jsx";
import MuscleFigure from "../../ui/MuscleFigure.jsx";
import Filters from "../../ui/desk/Filters.jsx";
import "../../styles/contenuti-1212.css";
import "../../styles/catalogo-2512.css";
import SplitView from "../../ui/desk/SplitView.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import { confirmLeave } from "../../lib/unsavedGuard.jsx";
import { isSolo } from "../../lib/soloState.js";
import { AREAS, EQUIPMENT, NO_GROUP, activeOnly, areaOf, duplicatePairs, equipmentOf, filterExercises, matchesInfo, pairKey, sections, sortExercises } from "../../lib/exerciseCatalog.js";

const SORTS = [["gruppo", "Per gruppo"], ["nome", "A-Z"], ["recenti", "Recenti"]];
const GYM_FILTERS = [["", "Tutti"], ["si", "Sì"], ["no", "No"], ["da-segnare", "Da segnare"]];
const INFOS = [["si", "Con video"], ["no", "Senza video"], ["istruzioni", "Senza istruzioni"], ["gruppo", "Senza gruppo muscolare"]];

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
// 24/12 (Nave: «da migliorare graficamente e a livello di funzioni»): figura del muscolo su ogni esercizio, zone del
// corpo in cima, scheda dell'esercizio con chi lo fa, unione dei doppioni, archivio, modifiche a più righe insieme.
export default function ExerciseCatalog() {
  const actor = useActor();
  const [list, setList] = useState(undefined);
  const [query, setQuery] = useState("");
  const [area, setArea] = useState("");
  const [group, setGroup] = useState("");
  const [equipment, setEquipmentFilter] = useState("");
  const [video, setVideo] = useState(""); // "" | "si" | "no"
  const [sort, setSort] = useState("gruppo");
  const [use, setUse] = useState(""); // "" | "in-uso" | "liberi" | "archiviati"
  const [usage, setUsage] = useState(null); // Map id → { athletes, programs }; null = non si sa
  const [viewing, setViewing] = useState(null); // id dell'esercizio aperto in lettura
  const [editing, setEditing] = useState(null); // null | "new" | id
  const [merge, setMerge] = useState(null); // null | { ex } | { pairs: true }
  const [deleting, setDeleting] = useState(null);
  const [picked, setPicked] = useState([]);
  const [done, setDone] = useState(null); // { text, undo } | { text, error: true }
  const [prefs, setPrefs] = useCoachPrefs(actor.id);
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

  const reload = () => {
    // «Chi lo fa» serve a chi segue degli atleti: l'autonomo ha solo sé stesso.
    if (!isSolo()) loadExerciseUsage(actor.id).then(setUsage).catch(() => setUsage(null));
    return loadCatalog(actor.id).then(setList).catch(() => setList(l => l || []));
  };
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
  // Una riga apre la scheda dell'esercizio; da lì si modifica.
  const view = async ex => {
    if (editing && !(await confirmLeave())) return;
    setEditing(null); setViewing(ex.id);
  };
  const edit = async (ex, copy = false) => {
    if (editing && !(await confirmLeave())) return;
    setInitial(ex ? { ...blank, ...ex, ...(copy ? { name: `${ex.name} (variante)` } : {}), muscle_group: ex.muscle_group || "", video_url: ex.video_url || "", instructions: ex.instructions || "", equipment: ex.equipment || "" }
      : { ...blank, name: query.trim(), muscle_group: group || "" });
    if (!ex || copy) setViewing(null);
    setEditing(ex && !copy ? ex.id : "new");
  };
  // Chiudendo il modulo di un esercizio aperto si torna alla sua scheda.
  const close = async () => { if (!editing) setViewing(null); else if (await confirmLeave()) setEditing(null); };
  const everything = useMemo(() => list || [], [list]);
  const all = useMemo(() => activeOnly(everything), [everything]);
  const archived = everything.length - all.length;
  const shownEx = !editing && everything.find(ex => ex.id === viewing);
  const usedBy = ex => usage?.get(ex.id)?.athletes || [];

  // Archivia, ripristina o cambia più esercizi; dopo l'archivio si può tornare indietro.
  const change = async (ids, patch, text, undo) => {
    try { await updateExercises(ids, patch); } catch { setDone({ text: "Non riesco a salvare. Riprova.", error: true }); return; }
    setPicked([]);
    await reload();
    setDone({ text, undo });
  };
  const archive = (items, on = true) => {
    const ids = items.map(x => x.id);
    const what = items.length === 1 ? `«${items[0].name}»` : `${items.length} esercizi`;
    if (on) setViewing(null);
    return change(ids, { archived_at: on ? new Date().toISOString() : null }, `${what}: ${on ? "nell'archivio" : "di nuovo nel catalogo"}.`,
      on ? () => archive(items, false) : null);
  };
  const remove = async () => {
    const { error } = await supabase.from("exercises").delete().eq("id", deleting.id);
    if (error) { setDone({ text: "Non riesco a eliminarlo. Riprova.", error: true }); return; }
    setViewing(null); await reload(); setDone({ text: `«${deleting.name}» eliminato.` });
  };

  const gymOn = Boolean(gym && gymData);
  // Cosa si può fare in palestra: attrezzatura della palestra, poi le eccezioni segnate sull'esercizio (12/12).
  const here = useMemo(() => new Map(gymOn ? everything.map(ex => [ex.id, availability(gymData, ex)]) : []), [everything, gymOn, gymData]);
  const shown = useMemo(() => {
    const base = use === "archiviati" ? everything.filter(ex => ex.archived_at)
      : use && usage ? all.filter(ex => (usage.get(ex.id)?.athletes.length > 0) === (use === "in-uso")) : all;
    const list = filterExercises(base, { query, area, group, equipment, video });
    const byGym = gymOn && gymFilter ? list.filter(ex => (here.get(ex.id)?.status || "da-segnare") === gymFilter) : list;
    return sortExercises(byGym, sort);
  }, [all, everything, use, usage, query, area, group, equipment, video, sort, gymOn, here, gymFilter]);
  const gymCounts = gymOn ? all.reduce((acc, ex) => { acc[here.get(ex.id)?.status || "da-segnare"] += 1; return acc; }, { si: 0, no: 0, "da-segnare": 0 }) : null;
  const dups = useMemo(() => duplicatePairs(all, prefs.exerciseDistinct || []), [all, prefs.exerciseDistinct]);
  const filtersOn = [area || group, equipment, video, use, gymOn && gymFilter].filter(Boolean).length;
  const reset = () => { setArea(""); setGroup(""); setEquipmentFilter(""); setVideo(""); setUse(""); setQuery(""); setGymFilter(""); };
  const eqOption = o => ({ value: o.value, label: o.value, count: all.filter(e => equipmentOf(e) === o.value).length });
  const people = n => (n ? `${n} ${n === 1 ? "atleta" : "atleti"}` : "");
  const usedCell = who => (who.length ? <span title={who.map(a => a.name).join(", ")}>{panel ? people(who.length) : who.slice(0, 2).map(a => a.name).join(", ")}{!panel && who.length > 2 ? ` +${who.length - 2}` : ""}</span> : <span className="dt-none">—</span>);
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
        <button type="button" className="ios-row ex-line" onClick={() => view(ex)}>
          <MuscleFigure group={ex.muscle_group} zoom size={48} />
          <span className="ios-label">{ex.name}
            <small>{[sort !== "gruppo" && ex.muscle_group, equipmentOf(ex), people(usedBy(ex).length)].filter(Boolean).join(" · ") || "Senza dettagli"}</small>
            {why && <small className={`ex-why ${state || "da-segnare"}`}>{why}</small>}
          </span>
          {!gymOn && ex.video_url && <PlayCircle size={18} strokeWidth={1.6} className="ex-has-video" aria-label="Con video" />}
          {!gymOn && <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />}
        </button>
        {gymOn && gymMarks(ex, av)}
      </li>
    );
  };

  const panel = Boolean(editing || shownEx);
  // Su computer e tablet: tabella con le colonne che si ordinano, il modulo si apre accanto.
  const columns = [
    { key: "name", label: "Esercizio", width: "38%", sort: ex => ex.name, render: ex => <span className="ex-cell"><MuscleFigure group={ex.muscle_group} zoom size={40} /><strong className="dt-strong">{ex.name}</strong></span> },
    { key: "group", label: "Gruppo", sort: ex => ex.muscle_group, render: ex => ex.muscle_group || <span className="dt-none">—</span> },
    { key: "equipment", label: "Attrezzo", sort: ex => equipmentOf(ex), render: ex => equipmentOf(ex) || <span className="dt-none">—</span> },
    usage && !(gymOn && panel) && { key: "use", label: "Chi lo fa", title: "Atleti che lo hanno nella scheda attiva", sort: ex => usedBy(ex).length, first: "desc", render: ex => usedCell(usedBy(ex)) },
    !panel && { key: "instructions", label: "Istruzioni", from: "desk", sort: ex => (ex.instructions ? 1 : 0), first: "desc", render: ex => (ex.instructions ? "Sì" : <span className="dt-none">—</span>) },
    { key: "video", label: "Video", sort: ex => (ex.video_url ? 1 : 0), first: "desc", render: ex => (ex.video_url
      ? <VideoButton className="cell-link" url={ex.video_url} name={ex.name} instructions={ex.instructions} label={`Guarda il video di ${ex.name}`}><PlayCircle size={18} strokeWidth={1.6} aria-hidden="true" /></VideoButton> : <span className="dt-none">—</span>) },
    ...(gymOn ? [{ key: "gym", label: gym.name, sort: ex => here.get(ex.id)?.status, render: ex => { const av = here.get(ex.id); return <span className="gym-cell">{gymMarks(ex, av)}{whyOf(av) && <small>{whyOf(av)}</small>}</span>; } }] : []),
  ].filter(Boolean);
  const pickedRows = shown.filter(ex => picked.includes(ex.id));

  return (
    <section className="hf-page hf-flow editor ex-catalog">
      <Band eyebrow={list ? `${all.length} esercizi` : "Libreria"} title="Catalogo esercizi"
        back={isSolo() ? { to: "/allenamento/scheda", label: "La mia scheda" } : undefined}
        sub={`Li scegli quando scrivi una scheda.${isSolo() ? "" : " Gli atleti vedono video e istruzioni."}`}
        actions={!readOnly && <button className="btn sm on-band primary" type="button" onClick={() => edit(null)}><Plus size={16} strokeWidth={2} aria-hidden="true" />{table ? "Nuovo esercizio" : "Nuovo"}</button>} />

      <SplitView className="ex-split" open={panel} onClose={close} width={460} wide title={editing === "new" ? "Nuovo esercizio" : editing ? "Modifica esercizio" : shownEx?.name}
        detail={editing ? <ExerciseForm key={editing} editing={editing} initial={initial} catalog={all} ownerId={actor.id}
          onSaved={id => { setEditing(null); setViewing(id); reload(); }} />
          : shownEx ? <ExerciseDetail key={shownEx.id} ex={shownEx} usage={usage && (usage.get(shownEx.id) || { athletes: [], programs: 0 })} readOnly={readOnly}
            onEdit={() => edit(shownEx)} onDuplicate={() => edit(shownEx, true)} onMerge={() => setMerge({ ex: shownEx })}
            onArchive={on => archive([shownEx], on)} onDelete={() => setDeleting(shownEx)} /> : null}>
      {/* Zone del corpo in cima: un tocco e restano solo quegli esercizi, un altro tocco e tornano tutti. */}
      {all.length > 0 && (
        <div className="ex-zones" role="group" aria-label="Zona del corpo">
          {AREAS.map(z => (
            <button key={z.name} type="button" className="ex-zone" aria-pressed={area === z.name} onClick={() => { setGroup(""); setArea(area === z.name ? "" : z.name); }}>
              <MuscleFigure area={z.name} zoom size={44} />
              <span>{z.name}<small className="num">{countIn(z.name)}</small></span>
            </button>
          ))}
        </div>
      )}
      <div className="ex-tools">
        <label className="ios-search">
          <Search size={18} strokeWidth={1.75} aria-hidden="true" />
          <input type="search" placeholder="Cerca per nome, gruppo o attrezzo" aria-label="Cerca un esercizio" value={query} onChange={e => setQuery(e.target.value)} />
        </label>
        {/* Nave 13/12: «troppe cose che si aprono e si spostano». Palestra e zona del corpo sono menu come gli altri
            filtri, sulla stessa riga; sotto compare solo quello che serve per la palestra scelta. */}
        <div className="ex-toolbar wrap">
          <Filters items={[
            !isSolo() && { label: "Palestra", icon: Building2, anyLabel: "Nessuna palestra", value: gymId || "", onChange: v => (v === "__gestisci" ? setGymSheet(true) : pickGym(v)),
              options: [...gyms.map(g => ({ value: g.id, label: g.name })), ...(!readOnly ? ["-", { value: "__gestisci", label: gyms.length ? "Gestisci le palestre…" : "Aggiungi una palestra…", action: true }] : [])] },
            { label: "Gruppo", icon: PersonStanding, anyLabel: area && area !== NO_GROUP ? `Tutto: ${area.toLowerCase()}` : "Tutti i gruppi", value: group,
              onChange: g => { setGroup(g); if (g) setArea(areaOf(g)); },
              options: AREAS.filter(x => !area || x.name === area).map(x => ({ label: x.name, children: x.groups.map(g => ({ value: g, label: g, count: all.filter(e => e.muscle_group === g).length })) })) },
            { label: "Attrezzo", icon: Dumbbell, anyLabel: "Qualsiasi attrezzo", value: equipment, onChange: setEquipmentFilter,
              options: EQUIPMENT_MENU.map(o => (o === "-" ? o : o.children ? { ...o, children: o.children.map(eqOption) } : eqOption(o))) },
            // Per completare il catalogo un po' alla volta (Nave 24/12).
            { label: "Video e istruzioni", icon: ClipboardCheck, anyLabel: "Completi e da completare", value: video, onChange: setVideo,
              options: INFOS.map(([value, label]) => ({ value, label, count: all.filter(e => matchesInfo(e, value)).length })) },
            (usage || archived > 0) && { label: "Uso", icon: Users, anyLabel: "Usati e non usati", value: use, onChange: setUse,
              options: [...(usage ? [{ value: "in-uso", label: "Nelle schede attive", count: all.filter(e => usedBy(e).length).length }, { value: "liberi", label: "Non usati adesso", count: all.filter(e => !usedBy(e).length).length }] : []),
                ...(archived > 0 ? [{ value: "archiviati", label: "Archiviati", count: archived }] : [])] },
          ]} />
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
            {use === "archiviati" ? `${shown.length} di ${archived} archiviati` : `${shown.length} di ${all.length} esercizi`}
            <button type="button" className="btn link" onClick={reset}><X size={14} strokeWidth={2} aria-hidden="true" />Togli i filtri</button>
          </p>
        )}
      </div>

      {done && (
        <div className={`notice ex-done${done.error ? " error" : ""}`} role={done.error ? "alert" : "status"}>
          <span>{done.text}</span>
          {done.undo && <button type="button" className="btn link" onClick={done.undo}>Annulla</button>}
          <button type="button" className="icon-btn" aria-label="Chiudi il messaggio" onClick={() => setDone(null)}><X size={16} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
      )}
      {dups.length > 0 && !readOnly && !query && !filtersOn && (
        <div className="notice ex-dups">
          <span>{dups.length === 1 ? `«${dups[0][0].name}» e «${dups[0][1].name}» sembrano lo stesso esercizio.` : `${dups.length} coppie di esercizi sembrano doppioni.`}</span>
          <button type="button" className="btn sm secondary" onClick={() => setMerge({ pairs: true })}>Controlla</button>
        </div>
      )}
      {/* Più righe insieme, da computer e tablet. */}
      {pickedRows.length > 0 && (
        <div className="ex-bulk" role="group" aria-label="Azioni sugli esercizi scelti">
          <strong>{pickedRows.length} {pickedRows.length === 1 ? "scelto" : "scelti"}</strong>
          {use === "archiviati" ? <button type="button" className="btn sm secondary" onClick={() => archive(pickedRows, false)}>Ripristina</button> : (
            <>
              <select className="input" aria-label="Cambia il gruppo muscolare" value="" onChange={e => change(pickedRows.map(x => x.id), { muscle_group: e.target.value }, `Gruppo ${e.target.value} per ${pickedRows.length} esercizi.`)}>
                <option value="" disabled>Gruppo muscolare…</option>
                {AREAS.map(z => <optgroup key={z.name} label={z.name}>{z.groups.map(g => <option key={g}>{g}</option>)}</optgroup>)}
              </select>
              <select className="input" aria-label="Cambia l'attrezzo" value="" onChange={e => change(pickedRows.map(x => x.id), { equipment: e.target.value }, `Attrezzo ${e.target.value} per ${pickedRows.length} esercizi.`)}>
                <option value="" disabled>Attrezzo…</option>
                {EQUIPMENT.map(x => <option key={x}>{x}</option>)}
              </select>
              <button type="button" className="btn sm secondary" onClick={() => archive(pickedRows)}>Archivia</button>
            </>
          )}
          <button type="button" className="btn sm ghost" onClick={() => setPicked([])}>Togli la scelta</button>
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
        <div className="notice">Nessun esercizio con questi filtri.{!readOnly && query.trim() && <> <button type="button" className="btn link" onClick={() => edit(null)}>Crea «{query.trim()}»</button></>}</div>
      )}
      {table && shown.length > 0 && (
        <DataTable label="Esercizi" columns={columns} rows={shown} onOpen={view} activeKey={(editing !== "new" && editing) || shownEx?.id || undefined}
          selected={picked} onSelect={readOnly ? undefined : setPicked} />
      )}
      {!table && shown.length > 0 && sort === "gruppo" && sections(shown).map(([g, items]) => (
        <div key={g} className="ex-section">
          <h3 className="ios-header">{g} <span className="num">{items.length}</span></h3>
          <ul className="ios-group">{items.map(row)}</ul>
        </div>
      ))}
      {!table && shown.length > 0 && sort !== "gruppo" && <ul className="ios-group">{shown.map(row)}</ul>}
      </SplitView>

      <ExerciseMerge what={merge && (merge.pairs ? { pairs: dups } : merge)} catalog={all} usage={usage} onClose={() => setMerge(null)}
        onDistinct={(a, b) => setPrefs({ exerciseDistinct: [...(prefs.exerciseDistinct || []), pairKey(a, b)] })}
        onDone={(kept, gone) => { setMerge(null); setViewing(kept.id); setDone({ text: `«${gone.name}» unito a «${kept.name}».` }); reload(); if (gymId) reloadGymData(); }} />
      <ConfirmSheet open={Boolean(deleting)} title="Eliminare l'esercizio?" text={`«${deleting?.name}» non è mai stato usato in una scheda. Non si può recuperare.`} onConfirm={remove} onClose={() => setDeleting(null)} />

      <GymSheet open={Boolean(gymSheet)} onClose={() => setGymSheet(false)} ownerId={actor.id} gyms={gyms} catalog={all}
        editGym={gymSheet === "attrezzi" ? gym : null}
        onChanged={async () => { const list = await loadGyms(actor.id).catch(() => gyms); setGyms(list); if (gymId && !list.some(g => g.id === gymId)) pickGym(""); else reloadGymData(); }} />
    </section>
  );
}
