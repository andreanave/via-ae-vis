import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  ArrowDown, ArrowUp, Archive, BookOpen, Check, ChevronRight, Copy, Dumbbell, FilePlus2, GripVertical, History, Link2, Link2Off, ListChecks,
  MessageSquareText, NotebookPen, Pencil, Plus, Repeat, SlidersHorizontal, Sparkles, Trash2, TriangleAlert, X, Zap,
} from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { newId } from "../../lib/trainingOutbox.js";
import { WEEKDAYS } from "../../lib/checkinFields.js";
import { todayIso } from "../../lib/format.js";
import { rotationSlots } from "../../lib/trainingRotation.js";
import { exerciseCells, exerciseSummary, moveExercise, moveItem, relabel, supersetLinks, toggleSuperset } from "../../lib/programEdit.js";
import { cloneProgram, emptyExercise, loadCatalog, loadProgram, saveProgram } from "./trainingApi.js";
import WorkoutHistory from "./WorkoutHistory.jsx";
import ExerciseHistory from "./ExerciseHistory.jsx";
import ExercisePicker from "./ExercisePicker.jsx";
import ExerciseSheet from "./ExerciseSheet.jsx";
import GymSheet from "./GymSheet.jsx";
import ProgramVersions from "./ProgramVersions.jsx";
import ProgramImportSheet from "./ProgramImportSheet.jsx";
import { aiToolsStatus } from "../../lib/aiRead.js";
import ChangeNoteSheet from "../coach/ChangeNoteSheet.jsx";
import ReplyAboutSheet from "../messages/ReplyAboutSheet.jsx";
import { loadAthleteGym, loadGymMarks, loadGyms, setAthleteGym } from "./gymApi.js";
import { gymStatus } from "../../lib/gyms.js";
import Band from "../../ui/Band.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import SwipeRow from "../../ui/SwipeRow.jsx";
import useReorder from "../../ui/useReorder.js";
import { keepTogether } from "../../ui/text.js";
import { confirmLeave, useUnsavedGuard } from "../../lib/unsavedGuard.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";

const STATUS = { draft: "Bozza", active: "Attiva", archived: "Archiviata" };
const LETTERS = "ABCDEFGHIJ";
const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

const newProgram = (athleteId, professionalId) => ({
  id: newId(), athlete_id: athleteId, professional_id: professionalId, name: "Nuova scheda", notes: "",
  training_weekdays: [1, 3, 5], status: "draft", starts_on: todayIso(),
  sessions: [{ id: newId(), name: "Seduta A", notes: "", exercises: [] }],
});

// Creatore di schede, rifatto il 5/12 sul modello delle app di allenamento per iPhone:
// le sedute sono schede in alto, gli esercizi righe compatte da trascinare o scorrere,
// ogni dettaglio si apre in un pannello. La scheda si salva dalla barra in basso.
// Corpo libero dal catalogo; Ab roller sempre a corpo libero con resistenza (elastico), come deciso da Nave 10/12.
const bodyweightOf = it => (/ab[ -]?roll/i.test(it.name || "") ? { bodyweight: true, resistance: true }
  : { bodyweight: Boolean(it.bodyweight), resistance: false });

export default function ProgramEditor({ embedded = false }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const actor = useActor();
  // Senza atleta nell'indirizzo è l'atleta autonomo che scrive la propria scheda.
  const self = !id;
  const athleteId = id || actor.id;
  const assisting = actor.assisting;
  const [athlete, setAthlete] = useState(null);
  const [programs, setPrograms] = useState(undefined);
  const [catalog, setCatalog] = useState([]);
  const [draft, setDraft] = useState(null);
  const [original, setOriginal] = useState(null);
  // La scheda lasciata da un coach si usa così com'è: per cambiarla se ne fa una copia.
  const coachs = Boolean(self && draft && draft.professional_id !== actor.id);
  const readOnly = assisting || coachs;
  const [tab, setTab] = useState("program");
  const [state, setState] = useState("idle"); // idle | dirty | saving | saved | error
  const [message, setMessage] = useState("");
  const [si, setSi] = useState(0);
  const [editing, setEditing] = useState(null); // id dell'esercizio aperto
  const [picker, setPicker] = useState(null); // null | "add" | "replace"
  const [sheet, setSheet] = useState(null); // null | "notes" | "session-notes" | "programs" | "gym"
  // Palestra dell'atleta (Nave 10/12): cosa c'è dove si allena, per scegliere gli esercizi possibili.
  const [gyms, setGyms] = useState([]);
  const [gymLink, setGymLink] = useState(null); // { id, gym_id } del collegamento con questo coach
  const [marks, setMarks] = useState(null);
  const [replyAbout, setReplyAbout] = useState(null); // dato della seduta da citare in chat
  const gym = gyms.find(g => g.id === gymLink?.gym_id) || null;

  const loadList = async () => {
    const { data } = await supabase.from("programs").select("id, name, status, starts_on, updated_at")
      .eq("athlete_id", athleteId).order("created_at", { ascending: false });
    setPrograms(data || []);
    return data || [];
  };
  const open = async programId => {
    const p = await loadProgram(programId);
    setOriginal(p); setDraft(structuredClone(p)); setState("idle"); setMessage(""); setSi(0);
  };

  useEffect(() => {
    supabase.from("profiles").select("id, full_name").eq("id", athleteId).maybeSingle().then(({ data }) => setAthlete(data));
    loadCatalog(actor.id).then(setCatalog).catch(() => {});
    loadGyms(actor.id).then(setGyms).catch(() => {});
    loadAthleteGym(athleteId, actor.id).then(setGymLink).catch(() => {});
    loadList().then(list => {
      const first = list.find(p => p.status === "active") || list[0];
      if (first) open(first.id);
    });
  }, [athleteId, actor.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setMarks(null);
    if (gymLink?.gym_id) loadGymMarks(gymLink.gym_id).then(setMarks).catch(() => {});
  }, [gymLink?.gym_id]);
  const chooseGym = async gymId => {
    if (!gymLink) return;
    const before = gymLink;
    setGymLink({ ...gymLink, gym_id: gymId }); setSheet(null);
    try { await setAthleteGym(gymLink.id, gymId); } catch { setGymLink(before); setMessage("Non riesco a salvare la palestra. Riprova."); }
  };
  const missing = ex => gym && gymStatus(marks, ex.exercise_id) === "no";

  useUnsavedGuard(!readOnly && state === "dirty", "la scheda");
  // Nota sul cambio di scheda solo se il coach usa i cambi di scheda (Nave 13/12: Rugge non li usa).
  const [prefs] = useCoachPrefs(actor.id);
  const size = useDesk();
  const dock = size === "desk";
  // Su computer e tablet le impostazioni della scheda stanno in una riga e si aprono quando servono (Nave 24/12):
  // gli esercizi, che si guardano sempre, prendono tutta la larghezza. Una scheda nuova parte con le impostazioni aperte.
  const [settings, setSettings] = useState(null); // null = come serve, poi quello che sceglie il coach
  const update = fn => { setDraft(d => { const next = structuredClone(d); fn(next); return next; }); setState("dirty"); };
  const session = draft?.sessions[Math.min(si, (draft?.sessions.length || 1) - 1)];
  const sIndex = draft ? Math.min(si, draft.sessions.length - 1) : 0;
  const exList = session?.exercises || [];
  const links = useMemo(() => supersetLinks(exList), [exList]);
  const editingEx = exList.find(e => e.id === editing) || null;
  const editIndex = exList.findIndex(e => e.id === editing);

  const updateExercises = fn => update(d => { d.sessions[sIndex].exercises = fn(d.sessions[sIndex].exercises); });
  // Dopo uno spostamento si annuncia la nuova posizione (lettori di schermo) con il superset se c'è.
  const [moved, setMoved] = useState("");
  const exRef = useRef(exList);
  exRef.current = exList;
  const moveTo = (from, to) => {
    const list = exRef.current;
    const id = list[from]?.id;
    const next = moveExercise(list, from, to);
    if (next === list) return from;
    exRef.current = next;
    updateExercises(() => next);
    const at = next.findIndex(e => e.id === id);
    const ex = next[at];
    setMoved(`${ex.name || "Esercizio"} ora è ${at + 1}° di ${next.length}${ex.group_label ? `, superset ${ex.group_label}` : ""}.`);
    return at;
  };
  // Spostare non cambia mai i superset: il gruppo si muove come blocco (vedi moveExercise).
  const reorder = useReorder((from, to) => moveTo(from, to));

  const save = async () => {
    setState("saving"); setMessage("");
    try {
      await saveProgram(draft, original);
      const fresh = await loadProgram(draft.id);
      setOriginal(fresh); setDraft(structuredClone(fresh)); setState("saved");
      await loadList();
      return true;
    } catch {
      setState("error"); setMessage("Non riesco a salvare la scheda. Controlla la connessione e riprova.");
      return false;
    }
  };
  const activate = async () => {
    if (state === "dirty" && !(await save())) return;
    const { error } = await supabase.rpc("activate_program", { program: draft.id });
    if (error) { setMessage("Non riesco ad attivare la scheda."); return; }
    await open(draft.id); await loadList();
    setMessage(self ? "Scheda attiva: la trovi in Allenamento. La precedente è archiviata." : "Scheda attiva: l'atleta la vede da subito. La precedente è archiviata.");
    if (prefs.planChangesProgram && !self) setSheet("change-note");
  };
  const archive = async () => {
    const { error } = await supabase.from("programs").update({ status: "archived", updated_at: new Date().toISOString() }).eq("id", draft.id);
    if (!error) { await open(draft.id); await loadList(); }
  };
  const startNew = source => {
    const p = source ? cloneProgram(source) : newProgram(athleteId, actor.id);
    p.professional_id = actor.id;
    setOriginal(null); setDraft(p); setState("dirty"); setTab("program"); setMessage(""); setSi(0);
  };
  // Scheda letta da foto, PDF o testo (Nave 21/12): sempre una bozza nuova.
  const [canImport, setCanImport] = useState(false);
  useEffect(() => { if (!readOnly) aiToolsStatus().then(s => setCanImport(Boolean(s.program_ok))); }, [readOnly]);
  const useImported = ({ name, sessions, added }) => {
    if (added.length) setCatalog(list => [...list, ...added].sort((a, b) => a.name.localeCompare(b.name, "it")));
    startNew(null);
    setDraft(d => ({ ...d, name, sessions }));
    setSheet(null);
  };
  const discard = () => { if (original) { setDraft(structuredClone(original)); setState("idle"); } };

  const addPicked = (items, asSuperset) => updateExercises(list => {
    const added = items.map(it => ({
      ...emptyExercise(), name: it.name, exercise_id: it.exercise_id, ...bodyweightOf(it),
      load: bodyweightOf(it).bodyweight ? "Corpo libero" : "",
    }));
    const all = [...list, ...added];
    const l = supersetLinks(list).concat(added.map((_, k) => asSuperset && k > 0));
    return relabel(all, l);
  });
  const replaceWith = ([it]) => updateExercises(list => list.map(e => (e.id === editing
    ? { ...e, name: it.name, exercise_id: it.exercise_id, ...bodyweightOf(it), video_url: "" } : e)));
  const duplicateEx = id => updateExercises(list => {
    const i = list.findIndex(e => e.id === id);
    const copy = { ...structuredClone(list[i]), id: newId() };
    const l = supersetLinks(list);
    const inSuperset = Boolean(l[i] || l[i + 1]);
    return relabel([...list.slice(0, i + 1), copy, ...list.slice(i + 1)], [...l.slice(0, i + 1), inSuperset, ...l.slice(i + 1)]);
  });
  const deleteEx = id => {
    updateExercises(list => {
      const i = list.findIndex(e => e.id === id);
      const l = supersetLinks(list);
      return relabel(list.filter(e => e.id !== id), l.filter((_, k) => k !== i).map((v, k) => k > 0 && v));
    });
    if (editing === id) setEditing(null);
  };
  const exMenu = (ex, i) => [
    { label: "Modifica", icon: Pencil, onSelect: () => setEditing(ex.id) },
    { label: "Duplica", icon: Copy, onSelect: () => duplicateEx(ex.id) },
    i > 0 && { label: links[i] ? "Togli dal superset" : "Superset con il precedente", icon: links[i] ? Link2Off : Link2, onSelect: () => updateExercises(list => toggleSuperset(list, i)) },
    { label: "Sposta su", icon: ArrowUp, disabled: i === 0, onSelect: () => moveTo(i, i - 1) },
    { label: "Sposta giù", icon: ArrowDown, disabled: i === exList.length - 1, onSelect: () => moveTo(i, i + 1) },
    "-",
    { label: "Elimina", icon: Trash2, danger: true, onSelect: () => deleteEx(ex.id) },
  ];

  const addSession = () => {
    update(d => {
      const id = newId();
      d.sessions.push({ id, name: `Seduta ${LETTERS[d.sessions.length] || d.sessions.length + 1}`, notes: "", exercises: [] });
      if (d.rotation?.length) d.rotation.push(id);
    });
    setSi(draft.sessions.length);
  };
  const sessionMenu = [
    { label: "Note della seduta", icon: NotebookPen, onSelect: () => setSheet("session-notes") },
    { label: "Duplica seduta", icon: Copy, onSelect: () => { update(d => { const s = structuredClone(d.sessions[sIndex]); s.id = newId(); s.name = `${s.name} (copia)`; s.exercises = s.exercises.map(e => ({ ...e, id: newId() })); d.sessions.splice(sIndex + 1, 0, s); }); setSi(sIndex + 1); } },
    { label: "Sposta a sinistra", icon: ArrowUp, disabled: sIndex === 0, onSelect: () => { update(d => { d.sessions = moveItem(d.sessions, sIndex, sIndex - 1); }); setSi(sIndex - 1); } },
    { label: "Sposta a destra", icon: ArrowDown, disabled: !draft || sIndex === draft.sessions.length - 1, onSelect: () => { update(d => { d.sessions = moveItem(d.sessions, sIndex, sIndex + 1); }); setSi(sIndex + 1); } },
    { label: "Ripeti nella settimana", hint: "La stessa seduta torna un altro giorno", icon: Repeat, onSelect: () => update(d => {
      d.rotation = [...(d.rotation?.length ? d.rotation : d.sessions.map(x => x.id)), d.sessions[sIndex].id];
    }) },
    "-",
    { label: "Elimina seduta", icon: Trash2, danger: true, disabled: !draft || draft.sessions.length < 2, onSelect: () => { update(d => {
      const [gone] = d.sessions.splice(sIndex, 1);
      if (d.rotation) d.rotation = d.rotation.filter(id => id !== gone.id);
    }); setSi(Math.max(0, sIndex - 1)); } },
  ];
  const programMenu = [
    programs?.length > 0 && { label: "Tutte le schede", hint: self ? `${programs.length} in tutto` : `${programs.length} per questo atleta`, icon: ListChecks, onSelect: () => setSheet("programs") },
    !assisting && { label: "Nuova scheda", icon: FilePlus2, onSelect: () => startNew(null) },
    !assisting && canImport && { label: "Compila da foto o testo", hint: "Una scheda che hai già, letta con l'IA", icon: Sparkles, onSelect: () => setSheet("import") },
    !assisting && original && { label: "Duplica scheda", hint: "Per il blocco successivo", icon: Copy, onSelect: () => startNew(original) },
    original && { label: "Storico modifiche", hint: "Cosa è cambiato e quando", icon: History, onSelect: () => setSheet("versions") },
    { label: "Libreria esercizi", icon: BookOpen, onSelect: () => navigate(self ? "/allenamento/esercizi" : "/esercizi") },
    !readOnly && !self && { label: "Metodiche che uso", hint: "Spegnile, riscrivile o aggiungi le tue", icon: SlidersHorizontal, onSelect: async () => { if (await confirmLeave()) navigate("/metodo?sez=allenamento"); } },
    !readOnly && draft && "-",
    !readOnly && draft && draft.status !== "active" && { label: "Salva e attiva", icon: Zap, onSelect: activate },
    !readOnly && !self && prefs.planChangesProgram && draft && draft.status === "active" && { label: "Nota per l'atleta sul cambio", hint: "La legge in cima all'allenamento", icon: MessageSquareText, onSelect: () => setSheet("change-note") },
    !readOnly && draft && draft.status === "active" && { label: "Archivia", icon: Archive, onSelect: archive },
  ];

  // Rotazione con sedute ripetute (Push lunedì e giovedì): giorno della settimana di ogni posto, se tornano i conti.
  const rotation = useMemo(() => {
    if (!draft) return { slots: [], days: [], repeats: false };
    const slots = rotationSlots(draft.sessions.map((x, i) => ({ ...x, position: i })), draft);
    const week = WEEK_ORDER.filter(d => draft.training_weekdays.includes(d));
    return { slots, days: slots.length === week.length ? week : [], repeats: slots.length > draft.sessions.length };
  }, [draft]);

  const settingsOpen = settings ?? Boolean(draft && !original);

  // Sul computer l'esercizio si modifica nella colonna accanto: si passa al successivo con un clic, senza chiudere.
  const exerciseSheet = (
    <ExerciseSheet key={editing || "none"} dock={dock} open={Boolean(editingEx) && picker === null} exercise={editingEx} catalog={catalog} readOnly={readOnly}
      onChange={patch => updateExercises(list => list.map((e, k) => (k === editIndex ? { ...e, ...patch } : e)))}
      onClose={() => setEditing(null)} onReplace={() => setPicker("replace")}
      onDuplicate={() => { duplicateEx(editing); setEditing(null); }} onDelete={() => deleteEx(editing)} />
  );
  const statusPill = draft && <span className={`status-chip ${draft.status || "draft"}`}>{STATUS[draft.status] || "Bozza"}</span>;
  const head = embedded ? (
    <div className="pe-head">
      <div className="pe-title">
        <span className="hf-date">Scheda</span>
        <h2>{draft?.name || "Allenamento"}</h2>
      </div>
      {statusPill}
      <Menu items={programMenu} label="Azioni della scheda" />
    </div>
  ) : (
    <Band back={self ? { to: "/allenamento", label: "Allenamento" } : { to: `/atleti/${athleteId}`, label: athlete?.full_name || "Atleta" }} eyebrow="Scheda" title={draft?.name || "Allenamento"} flat
      actions={<>{statusPill}<Menu items={programMenu} label="Azioni della scheda" buttonClass="icon-btn on-band" /></>} />
  );

  return (
    <section className={embedded ? "pe pe-embedded" : "hf-page hf-flow pe"}>
      {head}

      <div role="tablist" className="seg pe-tabs">
        <button type="button" role="tab" aria-selected={tab === "program"} className="seg-btn" onClick={() => setTab("program")}>Scheda</button>
        <button type="button" role="tab" aria-selected={tab === "history"} className="seg-btn" onClick={() => setTab("history")}>Sedute svolte</button>
        <button type="button" role="tab" aria-selected={tab === "exercises"} className="seg-btn" onClick={() => setTab("exercises")}>Esercizi</button>
      </div>

      {tab === "exercises" && <div className="hf-card"><ExerciseHistory athleteId={athleteId} /></div>}

      {tab === "history" && <div className="hf-card"><WorkoutHistory athleteId={athleteId} hideWarmups checkReps deletable={!assisting} onReply={assisting || self ? undefined : setReplyAbout} coachId={assisting || self ? null : actor.id} /></div>}

      {tab === "program" && programs === undefined && <p className="muted">Caricamento…</p>}
      {tab === "program" && programs?.length === 0 && !draft && (
        <div className="pe-empty">
          <p>{self ? "Non hai ancora una scheda. Scrivila a mano oppure caricala da una foto, un PDF o un testo." : <>Nessuna scheda per {athlete?.full_name || "questo atleta"}.</>}</p>
          {!readOnly && <button type="button" className="btn" onClick={() => startNew(null)}><Plus size={18} strokeWidth={2} aria-hidden="true" />Crea la prima scheda</button>}
          {!readOnly && canImport && <button type="button" className="btn secondary" onClick={() => setSheet("import")}><Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />Compila da foto o testo</button>}
        </div>
      )}

      {tab === "program" && draft && (
        <>
          {message && <div className={`notice${state === "error" ? " error" : ""}`} role="status">{message}</div>}
          <p className="sr-only" aria-live="polite">{moved}</p>
          {coachs && !assisting && (
            <div className="notice" role="note">
              <p style={{ margin: 0 }}>Questa scheda l'ha scritta un coach. Puoi continuare a usarla; per cambiarla fanne una copia tua.</p>
              <button type="button" className="btn secondary" style={{ marginTop: "0.75rem" }} onClick={() => startNew(original)}>
                <Copy size={18} strokeWidth={1.75} aria-hidden="true" />Fanne una copia</button>
            </div>
          )}

          {size !== "phone" && (
            <div className="pe-summary">
              <dl>
                <div><dt>Giorni</dt><dd>{WEEK_ORDER.filter(d => draft.training_weekdays.includes(d)).map(d => WEEKDAYS[d].slice(0, 3)).join(", ") || "da scegliere"}</dd></div>
                <div><dt>Ordine</dt><dd>{rotation.slots.map(x => x.name).join(", ")}</dd></div>
                {gymLink && <div><dt>Palestra</dt><dd>{gym ? gym.name : "nessuna"}</dd></div>}
                {draft.notes && <div className="notes"><dt>Note</dt><dd>{draft.notes}</dd></div>}
              </dl>
              <button type="button" className="btn ghost sm" aria-expanded={settingsOpen} aria-controls="pe-settings" onClick={() => setSettings(!settingsOpen)}>
                <SlidersHorizontal size={16} strokeWidth={1.75} aria-hidden="true" />{settingsOpen ? "Chiudi" : "Impostazioni"}
              </button>
            </div>
          )}
          <div className={`pe-layout${dock && editingEx && picker === null ? " docked" : ""}`}>
          {(size === "phone" || settingsOpen) && <div className="pe-side" id="pe-settings">
          <ul className="ios-group">
            <li className="ios-row">
              <label className="ios-label" htmlFor="p-name">Nome</label>
              <input id="p-name" className="ios-input strong" readOnly={readOnly} value={draft.name} onChange={e => update(d => { d.name = e.target.value; })} />
            </li>
            {gymLink && (
              <li>
                <button type="button" className="ios-row" onClick={() => setSheet("gym")} disabled={readOnly}>
                  <Dumbbell size={18} strokeWidth={1.75} className="pe-gym-icon" aria-hidden="true" />
                  <span className="ios-label">Palestra<small>{gym ? [gym.city, "vale per tutte le schede"].filter(Boolean).join(" · ") : "Abbinala per vedere quali esercizi ci sono"}</small></span>
                  <span className="ios-value">{gym ? gym.name : "Nessuna"}</span>
                  {!readOnly && <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />}
                </button>
              </li>
            )}
            <li className="ios-row stacked">
              <span className="ios-label">Giorni di allenamento<small>Le sedute si alternano in ordine; un giorno saltato slitta al successivo.</small></span>
              <div className="pe-days" role="group" aria-label="Giorni di allenamento">
                {WEEK_ORDER.map(d => {
                  const on = draft.training_weekdays.includes(d);
                  return (
                    <button key={d} type="button" aria-pressed={on} aria-label={WEEKDAYS[d]} disabled={readOnly} className="pe-day"
                      onClick={() => update(p => { p.training_weekdays = on ? p.training_weekdays.filter(x => x !== d) : [...p.training_weekdays, d].sort(); })}>
                      {WEEKDAYS[d].slice(0, 1)}
                    </button>
                  );
                })}
              </div>
            </li>
            {/* Ordine dei giorni di allenamento (Nave 13/12): 1° giorno = Upper 1, 2° = Lower 1… Le sedute possono
                ripetersi (2 sedute a rotazione 4 volte) o essere più dei giorni (A-B-C-D-E con 4 allenamenti a settimana):
                è un ciclo continuo, si riparte sempre da dove l'atleta è rimasto. */}
            <li className="ios-row stacked">
              <span className="ios-label">Ordine dei giorni di allenamento
                <small>{rotation.days.length
                  ? "Con i giorni scelti sopra ogni seduta cade nel suo giorno della settimana."
                  : `Ciclo continuo: ${rotation.slots.length} ${rotation.slots.length === 1 ? "seduta" : "sedute"} su ${draft.training_weekdays.length} giorni a settimana, si riparte da dove ${self ? "sei" : "l'atleta è"} rimasto.`}</small>
              </span>
              <ol className="pe-cycle" aria-label="Ordine dei giorni di allenamento">
                {rotation.slots.map((slot, i) => (
                  <li key={`${slot.id}-${i}`} className="pe-cycle-row">
                    <span className="pe-cycle-n num">{i + 1}°</span>
                    <select className="ios-select" aria-label={`Seduta del ${i + 1}° giorno di allenamento`} disabled={readOnly} value={slot.id}
                      onChange={e => { const id = e.target.value; update(d => { const ids = rotation.slots.map(x => x.id); ids[i] = id; d.rotation = ids; }); }}>
                      {draft.sessions.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
                    </select>
                    {rotation.days[i] != null && <small className="pe-cycle-day">{WEEKDAYS[rotation.days[i]]}</small>}
                    {!readOnly && rotation.slots.length > 1 && (
                      <button type="button" className="pe-rot-x" aria-label={`Togli il ${i + 1}° giorno`}
                        onClick={() => update(d => { d.rotation = rotation.slots.map(x => x.id).filter((_, j) => j !== i); })}>
                        <X size={14} strokeWidth={2.25} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ol>
              {!readOnly && (
                <div className="pe-cycle-tools">
                  <button type="button" className="btn ghost sm" onClick={() => update(d => { const ids = rotation.slots.map(x => x.id); d.rotation = [...ids, d.sessions[ids.length % d.sessions.length].id]; })}>
                    <Plus size={16} strokeWidth={2} aria-hidden="true" />Aggiungi un giorno
                  </button>
                  {draft.rotation?.length > 0 && (
                    <button type="button" className="btn link" onClick={() => update(d => { d.rotation = null; })}>Una volta ciascuna, in ordine</button>
                  )}
                </div>
              )}
            </li>
            <li>
              <button type="button" className="ios-row" onClick={() => setSheet("notes")}>
                <span className="ios-label">{self ? "Note della scheda" : "Note per l'atleta"}<small>{draft.notes ? draft.notes.slice(0, 80) + (draft.notes.length > 80 ? "…" : "") : "Nessuna nota"}</small></span>
                <ChevronRight size={18} strokeWidth={1.75} className="ios-chevron" aria-hidden="true" />
              </button>
            </li>
          </ul>
          </div>}

          <div className="pe-work">
          <div className="pe-sessions">
            <div className="pe-session-tabs" role="tablist" aria-label="Sedute">
              {draft.sessions.map((s, i) => (
                <button key={s.id} type="button" role="tab" aria-selected={i === sIndex} className="pe-session-tab" onClick={() => setSi(i)}>
                  <span className="pe-letter">{LETTERS[i] || i + 1}</span>
                  <span className="pe-session-name">{s.name.replace(/^Seduta\s+[A-J]\s*[·-]?\s*/i, "") || s.name}</span>
                  <small>{s.exercises.length}</small>
                </button>
              ))}
              {!readOnly && <button type="button" className="pe-session-tab add" onClick={addSession} aria-label="Aggiungi seduta"><Plus size={18} strokeWidth={2} aria-hidden="true" /></button>}
            </div>
          </div>

          {session && (
            <div className="pe-session">
              <div className="pe-session-head">
                <input className="pe-session-input" aria-label="Nome della seduta" readOnly={readOnly} value={session.name}
                  onChange={e => update(d => { d.sessions[sIndex].name = e.target.value; })} />
                {!readOnly && <Menu items={sessionMenu} label="Azioni della seduta" />}
              </div>
              {session.notes && <button type="button" className="pe-session-notes" onClick={() => setSheet("session-notes")}>{session.notes}</button>}

              {dock && exList.length > 0 && (
                <div className={`pe-cols-head${readOnly ? " no-grip" : ""}`} aria-hidden="true">
                  <span>Esercizio</span><span>Serie</span><span>Rip.</span><span className="c-load">Carico</span><span>RIR</span><span>TUT</span><span>Rec.</span><span className="c-note">Note</span>
                </div>
              )}
              <ol className={`pe-list${reorder.dragging ? " sorting" : ""}`}>
                {exList.map((ex, i) => (
                  <li key={ex.id} {...reorder.itemProps(i)} className={`pe-item${dock && ex.id === editing ? " on" : ""}${links[i] ? " linked" : ""}${links[i + 1] ? " link-next" : ""}`}>
                    <SwipeRow disabled={readOnly || reorder.dragging} actions={[
                      { label: "Duplica", icon: Copy, tone: "neutral", onSelect: () => duplicateEx(ex.id) },
                      { label: "Elimina", icon: Trash2, tone: "danger", onSelect: () => deleteEx(ex.id) },
                    ]}>
                      <div className="pe-row">
                        {!readOnly && (
                          <button type="button" className="pe-grip" data-no-swipe aria-label={`Trascina per spostare ${ex.name || "l'esercizio"} (frecce su e giù)`} {...reorder.handleProps(i)}>
                            <GripVertical size={18} strokeWidth={1.75} aria-hidden="true" />
                          </button>
                        )}
                        <button type="button" className="pe-main" onClick={() => setEditing(ex.id)}>
                          {ex.group_label && <span className="pe-group">{ex.group_label}</span>}
                          <span className="pe-text">
                            <strong>{ex.name || "Esercizio senza nome"}</strong>
                            {dock ? <small className="pe-method">{exerciseCells(ex).method}</small> : <small>{keepTogether(exerciseSummary(ex))}</small>}
                            {missing(ex) && <small className="pe-gym-miss"><TriangleAlert size={13} strokeWidth={2} aria-hidden="true" />Non c'è a {gym.name}</small>}
                            {(ex.notes || ex.film) && <small className="pe-extra" title={ex.notes || undefined}>{[ex.notes, ex.film && `Filmare: ${ex.film}`].filter(Boolean).join(" · ")}</small>}
                          </span>
                          {dock && <ExerciseCells ex={ex} />}
                        </button>
                        {!readOnly && <Menu items={exMenu(ex, i)} label={`Azioni per ${ex.name || "l'esercizio"}`} />}
                      </div>
                    </SwipeRow>
                  </li>
                ))}
              </ol>
              {exList.length === 0 && <p className="pe-hint">Nessun esercizio in questa seduta.</p>}
              {!readOnly && (
                <button type="button" className="pe-add" onClick={() => setPicker("add")}>
                  <Plus size={20} strokeWidth={2} aria-hidden="true" />Aggiungi esercizio
                </button>
              )}
              {!readOnly && exList.length > 1 && <p className="pe-hint">{dock ? "Trascina la maniglia per riordinare; le altre azioni sono nel menu «…» della riga." : "Tieni premuta la maniglia per riordinare, scorri una riga a sinistra per duplicarla o eliminarla."}</p>}
            </div>
          )}
          </div>
          {dock && exerciseSheet}
          </div>

          {!readOnly && (state === "dirty" || state === "saving" || state === "error" || !original) && (
            <div className="pe-savebar" role="region" aria-label="Salvataggio">
              <span>{state === "saving" ? "Salvataggio…" : original ? "Modifiche non salvate" : "Scheda nuova, non ancora salvata"}</span>
              {original && state !== "saving" && <button type="button" className="btn ghost sm" onClick={discard}>Annulla</button>}
              <button type="button" className="btn sm" onClick={save} disabled={state === "saving" || !draft.sessions.length}><Check size={18} strokeWidth={2} aria-hidden="true" />Salva</button>
            </div>
          )}
          {!readOnly && state === "saved" && draft.status !== "active" && (
            <div className="pe-savebar ok" role="status">
              <span>Scheda salvata come bozza</span>
              <button type="button" className="btn sm" onClick={activate}><Zap size={18} strokeWidth={2} aria-hidden="true" />{self ? "Attiva" : "Attiva per l'atleta"}</button>
            </div>
          )}
        </>
      )}

      <ExercisePicker open={picker !== null} catalog={catalog} gym={gym && { name: gym.name, marks }} multi={picker === "add"} title={picker === "replace" ? "Cambia esercizio" : "Aggiungi esercizi"}
        startGroup={picker === "replace" ? catalog.find(c => c.id === editingEx?.exercise_id)?.muscle_group : null}
        onClose={() => setPicker(null)} onPick={(items, ss) => (picker === "replace" ? replaceWith(items) : addPicked(items, ss))} />

      {!dock && exerciseSheet}
      <ProgramImportSheet open={sheet === "import"} onClose={() => setSheet(null)} catalog={catalog} ownerId={actor.id} athleteName={athlete?.full_name} bodyweightOf={bodyweightOf} onUse={useImported} />

      <Sheet open={sheet === "notes"} onClose={() => setSheet(null)} title={self ? "Note della scheda" : "Note per l'atleta"}>
        <div className="ios-form">
          <textarea className="ios-area big" rows={8} autoFocus readOnly={readOnly} placeholder="Indicazioni generali sulla scheda" value={draft?.notes || ""}
            onChange={e => update(d => { d.notes = e.target.value; })} />
          <button type="button" className="btn block" onClick={() => setSheet(null)}>Fatto</button>
        </div>
      </Sheet>
      <Sheet open={sheet === "session-notes"} onClose={() => setSheet(null)} title={session ? `Note · ${session.name}` : "Note della seduta"}>
        <div className="ios-form">
          <textarea className="ios-area big" rows={6} autoFocus readOnly={readOnly} placeholder="Riscaldamento, indicazioni…" value={session?.notes || ""}
            onChange={e => update(d => { d.sessions[sIndex].notes = e.target.value; })} />
          <button type="button" className="btn block" onClick={() => setSheet(null)}>Fatto</button>
        </div>
      </Sheet>
      <ReplyAboutSheet about={replyAbout} onClose={() => setReplyAbout(null)} athleteId={athleteId} professionalId={actor.id} />
      <ChangeNoteSheet open={sheet === "change-note"} onClose={() => setSheet(null)} refId={draft?.id} what="scheda" readOnly={readOnly} />
      <GymSheet open={sheet === "gym"} onClose={() => setSheet(null)} ownerId={actor.id} gyms={gyms} currentId={gymLink?.gym_id || null}
        athleteName={athlete?.full_name} onChoose={chooseGym} onChanged={() => loadGyms(actor.id).then(setGyms)} />
      <ProgramVersions open={sheet === "versions"} programId={original?.id} onClose={() => setSheet(null)} />
      <Sheet open={sheet === "programs"} onClose={() => setSheet(null)} title={self ? "Le mie schede" : "Schede dell'atleta"}>
        <ul className="ios-group">
          {(programs || []).map(p => (
            <li key={p.id}>
              <button type="button" className="ios-row" onClick={() => { setSheet(null); open(p.id); }}>
                <span className="ios-label">{p.name}<small>Dal {p.starts_on ? new Date(p.starts_on).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" }) : "—"}</small></span>
                <span className={`status-chip ${p.status}`}>{STATUS[p.status]}</span>
                {draft?.id === p.id && <Check size={18} strokeWidth={2} className="ios-check" aria-label="Aperta" />}
              </button>
            </li>
          ))}
        </ul>
      </Sheet>
    </section>
  );
}

// Computer: i numeri dell'esercizio in colonne, come in un foglio (23/12). Più righe di serie = più righe nella cella.
function ExerciseCells({ ex }) {
  const { rows, rest } = exerciseCells(ex);
  const col = (key, name, cls) => (
    <span className={`pe-cell num${cls ? ` ${cls}` : ""}`}>
      {rows.map((r, i) => <span key={i}><span className="sr-only">{name} </span>{r[key] || <i aria-label="non indicato">–</i>}</span>)}
    </span>
  );
  return (
    <>
      {col("sets", "Serie")}{col("reps", "Ripetizioni")}{col("load", "Carico", "c-load")}{col("rir", "RIR", "c-rir")}{col("tempo", "TUT", "c-tut")}
      <span className="pe-cell num"><span className="sr-only">Recupero </span>{rest || <i aria-label="non indicato">–</i>}</span>
      <span className="pe-cell c-note">{[ex.notes, ex.film && `Filmare: ${ex.film}`].filter(Boolean).join(" · ")}</span>
    </>
  );
}
