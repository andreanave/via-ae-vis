import { scrollToY } from "../../lib/scroller.js";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { newId } from "../../lib/trainingOutbox.js";
import { groupBlocks, manualRestRunning, previousNote, previousSets, setTarget, suggestedSet } from "../../lib/trainingRotation.js";
import { progressionFor, repsCheck, repsGoal, rmMethod } from "../../lib/progression.js";
import { unlockAudio, useWakeLock } from "../../lib/gymSignals.js";
import { parseNumber } from "../checkin/FieldInput.jsx";
import { useTrainingData } from "./useTrainingData.js";
import RestTimer, { FreeTimerButton, TimerSettingsButton, readRest, writeRest } from "./RestTimer.jsx";
import SyncNotice from "./SyncNotice.jsx";
import MachineSettings from "./MachineSettings.jsx";
import AskCoach, { VideoSent } from "./AskCoach.jsx";
import { MAX_WARMUP, lastWarmupCount, warmupPlan } from "../../lib/warmup.js";
import { exerciseRows, restLabel, restShort } from "../../lib/programEdit.js";
import WorkoutSupplements from "./WorkoutSupplements.jsx";
import { formatDay, todayIso } from "../../lib/format.js";
import { readActiveWorkout, writeActiveWorkout } from "../../app/sections.js";
import { ArrowLeft, ArrowRight, ArrowUp, CalendarCheck, Check, Info, Minus, Pencil, PlayCircle, Plus, Timer, Trash2, Video, X, Zap } from "lucide-react";
import SetSwipe from "./SetSwipe.jsx";
import { ApproachText, MethodInfoProvider, MethodLink } from "./MethodInfo.jsx";
import { blockMethod, methodById } from "../../lib/trainingMethods.js";
import { addBonusItem, bonusExercises, bonusItems } from "../../lib/bonusSession.js";
import ExercisePicker from "./ExercisePicker.jsx";
import LimbSettings from "./LimbSettings.jsx";
import { CarriedNotes, TodayNote } from "./ExerciseNotes.jsx";
import { usePinnedNotes } from "./usePinnedNotes.js";
import { VideoButton } from "./ExerciseVideo.jsx";
import EndCheck, { useVideosSent } from "./EndCheck.jsx";
import { closingTime, isLate, lateDoneAt, missingItems } from "../../lib/lateWorkout.js";
import { isTimedSet } from "../../lib/timedSets.js";
import { limbAdvice, limbCheck, repsText } from "../../lib/unilateral.js";
import PickerInput from "../../ui/PickerInput.jsx";
import { isAlone } from "../../lib/soloState.js";

const num = v => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));
// Ora "hh:mm" di un istante salvato, e lo stesso giorno con un'altra ora (per correggere inizio e fine).
const hhmm = iso => { if (!iso) return ""; const d = new Date(iso); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const longDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const withTime = (iso, day, value) => {
  const [h, m] = value.split(":").map(Number);
  const d = iso ? new Date(iso) : new Date(`${day}T12:00:00`);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};
// Invio sul tastierino: passa al campo dopo (kg → rip. → serie dopo), come le frecce di Rep Count.
const focusNext = e => {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const all = [...document.querySelectorAll(".gym .gym-input:not([readonly])")];
  const next = all[all.indexOf(e.currentTarget) + 1];
  if (next) next.focus(); else e.currentTarget.blur();
};

// Seduta in palestra: funziona senza rete, salva ogni serie sul telefono e la invia appena può.
export default function GymSession() {
  const { workoutId } = useParams();
  const actor = useActor();
  const navigate = useNavigate();
  const data = useTrainingData(actor.id);
  const { outbox } = data;
  const [entry, setEntry] = useState(() => outbox.get(workoutId));
  const [rest, setRestState] = useState(readRest);
  const [noteOpen, setNoteOpen] = useState({});
  const [infoOpen, setInfoOpen] = useState({});
  const [confirmEnd, setConfirmEnd] = useState(false);
  // Il telefono non è riuscito a scrivere l'ultima modifica (spazio pieno): resta in memoria finché non riesce.
  const [unsaved, setUnsaved] = useState(() => outbox.unsaved());
  const [finishError, setFinishError] = useState("");
  const [step, setStep] = useState(null);
  // Proposte di aumento del carico accettate ("yes") o rifiutate ("no") in questa seduta, per esercizio.
  const progKey = `vav.progressione.${workoutId}`;
  const [progChoice, setProgChoiceState] = useState(() => { try { return JSON.parse(localStorage.getItem(progKey) || "{}"); } catch { return {}; } });
  const setProgChoice = (exId, value) => setProgChoiceState(cur => {
    const next = { ...cur, [exId]: value };
    try { localStorage.setItem(progKey, JSON.stringify(next)); } catch { /* solo in memoria */ }
    return next;
  });
  const timer = useRef(null);
  const readOnly = actor.remote || entry?.workout?.status === "done";
  // Allenamento bonus (Nave 19/12 sera): la stessa seduta, ma gli esercizi li sceglie l'atleta man mano.
  const isBonus = Boolean(entry?.workout?.bonus);
  const pins = usePinnedNotes(actor.id, readOnly);
  const [suppsLeft, setSuppsLeft] = useState([]);
  const hasFilm = Boolean(data.program?.sessions.find(x => x.id === entry?.workout?.session_id)?.exercises.some(e => e.film));
  // Riletti a ogni cambio di passo: il video si segnala dall'esercizio e poi si torna alla chiusura.
  const videosSent = useVideosSent(actor.id, entry?.workout?.performed_on, hasFilm && !readOnly, step);
  const [picker, setPicker] = useState(false);
  const [pickCatalog, setPickCatalog] = useState([]);
  useEffect(() => {
    if (!isBonus) return;
    supabase.from("exercises").select("*").order("name")
      .then(({ data: rows }) => setPickCatalog(rows || []), () => {});
  }, [isBonus]);
  // Bonus appena iniziato: si apre subito la scelta del primo esercizio.
  const askedFirst = useRef(false);
  const bonusEmpty = isBonus && entry?.workout?.status === "in_progress" && !actor.remote
    && bonusItems(entry.workout, entry.sets).length === 0;
  useEffect(() => { if (bonusEmpty && !askedFirst.current) { askedFirst.current = true; setPicker(true); } }, [bonusEmpty]);
  // La scheda Allenamento della barra riporta qui finché la seduta è aperta (Nave 10/12).
  const wStatus = entry?.workout?.status;
  useEffect(() => {
    if (actor.remote || !wStatus) return;
    const here = `/allenamento/${isBonus ? "bonus" : "seduta"}/${workoutId}`;
    if (wStatus === "in_progress") writeActiveWorkout(actor.id, here);
    else if (readActiveWorkout(actor.id) === here) writeActiveWorkout(actor.id, null);
  }, [wStatus, workoutId, actor.id, actor.remote, isBonus]);

  // Seduta aperta su un altro dispositivo: la scarica e la mette nella coda locale.
  useEffect(() => {
    if (entry) return;
    (async () => {
      const { data: w } = await supabase.from("workout_logs").select("*").eq("id", workoutId).maybeSingle();
      if (!w) { setEntry(null); return; }
      const { data: sets } = await supabase.from("set_logs").select("*").eq("workout_id", workoutId);
      if (actor.remote || w.status !== "in_progress") {
        setEntry({ workout: w, sets: Object.fromEntries((sets || []).map(s => [s.id, s])) });
        return;
      }
      outbox.putWorkout(w);
      for (const s of sets || []) outbox.putSet(workoutId, s);
      setEntry(outbox.get(workoutId));
    })().catch(() => setEntry(null));
  }, [workoutId]);

  const setRest = useCallback(value => { writeRest(value); setRestState(value); }, []);
  // Dopo ogni modifica: la schermata rilegge la coda e lo stato del salvataggio sul telefono.
  const refresh = () => { setEntry(outbox.get(workoutId)); setUnsaved(outbox.unsaved()); data.setPending(outbox.pendingCount()); };
  const retrySave = () => { outbox.retrySave(); refresh(); data.sync().then(() => { refresh(); if (outbox.safe(workoutId)) setFinishError(""); }); };
  // Uscendo dall'app con una modifica solo in memoria il browser chiede conferma.
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = e => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [unsaved]);

  const scheduleSync = () => {
    clearTimeout(timer.current);
    // Dopo l'invio la coda può aver preso valori più recenti dal server: la schermata li rilegge.
    timer.current = setTimeout(() => data.sync().then(() => { const fresh = outbox.get(workoutId); if (fresh) setEntry(fresh); setUnsaved(outbox.unsaved()); }), 800);
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  // Schermo acceso finché la seduta è aperta, così il recupero resta visibile e udibile.
  useWakeLock(Boolean(entry) && !readOnly);

  const session = useMemo(() => (isBonus
    ? { id: null, notes: "", exercises: bonusExercises(entry.workout, entry.sets, data.program) }
    : data.program?.sessions.find(s => s.id === entry?.workout?.session_id)), [data.program, entry, isBonus]);
  const catalog = useMemo(() => Object.fromEntries((data.catalog || []).map(c => [c.id, c])), [data.catalog]);
  const blocks = useMemo(() => groupBlocks(session?.exercises || []), [session]);

  if (entry === undefined || (data.loading && !data.program && !isBonus)) return <p className="muted">Caricamento…</p>;
  if (entry === null) return <div className="notice">Seduta non trovata. <Link to="/allenamento">Torna all'allenamento</Link></div>;

  const w = entry.workout;
  // Compilata a posteriori (Nave 22/12): niente timer, e le serie restano nel giorno della seduta.
  const late = isLate(w, todayIso());
  // Le serie del bonus non sono righe della scheda: si riconoscono dal nome dell'esercizio.
  const sameEx = (s, ex) => (ex.bonus ? !s.session_exercise_id && s.exercise_name === ex.name : s.session_exercise_id === ex.id);
  const findIn = (sets, ex, i) => Object.values(sets || {}).find(s => !s.deleted && sameEx(s, ex) && s.set_index === i);
  const findSet = (ex, i) => findIn(entry.sets, ex, i);
  const prevOf = ex => previousSets({ exercise: ex, workouts: data.workouts, sets: data.sets, excludeWorkoutId: workoutId });
  // Valori proposti per una serie: quelli dell'ultima seduta, con l'aumento di carico se l'atleta l'ha accettato.
  // Metodo RM (Nave 10/12): dalla seconda serie lo stesso peso della prima di oggi.
  const propose = (ex, i, prev = prevOf(ex)) => {
    const sug = suggestedSet(prev, i, { bodyweight: ex.bodyweight });
    const prog = progChoice[ex.id] === "yes" ? progressionFor(ex, prev) : null;
    let load = prog?.loads[i] ?? sug.load;
    if (rmMethod(ex) && i > 0 && i < ex.sets) {
      const first = findSet(ex, 0);
      const firstLoad = first?.load != null && first.load !== "" ? first.load : (prog?.loads[0] ?? suggestedSet(prev, 0, { bodyweight: ex.bodyweight }).load);
      if (firstLoad != null) load = firstLoad;
    }
    return { load, reps: sug.reps, resistance: sug.resistance ?? null };
  };
  // Corpo libero con elastico (Nave 10/12): al posto della zavorra in kg si scrive la resistenza.
  const usesResistance = ex => Boolean(ex.bodyweight && ex.resistance);

  // «Volta scorsa»: a corpo libero senza zavorra né elastico solo le ripetizioni.
  const prevText = (ex, p) => {
    const weight = usesResistance(ex) ? p.resistance : ex.bodyweight && !Number(p.load) ? "" : num(p.load) || "0";
    return weight ? `${weight} × ${repsText(p)}` : `${repsText(p)}${p.timed ? "" : " rip."}`;
  };

  const writeSet = (ex, i, patch) => {
    if (readOnly) return;
    // Parte dalla copia in coda, non da quella sullo schermo: può essere stata allineata al server.
    const current = findIn(outbox.get(workoutId)?.sets, ex, i);
    outbox.putSet(workoutId, { id: current?.id || newId(), session_exercise_id: ex.bonus ? null : ex.id, exercise_name: ex.name, set_index: i, note: "", timed: isTimedSet(ex, i), ...current, ...patch });
    refresh();
    scheduleSync();
  };

  // Serie aggiunte in seduta (7/12): oltre a quelle della scheda, allenanti o di riscaldamento. Il coach le vede.
  const extrasOf = ex => Object.values(entry.sets || {}).filter(x => !x.deleted && sameEx(x, ex) && x.set_index >= ex.sets)
    .sort((a, b) => a.set_index - b.set_index);
  // Ordine delle righe (Nave 8/12): i riscaldamenti aggiunti in testa, poi le serie della scheda, poi le serie in più.
  const rowsOf = ex => {
    const extras = extrasOf(ex);
    return [...extras.filter(x => x.kind === "warmup").map(x => x.set_index), ...Array.from({ length: ex.sets }, (_, i) => i),
      ...extras.filter(x => x.kind !== "warmup").map(x => x.set_index)];
  };
  // Nel bonus la lista degli esercizi sta nella seduta: "+ Serie" ne allunga una, "−" toglie l'ultima se è vuota.
  const saveBonus = items => {
    outbox.putWorkout({ id: workoutId, exercise_notes: { ...(outbox.get(workoutId)?.workout?.exercise_notes || {}), _bonus: items } });
    refresh();
    scheduleSync();
  };
  const bonusList = () => bonusItems(outbox.get(workoutId)?.workout, outbox.get(workoutId)?.sets);
  const resizeBonus = (ex, delta) => saveBonus(bonusList().map(it => (it.name === ex.name ? { ...it, sets: Math.max(1, it.sets + delta) } : it)));
  const removeBonus = ex => {
    for (const s2 of Object.values(outbox.get(workoutId)?.sets || {})) if (!s2.deleted && sameEx(s2, ex)) outbox.removeSet(workoutId, s2.id);
    const at = blocks.findIndex(b => b.items.some(x => x.id === ex.id));
    saveBonus(bonusList().filter(it => it.name !== ex.name));
    setStep(Math.max(0, at - 1));
  };
  const pickBonus = items => {
    const pick = items[0];
    if (!pick) return;
    const list = addBonusItem(outbox.get(workoutId)?.workout, outbox.get(workoutId)?.sets, pick, data.program);
    saveBonus(list);
    goTo(list.findIndex(it => it.name.trim().toLowerCase() === pick.name.trim().toLowerCase()));
  };
  // Riscaldamento (Nave 20/12): righe in workout_logs.warmups[esercizio], senza done_at (il coach non le vede).
  // Nave 21/12: niente da scrivere, i carichi si calcolano dalla prima serie allenante (anche mentre la si cambia).
  const warmupLast = ex => lastWarmupCount({ exercise: ex, workouts: [...(data.workouts || []), ...(data.bonusWorkouts || [])], excludeWorkoutId: workoutId });
  const warmupRowsOf = ex => {
    const first = findSet(ex, 0);
    const work = ex.bodyweight || usesResistance(ex) ? null : first?.load ?? propose(ex, 0, prevOf(ex)).load;
    const saved = w.warmups?.[ex.id];
    return warmupPlan({ count: ex.warmup_sets || 0, workLoad: work, saved, last: warmupLast(ex) })
      .map(r => ({ ...r, ok: Boolean(Array.isArray(saved) && saved[r.k]?.ok) }));
  };
  const writeWarmups = (ex, rows) => {
    if (readOnly) return;
    const all = { ...(outbox.get(workoutId)?.workout?.warmups || {}) };
    all[ex.id] = rows;
    outbox.putWorkout({ id: workoutId, warmups: all });
    refresh();
    scheduleSync();
  };
  const savedWarmup = ex => (outbox.get(workoutId)?.workout?.warmups?.[ex.id] || []).map(({ done_at: _d, ...r }) => r);
  const saveWarmup = (ex, k, patch, length) => {
    const rows = Array.from({ length: Math.max(length, k + 1) }, (_, j) => ({ name: ex.name, ...(savedWarmup(ex)[j] || {}) }));
    rows[k] = { ...rows[k], ...patch };
    writeWarmups(ex, rows);
  };
  const resizeWarmup = (ex, length) => {
    const cur = savedWarmup(ex);
    const rows = Array.from({ length }, (_, j) => ({ name: ex.name, ...(cur[j] || {}) }));
    writeWarmups(ex, rows);
  };
  const addSet = (ex, kind = "work") => {
    if (ex.bonus) { resizeBonus(ex, 1); return; }
    // Indice mai usato nella seduta, nemmeno da una serie tolta: sul server la riga tolta sparisce dopo.
    const used = Object.values(outbox.get(workoutId)?.sets || {}).filter(x => sameEx(x, ex)).map(x => x.set_index);
    const i = Math.max(ex.sets - 1, ...used) + 1;
    writeSet(ex, i, { extra: true, kind });
  };
  const removeExtra = set => {
    if (readOnly) return;
    outbox.removeSet(workoutId, set.id);
    refresh();
    scheduleSync();
  };

  // Conferma della serie: salva peso e ripetizioni (quelli proposti se l'atleta non li ha cambiati)
  // e fa partire il recupero. Togliere la spunta ferma il recupero partito da quella serie.
  const complete = (ex, i, blockItems) => {
    const current = findSet(ex, i);
    const wasDone = Boolean(current?.done_at);
    const key = `${ex.id}:${i}`;
    const patch = { done_at: wasDone ? null : late ? lateDoneAt(w, Object.values(outbox.get(workoutId)?.sets || {})) : new Date().toISOString() };
    if (!wasDone) {
      unlockAudio();
      const suggested = propose(ex, i);
      // Un campo svuotato di proposito resta vuoto: la proposta vale solo per i campi mai toccati.
      // Con la resistenza niente kg: nemmeno quelli di una seduta di prima del cambio (non entrano nel volume).
      if (usesResistance(ex)) patch.load = null;
      else if (!current?.loadTouched && (current?.load == null || current?.load === "")) patch.load = suggested.load;
      if (!current?.repsTouched && (current?.reps == null || current?.reps === "")) patch.reps = suggested.reps;
      if (usesResistance(ex) && !current?.resistanceTouched && !current?.resistance && suggested.resistance) patch.resistance = suggested.resistance;
      // Unilaterale: se il forte non è scritto ha pareggiato il debole.
      if (ex.unilateral && current?.kind !== "warmup" && (current?.reps_strong == null || current?.reps_strong === "")) patch.reps_strong = patch.reps ?? current?.reps ?? null;
    }
    writeSet(ex, i, patch);
    // Dopo l'ultima serie si resta sull'esercizio (note, parere del coach): si va avanti con "Prossimo esercizio".
    if (!wasDone) { const at = blocks.findIndex(b => b.items.some(x => x.id === ex.id)); setStep(st => st ?? at); }
    if (wasDone) {
      if (rest?.setKey === key) setRest(null);
      return;
    }
    if (late) return;
    // Superserie e drop meccanico: il recupero parte dopo l'ultimo esercizio del blocco. Jump set (documento di Nave 10/12):
    // si recupera dopo ogni esercizio, ciascuno col suo recupero.
    const last = blockItems[blockItems.length - 1].id === ex.id;
    if (!last && blockMethod(blockItems) !== "jump-set") return;
    const now = Date.now();
    // Timer fatto partire a mano e ancora in corso: resta quello, senza ripartire da capo.
    if (manualRestRunning(rest, now)) return;
    setRest(ex.rest_seconds
      ? { endsAt: now + ex.rest_seconds * 1000, startedAt: now, label: ex.name, total: ex.rest_seconds, setKey: key }
      : { startedAt: now, label: ex.name, setKey: key });
  };

  const finish = async status => {
    setFinishError("");
    // La fine scritta a mano nella schermata di chiusura resta; altrimenti è adesso.
    outbox.putWorkout({ id: workoutId, status, finished_at: closingTime(outbox.get(workoutId)?.workout || w, Object.values(outbox.get(workoutId)?.sets || {}), todayIso()) });
    setEntry(outbox.get(workoutId));
    setRest(null);
    await data.sync();
    // La chiusura vale solo se è scritta sul telefono o il server l'ha ricevuta; altrimenti si resta qui.
    if (!outbox.safe(workoutId)) {
      refresh();
      setFinishError("La seduta non è stata salvata: il telefono non ha spazio e manca la rete. Libera spazio o collegati, poi tocca Riprova.");
      return;
    }
    // Seduta completata: il riepilogo motivante (Nave 10/12); saltata: si torna all'allenamento.
    navigate(status === "done" ? `/allenamento/riepilogo/${workoutId}` : "/allenamento", { replace: true });
  };

  const saveTimes = patch => {
    outbox.putWorkout({ id: workoutId, ...patch });
    refresh();
    scheduleSync();
  };

  const saveNotes = notes => {
    outbox.putWorkout({ id: workoutId, notes });
    refresh();
    scheduleSync();
  };

  // Una nota per esercizio (non per serie): resta con la seduta e la vede il coach.
  const saveExerciseNote = (exId, text) => {
    const notes = { ...(outbox.get(workoutId)?.workout?.exercise_notes || {}), [exId]: text };
    if (!text) delete notes[exId];
    outbox.putWorkout({ id: workoutId, exercise_notes: notes });
    refresh();
    scheduleSync();
  };

  // Nota delle volte scorse tolta dall'atleta: da questa seduta in poi non si riporta più.
  const dropNote = exId => {
    const notes = outbox.get(workoutId)?.workout?.exercise_notes || {};
    outbox.putWorkout({ id: workoutId, exercise_notes: { ...notes, _drop: { ...(notes._drop || {}), [exId]: true } } });
    refresh();
    scheduleSync();
  };

  const doneCount = Object.values(entry.sets).filter(s => !s.deleted && s.done_at).length;
  const totalSets = (session?.exercises || []).reduce((n, e) => n + e.sets, 0)
    + (isBonus ? 0 : Object.values(entry.sets).filter(s => !s.deleted && s.extra).length);

  // Un blocco alla volta (esercizio singolo o jump set), come nel design; l'ultimo passo è la chiusura.
  const blockDone = block => block.items.every(ex => Array.from({ length: ex.sets }, (_, i) => findSet(ex, i)?.done_at).every(Boolean));
  const firstOpen = blocks.findIndex(b => !blockDone(b));
  const current = step ?? (firstOpen === -1 ? blocks.length : firstOpen);
  const block = blocks[current];
  const goTo = i => { setStep(i); setConfirmEnd(false); scrollToY(0); };
  // Prossima serie da registrare: nei jump set si alterna, serie 1 di A1, serie 1 di A2, poi serie 2...
  const nextSet = block && (() => {
    // Prima i riscaldamenti aggiunti e non ancora fatti.
    for (const ex of block.items) {
      const warm = extrasOf(ex).find(x => x.kind === "warmup" && !x.done_at);
      if (warm) return { ex, i: warm.set_index, warm: true };
    }
    const rounds = Math.max(...block.items.map(ex => ex.sets));
    for (let i = 0; i < rounds; i++) for (const ex of block.items) if (i < ex.sets && !findSet(ex, i)?.done_at) return { ex, i };
    return null;
  })();
  // Serie che viene dopo, anche nell'esercizio successivo: la mostra il timer con i valori indicativi.
  const upcoming = (() => {
    for (let b = Math.max(current, 0); b < blocks.length; b++) {
      const items = blocks[b].items;
      const rounds = Math.max(...items.map(ex => ex.sets));
      for (let i = 0; i < rounds; i++) for (const ex of items) if (i < ex.sets && !findSet(ex, i)?.done_at) return { ex, i };
    }
    return null;
  })();
  const upcomingParts = (() => {
    if (!upcoming) return [isBonus ? "Scegli il prossimo esercizio" : "Fine della seduta"];
    const { ex, i } = upcoming;
    const saved = findSet(ex, i);
    const sug = propose(ex, i);
    const load = saved?.load ?? sug.load;
    const reps = saved?.reps ?? sug.reps ?? setTarget(ex, i).reps;
    // A corpo libero senza zavorra non si scrive «0 kg».
    const weight = usesResistance(ex) ? saved?.resistance || sug.resistance : load != null && !(ex.bodyweight && !Number(load)) ? `${num(load)} kg` : null;
    // A tempo: l'obiettivo della scheda ha già l'unità («30-60 s»), il numero registrato no.
    const unit = isTimedSet(ex, i) ? (typeof reps === "number" ? " s" : "") : weight ? "" : " rip.";
    const values = [weight, reps !== "" && reps != null && `${reps}${unit}`].filter(Boolean).join(" × ");
    return [ex.name, `Serie ${i + 1}${values ? ` · ${values}` : ""}`];
  })();
  const upcomingText = upcomingParts.join(" · ");
  const missing = readOnly || isBonus || !session ? [] : missingItems({
    blocks, setsOf: ex => Object.values(entry.sets).filter(x => !x.deleted && sameEx(x, ex)), videosSent,
    supplements: w.performed_on === todayIso() ? suppsLeft : [],
  });
  const openMissing = x => { if (x.at == null) scrollToY(0); else goTo(x.at); };
  const status = unsaved ? "Salvataggio non riuscito" : data.offline ? "Offline, salvato" : data.pending ? "Salvataggio…" : "Salvato";

  return (
    <MethodInfoProvider>
    <section className="gym">
      <div className="gym-top">
        <Link to="/allenamento" className="round-btn" aria-label="Chiudi la seduta, le serie restano salvate"><X size={20} strokeWidth={1.5} aria-hidden="true" /></Link>
        <span className="eyebrow gym-where">{isBonus ? "Bonus" : w.session_name} · {Math.min(current + 1, blocks.length)}/{blocks.length || 1}</span>
        <span className={`gym-status${data.offline || unsaved ? " off" : ""}`} role="status"><span className="dot" aria-hidden="true" />{status}</span>
        <FreeTimerButton onStart={setRest} running={Boolean(rest)} />
        <TimerSettingsButton />
      </div>
      <div className="progress thin" role="img" aria-label={`${doneCount} serie su ${totalSets}`}><span style={{ "--value": `${totalSets ? Math.round((doneCount / totalSets) * 100) : 0}%` }} /></div>
      {/* Durata, volume e serie non stanno più qui (Nave 12/12: "sono info da fine allenamento"): restano nel riepilogo. */}
      {unsaved && (
        <div className="notice warn" role="alert">
          <p>Il telefono non è riuscito a salvare l'ultima serie (spazio pieno). Non chiudere l'app: libera spazio e tocca Riprova.</p>
          <button type="button" className="btn secondary" onClick={retrySave}>Riprova</button>
        </div>
      )}
      {data.offline && <SyncNotice pending={data.pending} offline={data.offline} onSync={() => data.sync()} />}
      {late && !readOnly && (
        <p className="late-note" role="note"><CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" /><span>Stai registrando <strong>{longDay(w.performed_on)}</strong>.</span></p>
      )}
      {w.status !== "done" && w.performed_on === todayIso() && <WorkoutSupplements athleteId={w.athlete_id || actor.id} readOnly={actor.remote} onPending={setSuppsLeft} />}
      {!session && !isBonus && <div className="notice">Questa seduta non è più nella scheda attiva: puoi vedere le serie registrate nello storico.</div>}
      {(blocks.length > 1 || (isBonus && blocks.length > 0)) && (
        <ol className="gym-steps" aria-label="Esercizi della seduta">
          {blocks.map((b, k) => {
            const done = blockDone(b);
            return (
              <li key={k}>
                <button type="button" className={`gym-step${k === current ? " on" : ""}${done ? " done" : ""}`} aria-current={k === current ? "step" : undefined} onClick={() => goTo(k)}>
                  <span className="gym-step-n num">{done ? <Check size={12} strokeWidth={3} aria-hidden="true" /> : (b.letter || k + 1)}</span>
                  <span className="gym-step-name">{b.items.length > 1 ? `${b.items.length} esercizi` : b.items[0].name}</span>
                </button>
              </li>
            );
          })}
          {isBonus && !readOnly && (
            <li>
              <button type="button" className="gym-step gym-step-add" onClick={() => setPicker(true)}>
                <span className="gym-step-n num"><Plus size={12} strokeWidth={3} aria-hidden="true" /></span>
                <span className="gym-step-name">Esercizio</span>
              </button>
            </li>
          )}
        </ol>
      )}
      {current === 0 && session?.notes && <div className="notice pre">{session.notes}</div>}

      {block && (
        <div className={`gym-block${block.items.length > 1 ? " jump" : ""}`}>
          {block.items.length > 1 && (
            <div className="gym-jump-head">
              {(() => {
                const kind = blockMethod(block.items);
                const how = kind === "jump-set" ? "alterna, recupera dopo ogni esercizio" : kind === "superserie" ? "senza recupero tra gli esercizi, recupera alla fine del giro" : "secondo esercizio subito, con lo stesso carico";
                return (
                  <>
                    <strong><MethodLink id={kind}>{methodById(kind).name}</MethodLink> {block.letter} · {block.items.length} esercizi</strong>
                    <span>{block.items.map(x => x.group_label || x.name).join(" → ")} · {how}</span>
                  </>
                );
              })()}
            </div>
          )}
          {block.items.map(ex => {
            const prev = prevOf(ex);
            const prog = readOnly ? null : progressionFor(ex, prev);
            const rm = rmMethod(ex);
            const info = catalog[ex.exercise_id] || (isBonus && pickCatalog.find(c => c.id === ex.exercise_id)) || null;
            const video = ex.video_url || info?.video_url;
            return (
              <div key={ex.id} className="gym-ex">
                <div className="gym-ex-head">
                  {ex.group_label && <span className="num tag">{ex.group_label}</span>}
                  {/* Vocale 30/11: il video si apre toccando il nome dell'esercizio. */}
                  {/* Il video si apre dal nome o da "Guarda la tecnica": niente seconda icona a fine titolo (Nave 10/12). */}
                  <h1>{video ? <VideoButton className="ex-name-link" url={video} name={ex.name} instructions={info?.instructions}>{ex.name}</VideoButton> : ex.name}</h1>
                  {(video || info?.instructions) && (
                    <div className="gym-links">
                      {video && <VideoButton className="ex-video-open" url={video} name={ex.name} instructions={info?.instructions}><PlayCircle size={16} strokeWidth={1.5} aria-hidden="true" />Guarda la tecnica</VideoButton>}
                      {info?.instructions && (
                        <button type="button" className="btn link" aria-expanded={Boolean(infoOpen[ex.id])} onClick={() => setInfoOpen({ ...infoOpen, [ex.id]: !infoOpen[ex.id] })}>
                          <Info size={16} strokeWidth={1.5} aria-hidden="true" />{infoOpen[ex.id] ? "Nascondi istruzioni" : "Istruzioni"}
                        </button>
                      )}
                    </div>
                  )}
                </div>
                {infoOpen[ex.id] && <p className="pre muted">{info.instructions}</p>}
                {(() => {
                  // Più righe di serie (6/12): ogni riga ha serie, ripetizioni, RIR e TUT propri.
                  const rows = exerciseRows(ex);
                  const multi = rows.length > 1;
                  const join = f => rows.map(r => r[f] || "—").join(" / ");
                  return (
                // L'approccio sempre per primo (Nave 10/12), poi serie, RIR, TUT e recupero.
                <dl className="gym-spec">
                  {ex.load && <div className="gym-spec-approach"><dt>Approccio</dt><dd><ApproachText text={ex.load} /></dd></div>}
                  <div><dt><MethodLink id="volume">Serie</MethodLink></dt><dd className="num">{multi ? rows.map(r => `${r.sets}×${r.reps || "—"}`).join(" + ") : `${ex.sets}×${ex.reps || "—"}`}</dd></div>
                  <div><dt><MethodLink id={/rpe/i.test(ex.rir || "") ? "rpe" : "rir"}>{/rpe/i.test(ex.rir || "") ? "RPE" : "RIR"}</MethodLink></dt><dd className="num">{(multi ? join("rir") : ex.rir) || "—"}</dd></div>
                  <div><dt><MethodLink id="tut">TUT</MethodLink></dt><dd className="num">{(multi ? join("tempo") : ex.tempo) || "—"}</dd></div>
                  <div><dt><MethodLink id="recupero">REC</MethodLink></dt><dd className="num">{restShort(ex.rest_seconds) || "—"}</dd></div>
                </dl>
                  );
                })()}
                {/* Video da girare ben in vista (Nave 19/12): fascia rossa da "registra", separata dalla nota del coach. */}
                {ex.film && !isAlone() && (
                  <div className="film-cue" role="note">
                    <span className="film-dot" aria-hidden="true"><Video size={20} strokeWidth={2} /></span>
                    <div><strong>Da filmare: {ex.film}</strong><span>Gira il video durante la serie, mandalo nel gruppo Telegram: il bot lo segnala al coach. Se il gruppo non è collegato, tocca «Ho mandato il video» qui sotto.</span></div>
                  </div>
                )}
                {ex.notes && (
                  <div className="coach-cue">
                    <Info size={20} strokeWidth={1.5} aria-hidden="true" />
                    <p className="pre">{ex.notes}</p>
                  </div>
                )}

                {(() => {
                  // Note da rileggere prima di iniziare: la fissa, e quella delle ultime due volte (Nave 11/12 e 22/12).
                  const today = w.exercise_notes?.[ex.id] || "";
                  const pinned = pins.of(ex);
                  const last = previousNote({ exercise: ex, workouts: data.workouts, sets: data.sets, excludeWorkoutId: workoutId, dropped: Boolean(w.exercise_notes?._drop?.[ex.id]) });
                  return (
                    <CarriedNotes pinned={pinned && pinned !== today ? pinned : ""} last={last && last.text !== pinned ? last : null} readOnly={readOnly}
                      onPin={text => pins.save(ex, text)} onEdit={text => pins.save(ex, text)}
                      onUnpin={() => { pins.save(ex, ""); dropNote(ex.id); }} onDrop={() => dropNote(ex.id)} />
                  );
                })()}

                <MachineSettings athleteId={w.athlete_id || actor.id} actorId={actor.id} ex={ex} readOnly={actor.remote} />

                {ex.unilateral && (
                  <LimbSettings athleteId={w.athlete_id || actor.id} actorId={actor.id} ex={ex} readOnly={readOnly}
                    onRest={sec => { unlockAudio(); const t = Date.now(); setRest({ endsAt: t + sec * 1000, startedAt: t, label: "Tra i due arti", total: sec, free: true }); }} />
                )}

                {rm && (
                  <p className="rm-hint muted">
                    Serie target: stesso carico in tutte le serie, ognuna fino al cedimento (le ripetizioni scendono, va bene così).
                    {rm.rm ? ` Si sale quando nella prima serie arrivi a ${rm.rm + 5}.` : ""}
                  </p>
                )}
                {prog && (() => {
                  const choice = progChoice[ex.id];
                  const kg = v => `${num(v)} kg`;
                  if (choice === "no") return (
                    <p className="prog-done muted">Carico della volta scorsa. <button type="button" className="btn link" onClick={() => setProgChoice(ex.id, "yes")}>Usa {kg(prog.to)}</button></p>
                  );
                  if (choice === "yes") return (
                    <p className="prog-done muted"><ArrowUp size={14} strokeWidth={2} aria-hidden="true" />Carico aumentato a {kg(prog.to)}. <button type="button" className="btn link" onClick={() => setProgChoice(ex.id, "no")}>Torna a {kg(prog.from)}</button></p>
                  );
                  return (
                    <div className="prog-card" role="note" aria-label={`Proposta: ${kg(prog.to)}`}>
                      <span className="prog-icon" aria-hidden="true"><ArrowUp size={18} strokeWidth={2} /></span>
                      <div className="prog-text">
                        <strong>Prova {kg(prog.to)} <span className="num">(+{num(prog.step)})</span>{prog.partial ? ` nella serie ${Object.keys(prog.loads).map(n => Number(n) + 1).join(" e ")}` : ""}</strong>
                        <span>{prog.reason}</span>
                      </div>
                      <div className="prog-actions">
                        <button type="button" className="btn sm" onClick={() => setProgChoice(ex.id, "yes")}>Usa {kg(prog.to)}</button>
                        <button type="button" className="btn ghost sm" onClick={() => setProgChoice(ex.id, "no")}>Tengo {kg(prog.from)}</button>
                      </div>
                    </div>
                  );
                })()}
                {prev && !readOnly && (
                  <p className="set-legend" aria-hidden="true"><span><i />proposta dalla volta scorsa</span><span><i className="full" />scritta da te</span></p>
                )}
                <div className="set-table" role="group" aria-label={`Serie di ${ex.name}`}>
                  {(() => {
                    // Riscaldamento (Nave 21/12): righe come le serie normali, ma niente da scrivere. Carico e ripetizioni
                    // vengono dalla scala del coach (1 serie 70%×8, 2 serie 60%×8 e 80%×4, 3 serie 50%×8, 70%×4, 90%×2)
                    // sulla prima serie allenante. La spunta resta solo per l'atleta: niente statistiche, il coach non le vede.
                    const plan = warmupRowsOf(ex);
                    if (!plan.length) return null;
                    const warmRest = ex.rest_seconds ? Math.round(ex.rest_seconds / 2 / 15) * 15 || 15 : 0;
                    const extraRows = plan.length > (ex.warmup_sets || 0);
                    return (
                      <div className="wu-block" role="group" aria-label={`Riscaldamento di ${ex.name}`}>
                        <p className="wu-title"><strong>Riscaldamento</strong><span>{ex.warmup_sets > 0 ? `almeno ${ex.warmup_sets} · ` : ""}calcolato dalla prima serie</span></p>
                        <div className="set-row head" aria-hidden="true"><span>#</span><span>Del carico</span><span>kg</span><span>Rip.</span><span /></div>
                        {plan.map(r => (
                          <div key={r.k} className={`set warm wu-set${r.ok ? " done" : ""}`}>
                            <div className="set-row">
                              <span className="num set-n" aria-hidden="true">R{r.k + 1}</span>
                              <span className="num set-prev wu-pct">{Math.round(r.pct * 100)}%</span>
                              <span className="num wu-cell" aria-label={`Riscaldamento ${r.k + 1}: ${r.load != null ? `${num(r.load)} chili` : "carico dalla prima serie"} per ${r.reps} ripetizioni`}>
                                {r.load != null ? num(r.load) : "—"}
                              </span>
                              <span className="num wu-cell" aria-hidden="true">{r.reps}</span>
                              <button type="button" className="set-done" aria-pressed={r.ok} disabled={readOnly}
                                aria-label={`Riscaldamento ${r.k + 1} ${r.ok ? "fatto, tocca per annullare" : "da fare, tocca quando l'hai fatto"}`}
                                onClick={() => saveWarmup(ex, r.k, { ok: !r.ok }, plan.length)}>
                                <Check size={22} strokeWidth={r.ok ? 2 : 1.5} aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                        ))}
                        {!readOnly && (
                          <div className="wu-actions">
                            {plan.length < MAX_WARMUP && (
                              <button type="button" className="btn ghost sm" onClick={() => resizeWarmup(ex, plan.length + 1)}>
                                <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Una in più
                              </button>
                            )}
                            {extraRows && (
                              <button type="button" className="btn ghost sm" aria-label="Togli l'ultima serie di riscaldamento" onClick={() => resizeWarmup(ex, plan.length - 1)}>
                                <Minus size={16} strokeWidth={1.75} aria-hidden="true" />Togli
                              </button>
                            )}
                            {warmRest > 0 && plan.length > 1 && (
                              <button type="button" className="btn ghost sm warmup-timer"
                                onClick={() => { unlockAudio(); const t = Date.now(); setRest({ endsAt: t + warmRest * 1000, startedAt: t, label: "Riscaldamento", total: warmRest, free: true }); }}>
                                <Timer size={16} strokeWidth={1.75} aria-hidden="true" />Recupero {restLabel(warmRest)}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <div className="set-row head" aria-hidden="true"><span>#</span><span>Volta scorsa</span><span>{usesResistance(ex) ? "Resistenza" : ex.bodyweight ? "Zavorra" : "kg"}</span><span>{ex.unilateral ? "Deb." : isTimedSet(ex) ? "Sec." : "Rip."}</span><span /></div>
                  {rowsOf(ex).map((i, _, all) => {
                    const s = findSet(ex, i);
                    const extra = i >= ex.sets;
                    const warm = extra && s?.kind === "warmup";
                    // Numero della serie contando solo quelle allenanti: i riscaldamenti hanno la "R".
                    const pos = all.filter(j => !(j >= ex.sets && findSet(ex, j)?.kind === "warmup")).indexOf(i);
                    const setName = warm ? "Riscaldamento" : `Serie ${pos + 1}`;
                    // Il riscaldamento non ha obiettivi della scheda: niente avvisi su ripetizioni, RIR o TUT.
                    const target = warm ? { reps: "", load: "", rir: "", note: "", tempo: "" } : setTarget(ex, i);
                    const prevSet = prev?.sets.find(p => p.set_index === i);
                    const sug = propose(ex, i, prev);
                    const id = `set-${ex.id}-${i}`;
                    const done = Boolean(s?.done_at);
                    const isNext = nextSet && nextSet.ex.id === ex.id && nextSet.i === i;
                    // Finché l'atleta non scrive, i campi mostrano i valori proposti dall'ultima seduta.
                    const loadSaved = s?.loadText ?? num(s?.load);
                    const loadSuggested = !done && !readOnly && !s?.loadTouched && loadSaved === "" && sug.load != null;
                    const resistSuggested = usesResistance(ex) && !done && !readOnly && !s?.resistanceTouched && !s?.resistance && Boolean(sug.resistance);
                    const repsSuggested = !done && !readOnly && !s?.repsTouched && s?.reps == null && sug.reps != null;
                    const outOfRange = warm ? null : repsCheck(ex, i, s?.reps);
                    const goal = warm ? "" : repsGoal(ex, i);
                    return (
                      <div key={i} className={`set${done ? " done" : ""}${isNext ? " next" : ""}${extra ? " extra" : ""}${warm ? " warm" : ""}`}>
                        <SetSwipe done={done} disabled={readOnly} onToggle={() => complete(ex, i, block.items)}>
                        <div className="set-row">
                          <span className="num set-n" title={extra ? (warm ? "Riscaldamento aggiunto" : "Serie aggiunta") : undefined}>{warm ? "R" : pos + 1}</span>
                          <span className="set-prev">
                            <span className="num">{prevSet ? prevText(ex, prevSet) : "—"}</span>
                            {target.rir && <small>RIR {target.rir}</small>}
                          </span>
                          {usesResistance(ex) ? (
                            <input id={`${id}-load`} className={`input gym-input gym-resist${resistSuggested ? " suggested" : ""}`} readOnly={readOnly} maxLength={60}
                              aria-label={`Resistenza serie ${i + 1}, per esempio elastico giallo 5 kg${resistSuggested ? ", proposta dall'ultima seduta" : ""}`}
                              placeholder={resistSuggested ? sug.resistance : "es. giallo"}
                              value={resistSuggested ? "" : s?.resistance ?? ""}
                              enterKeyHint="next" onKeyDown={focusNext} onFocus={e => e.target.select()}
                              onChange={e => writeSet(ex, i, { resistanceTouched: true, resistance: e.target.value.trim() ? e.target.value : null, load: null })} />
                          ) : (
                          <input id={`${id}-load`} className={`input gym-input${loadSuggested ? " suggested" : ""}`} inputMode="decimal" readOnly={readOnly}
                            aria-label={`${ex.bodyweight ? "Zavorra" : "Carico"} serie ${i + 1} in kg${loadSuggested ? ", proposto dall'ultima seduta" : ""}`}
                            placeholder={loadSuggested ? num(sug.load) : ex.bodyweight ? "0" : (warm ? "" : ex.set_details?.[i]?.load) || "–"}
                            value={loadSuggested ? "" : loadSaved}
                            enterKeyHint="next" onKeyDown={focusNext} onFocus={e => e.target.select()}
                            onChange={e => { const v = parseNumber(e.target.value); writeSet(ex, i, { loadText: e.target.value, loadTouched: true, load: v === "" || Number.isNaN(v) ? null : v }); }} />
                          )}
                          <input id={`${id}-reps`} className={`input gym-input${repsSuggested ? " suggested" : ""}`} inputMode="numeric" readOnly={readOnly}
                            aria-label={`${isTimedSet(ex, i) ? "Secondi" : "Ripetizioni"} serie ${i + 1}${goal === "max" ? ", più che puoi con lo stesso peso" : goal ? `, obiettivo ${goal}` : ""}${repsSuggested ? ", proposte dall'ultima seduta" : ""}`}
                            aria-describedby={outOfRange ? `${id}-warn` : undefined}
                            placeholder={repsSuggested ? String(sug.reps) : goal || "–"}
                            value={repsSuggested ? "" : s?.reps ?? ""}
                            enterKeyHint="next" onKeyDown={focusNext} onFocus={e => e.target.select()}
                            onChange={e => { const v = e.target.value.replace(/[^\d]/g, ""); writeSet(ex, i, { repsTouched: true, reps: v === "" ? null : Number(v) }); }} />
                          <button type="button" className="set-done" aria-pressed={done} disabled={readOnly}
                            aria-label={`${setName} ${done ? "fatta, tocca per annullare" : "da fare, segna come fatta"}`}
                            onClick={() => complete(ex, i, block.items)}>
                            <Check size={22} strokeWidth={done ? 2 : 1.5} aria-hidden="true" />
                          </button>
                        </div>
                        </SetSwipe>
                        {ex.unilateral && !warm && (() => {
                          // Arto forte (Nave 19/12 sera): sotto la riga, con l'avviso se non pareggia il debole.
                          const strongSuggested = !done && !readOnly && s?.reps_strong == null;
                          const weakReps = s?.reps ?? (repsSuggested ? sug.reps : null);
                          const check = limbCheck(s?.reps, s?.reps_strong);
                          return (
                            <>
                              <div className="set-strong">
                                <label htmlFor={`${id}-strong`}>Arto forte</label>
                                <input id={`${id}-strong`} className={`input gym-input${strongSuggested ? " suggested" : ""}`} inputMode="numeric" readOnly={readOnly}
                                  aria-label={`Ripetizioni dell'arto forte, serie ${pos + 1}`} aria-describedby={check ? `${id}-limb` : undefined}
                                  placeholder={weakReps != null ? String(weakReps) : "–"} value={s?.reps_strong ?? ""}
                                  enterKeyHint="next" onKeyDown={focusNext} onFocus={e => e.target.select()}
                                  onChange={e => { const v = e.target.value.replace(/[^\d]/g, ""); writeSet(ex, i, { reps_strong: v === "" ? null : Number(v) }); }} />
                              </div>
                              {check && <p id={`${id}-limb`} className={`set-warn limb-warn ${check}`} role="status">{limbAdvice(check, s.reps)}</p>}
                            </>
                          );
                        })()}
                        {extra && !readOnly && (
                          <div className="set-extra">
                            <div className="seg" role="radiogroup" aria-label={`Tipo: ${setName.toLowerCase()} aggiunta`}>
                              {[["work", "Allenante"], ["warmup", "Riscaldamento"]].map(([k, label]) => (
                                <button key={k} type="button" role="radio" className="seg-btn" aria-checked={(s?.kind || "work") === k} aria-selected={(s?.kind || "work") === k}
                                  onClick={() => writeSet(ex, i, { kind: k })}>{label}</button>
                              ))}
                            </div>
                            <button type="button" className="icon-btn" aria-label={`Togli ${warm ? "il riscaldamento aggiunto" : `la serie aggiunta ${pos + 1}`}`} onClick={() => removeExtra(s)}>
                              <Trash2 size={18} strokeWidth={1.5} aria-hidden="true" />
                            </button>
                          </div>
                        )}
                        {extra && readOnly && <span className="muted hint set-extra-tag">{warm ? "Riscaldamento aggiunto in seduta" : "Serie aggiunta in seduta"}</span>}
                        {outOfRange && (
                          <p id={`${id}-warn`} className="set-warn" role="status">
                            {outOfRange === "low" ? `Sotto il minimo prescritto (${target.reps}).` : `Sopra il massimo prescritto (${target.reps}).`} Resta salvato il numero che hai scritto.
                          </p>
                        )}
                        {(target.note || s?.note || (target.tempo && target.tempo !== ex.tempo)) && (
                          <div className="set-sub">
                            <span className="set-sub-line">
                              {(target.note || (target.tempo && target.tempo !== ex.tempo)) && <span className="muted">{[target.tempo && target.tempo !== ex.tempo && `TUT ${target.tempo}`, target.note].filter(Boolean).join(" · ")}</span>}
                            </span>
                            {s?.note && <span className="muted hint">Nota: {s.note}</span>}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {!readOnly && (
                  <div className="add-set-row">
                    <button type="button" className="btn ghost sm add-set" onClick={() => addSet(ex)}>
                      <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Serie
                    </button>
                    {warmupRowsOf(ex).length === 0 && (
                      <button type="button" className="btn ghost sm add-set" onClick={() => resizeWarmup(ex, 1)}>
                        <Plus size={16} strokeWidth={1.75} aria-hidden="true" />Riscaldamento
                      </button>
                    )}
                    {ex.bonus && ex.sets > 1 && !findSet(ex, ex.sets - 1) && (
                      <button type="button" className="btn ghost sm add-set" aria-label="Togli l'ultima serie" onClick={() => resizeBonus(ex, -1)}>
                        <Minus size={16} strokeWidth={1.75} aria-hidden="true" />Serie
                      </button>
                    )}
                    {ex.bonus && (
                      <button type="button" className="btn ghost sm add-set bonus-remove" onClick={() => removeBonus(ex)}>
                        <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Togli esercizio
                      </button>
                    )}
                  </div>
                )}

                {(() => {
                  const note = w.exercise_notes?.[ex.id] || "";
                  const nid = `exnote-${ex.id}`;
                  if (actor.remote && !note) return null;
                  const setsText = [...Array.from({ length: ex.sets }, (_, i) => findSet(ex, i)), ...extrasOf(ex)].filter(x => x?.done_at && x.kind !== "warmup")
                    .map(x => `${x.resistance || num(x.load) || "0"}×${repsText(x)}`).join(" · ");
                  const ask = !actor.remote && !isAlone() && (<>
                    <AskCoach athleteId={actor.id} ex={ex} workout={w} setsText={setsText} />
                    {ex.film && <VideoSent athleteId={actor.id} ex={ex} workout={w} setsText={setsText} />}
                  </>);
                  if (!note && !noteOpen[nid]) {
                    return (
                      <div className="ex-tools">
                        {!readOnly && (
                          <button type="button" className="set-note-btn ex-note-btn" onClick={() => setNoteOpen({ ...noteOpen, [nid]: true })}>
                            <Pencil size={14} strokeWidth={1.5} aria-hidden="true" />Nota sull'esercizio
                          </button>
                        )}
                        {ask}
                      </div>
                    );
                  }
                  return (
                    <div className="ex-note">
                      <TodayNote id={nid} note={note} isPinned={Boolean(note) && pins.of(ex) === note.slice(0, 1000)} readOnly={readOnly}
                        onChange={text => {
                          // Se era fissa, la correzione vale anche per la fissa.
                          if (note && pins.of(ex) === note) pins.save(ex, text);
                          saveExerciseNote(ex.id, text);
                        }}
                        onPin={text => pins.save(ex, text)} onUnpin={() => pins.save(ex, "")} />
                      {ask}
                    </div>
                  );
                })()}
              </div>
            );
          })}
        </div>
      )}

      {!block && isBonus && !readOnly && (
        <div className="hf-card bonus-next">
          <Zap size={22} strokeWidth={1.75} aria-hidden="true" />
          <div>
            <strong>{blocks.length ? "Scegli il prossimo esercizio" : "Scegli il primo esercizio"}</strong>
            <span>Dalla libreria o scrivendone il nome. Se è nella tua scheda prende recupero e indicazioni{isAlone() ? "" : " del coach"}. Il bonus resta a parte: non cambia la scheda né le proposte della prossima seduta.</span>
          </div>
          <button type="button" className="btn lg block" onClick={() => setPicker(true)}>
            <Plus size={18} strokeWidth={2} aria-hidden="true" />{blocks.length ? "Prossimo esercizio" : "Primo esercizio"}
          </button>
        </div>
      )}
      {!block && (blocks.length > 0 || !isBonus) && (
        <div className="stack gym-end">
          <div className="page-head">
            <span className="eyebrow">Fine seduta · {doneCount}/{totalSets} serie</span>
            <h1>{w.session_name}</h1>
          </div>
          {!readOnly && !isBonus && session && <EndCheck items={missing} onOpen={openMissing} />}
          <div className="gym-times" role="group" aria-label="Orari della seduta">
            <label className="field">
              <span className="eyebrow">Inizio</span>
              <PickerInput className="input num" readOnly={readOnly} value={hhmm(w.started_at)}
                onCommit={v => saveTimes({ started_at: withTime(w.started_at, w.performed_on, v) })} />
            </label>
            <label className="field">
              <span className="eyebrow">Fine</span>
              <PickerInput className="input num" readOnly={readOnly} value={hhmm(w.finished_at)}
                onCommit={v => saveTimes({ finished_at: withTime(w.finished_at || w.started_at, w.performed_on, v) })} />
            </label>
            {!readOnly && !late && <p className="muted hint">L'inizio è quando hai avviato la seduta, la fine si segna da sola quando la termini. Se te ne sei dimenticato, correggile qui.</p>}
          </div>
          <div className="qfield field">
            <label htmlFor="w-notes">Note sulla seduta</label>
            <textarea id="w-notes" className="input" rows={4} readOnly={readOnly}
              placeholder="Come è andata, sensazioni, dolori…" value={w.notes || ""} onChange={e => saveNotes(e.target.value)} />
          </div>
          {!readOnly && !confirmEnd && <button className="btn lg block" type="button" onClick={() => setConfirmEnd(true)}>Termina la seduta</button>}
          {!readOnly && confirmEnd && (
            <div className="gym-confirm" role="alertdialog" aria-label="Termina la seduta">
              <p>{missing.length ? `${missing.length === 1 ? "Resta una cosa" : `Restano ${missing.length} cose`} da completare. Vuoi chiudere lo stesso?`
                : doneCount < totalSets ? `Hai segnato ${doneCount} serie su ${totalSets}. Vuoi chiudere lo stesso?` : "Chiudere la seduta?"}</p>
              {finishError && <p className="error" role="alert">{finishError}</p>}
              <button className="btn lg block" type="button" onClick={() => (finishError ? retrySave() : finish("done"))}>{finishError ? "Riprova" : "Sì, termina"}</button>
              <button className="btn ghost block" type="button" onClick={() => setConfirmEnd(false)}>Continua ad allenarti</button>
            </div>
          )}
        </div>
      )}

      <nav className="gym-pager" aria-label="Esercizio precedente o successivo">
        <button type="button" className="btn ghost" disabled={current === 0} onClick={() => goTo(current - 1)}>
          <ArrowLeft size={18} strokeWidth={1.5} aria-hidden="true" />Precedente
        </button>
        {block && (
          <button type="button" className="btn ghost" onClick={() => goTo(current + 1)}>
            {current + 1 < blocks.length ? "Successivo" : isBonus ? "Fine bonus" : "Fine seduta"}<ArrowRight size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        )}
      </nav>

      <div className="gym-dock">
        <RestTimer rest={rest} onChange={setRest} next={upcomingText} nextParts={upcomingParts} />
        {block && !readOnly && (nextSet
          ? <button type="button" className="btn lg block" onClick={() => complete(nextSet.ex, nextSet.i, block.items)}>
              {nextSet.warm ? "Registra il riscaldamento" : `Registra serie ${nextSet.i + 1}`}{block.items.length > 1 ? ` · ${nextSet.ex.group_label || nextSet.ex.name}` : ""}
            </button>
          : isBonus && current + 1 >= blocks.length
            ? <button type="button" className="btn lg block" onClick={() => setPicker(true)}>
                <Plus size={18} strokeWidth={2} aria-hidden="true" />Scegli il prossimo esercizio
              </button>
            : <button type="button" className="btn lg block" onClick={() => goTo(current + 1)}>
              {current + 1 < blocks.length ? "Prossimo esercizio" : "Vai alla fine della seduta"}<ArrowRight size={18} strokeWidth={1.5} aria-hidden="true" />
            </button>)}
      </div>
      {isBonus && <ExercisePicker open={picker} onClose={() => setPicker(false)} catalog={pickCatalog} multi={false} title="Prossimo esercizio" onPick={pickBonus} />}
    </section>
    </MethodInfoProvider>
  );
}
