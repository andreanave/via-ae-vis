import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowDown, ArrowUp, ChevronDown, FoldVertical, Highlighter, MessageCircle, Trash2 } from "lucide-react";
import { legendOf, loadMarks, saveMark, setTarget as markSet, swatch, workoutTarget } from "../../lib/coachMarks.js";
import { repsUnit } from "../../lib/timedSets.js";
import { repsText } from "../../lib/unilateral.js";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { MarkSheet, LegendSheet } from "./MarkSheet.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { keepTogether } from "../../ui/text.js";
import { formatDay } from "../../lib/format.js";
import { deleteWorkout, loadAthleteVersions, loadWorkouts } from "./trainingApi.js";
import { outOfRangeSets, setTrends, workoutVerdicts } from "../../lib/workoutTrend.js";

const TREND = { up: "aumentato", down: "diminuito" };
const trendLabel = (t, what) => (t ? `, ${what} ${TREND[t]} rispetto alla volta prima` : "");

const STATUS = { done: "Completata", skipped: "Saltata", in_progress: "In corso" };
export const formatLoad = (load, bodyweight) => {
  if (load === null || load === undefined || load === "") return "—";
  const n = Number(load);
  if (bodyweight && n === 0) return "corpo libero";
  return `${bodyweight ? "+" : ""}${String(n).replace(".", ",")} kg`;
};

// Durata in minuti tra inizio e fine (null se manca uno dei due o se è assurda).
export const durationMin = w => {
  const a = Date.parse(w?.started_at || ""), b = Date.parse(w?.finished_at || "");
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return null;
  const m = Math.round((b - a) / 60000);
  return m > 0 && m < 600 ? m : null;
};
const clockOf = iso => (iso ? new Date(iso).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" }) : "—");

// Serie della seduta raggruppate per esercizio, nell'ordine in cui sono state fatte: conta l'ora della prima serie
// spuntata. Il numero della serie non basta, perché ogni esercizio riparte da zero e l'ordine tra esercizi uscirebbe
// a caso (Nave 26/12). Gli esercizi senza nessuna serie spuntata vanno in fondo.
const firstDone = g => Math.min(...g.sets.map(s => Date.parse(s.done_at || "") || Infinity));
export const groupSets = (sets, w) => {
  // I riscaldamenti aggiunti vanno in testa alle serie allenanti (Nave 8/12).
  const rank = s => (s.kind === "warmup" ? -1e6 : 0) + s.set_index;
  const mine = sets.filter(s => s.workout_id === w.id).sort((a, b) => rank(a) - rank(b));
  const out = [];
  for (const s of mine) {
    const key = s.session_exercise_id || s.exercise_name;
    let g = out.find(x => x.key === key);
    if (!g) out.push(g = { key, name: s.exercise_name, sets: [] });
    g.sets.push(s);
  }
  const at = new Map(out.map(g => [g, firstDone(g)]));
  return out.sort((a, b) => (at.get(a) === at.get(b) ? 0 : at.get(a) - at.get(b)));
};

// Sedute registrate dall'atleta (diario): elenco per mese; toccando una seduta si apre la sua "fotografia"
// in un pannello, con orari, durata, serie per esercizio, riscaldamento, serie aggiunte e note (Nave 7/12).
// Colori automatici (Nave 21/12): quelli di «Aumento» e «Riduzione» della legenda del coach, così automatico e a mano parlano uguale.
const autoColors = legend => ({ up: swatch(legend, "up")?.color || "#7fbf7b", down: swatch(legend, "down")?.color || "#e9a3a3" });

export default function WorkoutHistory({ athleteId, editable = false, deletable = editable, onReply, coachId = null, hideWarmups = false, checkReps = false }) {
  // Segni del coach (Nave 19/12): colori e note sugli storici; senza coach si vedono solo quelli condivisi.
  const [prefs, updatePrefs] = useCoachPrefs(coachId);
  const legend = legendOf(prefs);
  const [marks, setMarks] = useState([]);
  const [marking, setMarking] = useState(null); // { target, title }
  const [legendOpen, setLegendOpen] = useState(false);
  useEffect(() => { loadMarks(athleteId).then(setMarks); }, [athleteId]);
  const markOf = target => marks.find(m => m.target === target) || null;
  const doMark = async values => {
    const saved = await saveMark(athleteId, marking.target, values);
    setMarks(list => [...list.filter(m => m.target !== marking.target), ...(saved ? [saved] : [])]);
  };
  const [data, setData] = useState(undefined);
  const [openId, setOpenId] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [deleteState, setDeleteState] = useState("idle");
  const close = () => { setOpenId(null); setConfirming(false); setDeleteState("idle"); };
  // Seduta registrata per sbaglio o doppia (Nave 10/12): la elimina l'atleta, o il coach da dentro l'atleta.
  const remove = async w => {
    setDeleteState("busy");
    try {
      await deleteWorkout(w);
      setData(d => ({ workouts: d.workouts.filter(x => x.id !== w.id), sets: d.sets.filter(x => x.workout_id !== w.id) }));
      close();
    } catch { setDeleteState("error"); }
  };

  useEffect(() => { loadWorkouts(athleteId).then(setData).catch(() => setData({ workouts: [], sets: [] })); }, [athleteId]);
  // Verde se la serie è migliorata rispetto alla volta precedente, rosso se è peggiorata (6/12, regola del 24/12).
  const trends = useMemo(() => (data ? setTrends(data.workouts, data.sets) : new Map()), [data]);
  // Ripetizioni fuori da quelle richieste (Nave 24/12), solo per il coach: servono le versioni della scheda, che
  // l'atleta non legge (lui ha già l'avviso durante la seduta). Se non arrivano, il resto del diario resta com'è.
  const [versions, setVersions] = useState([]);
  useEffect(() => { if (checkReps) loadAthleteVersions(athleteId).then(setVersions).catch(() => setVersions([])); }, [athleteId, checkReps]);
  const offRange = useMemo(() => (data ? outOfRangeSets(data.workouts, data.sets, versions) : new Map()), [data, versions]);

  if (data === undefined) return <p className="muted">Caricamento…</p>;
  if (!data.workouts.length) return <div className="notice">Nessuna seduta registrata finora.</div>;

  // Raggruppate per mese, con data in colonna e riepilogo: si scorre e si trova la seduta a colpo d'occhio.
  const months = [];
  for (const w of data.workouts) {
    const key = (w.performed_on || "").slice(0, 7);
    let m = months.find(x => x.key === key);
    if (!m) months.push(m = { key, label: new Date(`${key}-01T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" }), items: [] });
    m.items.push(w);
  }
  const sel = openId && data.workouts.find(w => w.id === openId);

  return (
    <div className="history">
      {offRange.size > 0 && (
        <p className="muted hint hist-key" style={{ "--up": autoColors(legend).up, "--down": autoColors(legend).down }}>
          <span className="hist-key-item"><span className="hist-verdict"><span className="up"><ArrowUp size={12} strokeWidth={2.5} aria-hidden="true" /></span></span>serie migliorate</span>
          <span className="hist-key-item"><span className="hist-verdict"><span className="down"><ArrowDown size={12} strokeWidth={2.5} aria-hidden="true" /></span></span>peggiorate</span>
          <span className="hist-key-item"><span className="hist-verdict"><span className="off"><FoldVertical size={12} strokeWidth={2.5} aria-hidden="true" /></span></span>fuori dalle ripetizioni richieste</span>
        </p>
      )}
      {months.map(m => (
        <section key={m.key} className="history-month" aria-label={m.label}>
          <h2 className="eyebrow">{m.label} · {m.items.filter(w => w.status === "done").length} sedute</h2>
          <ul className="history-list">
            {m.items.map(w => {
              const byExercise = groupSets(data.sets, w);
              const d = new Date(`${w.performed_on}T12:00:00`);
              const done = data.sets.filter(s => s.workout_id === w.id && s.done_at && s.kind !== "warmup").length;
              const mins = durationMin(w);
              const wm = markOf(workoutTarget(w.id));
              const wc = wm && swatch(legend, wm.color);
              const setMarks = data.sets.filter(x => x.workout_id === w.id && markOf(markSet(x.id))).length;
              const vv = workoutVerdicts(trends, data.sets.filter(x => x.workout_id === w.id && x.done_at && x.kind !== "warmup"));
              const off = data.sets.filter(x => x.workout_id === w.id && offRange.has(x.id)).length;
              return (
                <li key={w.id} className={`history-row ${w.status}${wc ? " marked" : ""}`} style={wc ? { "--mark": wc.color } : undefined} title={wm?.note || undefined}>
                  <button type="button" className="history-toggle" aria-haspopup="dialog" onClick={() => setOpenId(w.id)}>
                    <span className="history-date num" aria-hidden="true">
                      <strong>{d.getDate()}</strong>{d.toLocaleDateString("it-IT", { weekday: "short" })}
                    </span>
                    <span className="history-main">
                      <span className="history-name">{w.session_name || "Seduta"}</span>
                      <span className="muted">{keepTogether([
                        // «Completata» è la norma e non si scrive: si leggono subito durata e serie.
                        w.status !== "done" && STATUS[w.status],
                        w.status !== "skipped" && mins && `${mins} min`,
                        w.status !== "skipped" && `${done} serie`,
                        (w.notes || Object.keys(w.exercise_notes || {}).some(k => !k.startsWith("_"))) && "con note",
                        w.bonus && "bonus",
                        setMarks > 0 && `${setMarks} ${setMarks === 1 ? "segno" : "segni"}`,
                      ].filter(Boolean).join(" · "))}</span>
                    </span>
                    {(vv.up > 0 || vv.down > 0 || off > 0) && (
                      <span className="hist-verdict num" style={{ "--up": autoColors(legend).up, "--down": autoColors(legend).down }}
                        aria-label={[(vv.up > 0 || vv.down > 0) && `${vv.up} ${vv.up === 1 ? "serie migliorata" : "serie migliorate"}, ${vv.down} ${vv.down === 1 ? "peggiorata" : "peggiorate"} rispetto alla volta prima`,
                          off > 0 && `${off} serie fuori dalle ripetizioni richieste`].filter(Boolean).join("; ")}>
                        {vv.up > 0 && <span className="up"><ArrowUp size={12} strokeWidth={2.5} aria-hidden="true" />{vv.up}</span>}
                        {vv.down > 0 && <span className="down"><ArrowDown size={12} strokeWidth={2.5} aria-hidden="true" />{vv.down}</span>}
                        {off > 0 && <span className="off"><FoldVertical size={12} strokeWidth={2.5} aria-hidden="true" />{off}</span>}
                      </span>
                    )}
                    <ChevronDown size={18} strokeWidth={1.5} aria-hidden="true" className="history-chev" />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <Sheet open={Boolean(sel)} onClose={close} title={sel ? `${sel.session_name || "Seduta"} · ${formatDay(sel.performed_on)}` : ""}>
        {sel && coachId && (
          <button type="button" className={`btn ghost sm mark-workout${markOf(workoutTarget(sel.id)) ? " on" : ""}`} style={markOf(workoutTarget(sel.id)) ? { "--mark": swatch(legend, markOf(workoutTarget(sel.id)).color)?.color } : undefined}
            onClick={() => setMarking({ target: workoutTarget(sel.id), title: `Segna la seduta del ${formatDay(sel.performed_on)}` })}>
            <Highlighter size={16} strokeWidth={1.75} aria-hidden="true" />{markOf(workoutTarget(sel.id)) ? "Seduta segnata" : "Segna la seduta"}
          </button>
        )}
        {sel && markOf(workoutTarget(sel.id))?.note && <p className="mark-note-line" style={{ "--mark": swatch(legend, markOf(workoutTarget(sel.id)).color)?.color }}>{markOf(workoutTarget(sel.id)).note}</p>}
        {sel && <WorkoutSnapshot w={sel} groups={groupSets(data.sets, sel).map(g => (hideWarmups ? { ...g, sets: g.sets.filter(x => x.kind !== "warmup") } : g)).filter(g => g.sets.length)} trends={trends} offRange={offRange} onReply={onReply} hideWarmups={hideWarmups}
          marks={{ of: t => markOf(t), legend, edit: coachId ? (target, title) => setMarking({ target, title }) : null }} />}
        {sel && editable && sel.status !== "skipped" && (
          <Link to={sel.bonus ? `/allenamento/bonus/${sel.id}` : sel.status === "in_progress" ? `/allenamento/seduta/${sel.id}` : `/allenamento/registro/${sel.id}`} className="btn secondary block" style={{ marginTop: "1rem" }}>
            {sel.status === "in_progress" ? "Riprendi la seduta" : "Correggi serie, carichi e ripetizioni"}
          </Link>
        )}
        {sel && deletable && (confirming ? (
          <div className="notice history-delete" role="alert">
            <p style={{ margin: 0 }}>Eliminare {sel.session_name || "la seduta"} del {formatDay(sel.performed_on)}? Le serie registrate si perdono e non si può annullare.</p>
            {deleteState === "error" && <p className="error" style={{ margin: 0 }}>Non sono riuscito a eliminarla: controlla la connessione e riprova.</p>}
            <div className="history-delete-actions">
              <button type="button" className="btn danger" disabled={deleteState === "busy"} onClick={() => remove(sel)}>{deleteState === "busy" ? "Elimino…" : "Elimina"}</button>
              <button type="button" className="btn ghost" disabled={deleteState === "busy"} onClick={() => setConfirming(false)}>Annulla</button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn link block history-delete-btn" onClick={() => setConfirming(true)}>
            <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />Elimina la seduta
          </button>
        ))}
      </Sheet>
      <MarkSheet open={Boolean(marking)} title={marking?.title} mark={marking ? markOf(marking.target) : null} legend={legend}
        onSave={doMark} onClose={() => setMarking(null)} onEditLegend={() => setLegendOpen(true)} />
      <LegendSheet open={legendOpen} legend={legend} onSave={list => updatePrefs({ markLegend: list })} onClose={() => setLegendOpen(false)} />
    </div>
  );
}

function WorkoutSnapshot({ w, groups, trends, offRange, onReply, marks = null, hideWarmups = false }) {
  const mins = durationMin(w);
  const work = groups.flatMap(g => g.sets).filter(s => s.done_at && s.kind !== "warmup");
  const anyTrend = work.some(s => trends.get(s.id)?.verdict);
  const anyOff = work.some(s => offRange.has(s.id));
  const colors = autoColors(marks?.legend || []);
  return (
    <div className="stack" style={{ gap: "0.75rem" }}>
      <dl className="snap-head">
        <div><dt>Inizio</dt><dd className="num">{clockOf(w.started_at)}</dd></div>
        <div><dt>Fine</dt><dd className="num">{w.status === "in_progress" ? "in corso" : clockOf(w.finished_at)}</dd></div>
        <div><dt>Durata</dt><dd className="num">{mins ? `${mins} min` : "—"}</dd></div>
      </dl>
      <p className="muted hint" style={{ margin: 0 }}>{STATUS[w.status]} · {work.length} serie allenanti · {groups.length} {groups.length === 1 ? "esercizio" : "esercizi"}{w.exercise_notes?._late ? " · registrata dopo" : ""}</p>
      {w.notes && <p className="coach-cue"><span><strong>Nota della seduta:</strong> {w.notes}</span></p>}
      {anyTrend && (
        <p className="muted hint history-legend" style={{ "--up": colors.up, "--down": colors.down }}>
          In automatico: <span className="trend up">verde</span> la serie è migliorata, <span className="trend down">rosso</span> è peggiorata rispetto alla volta prima
          (più carico è un miglioramento anche con meno ripetizioni).{marks?.edit ? " Il tuo segno a mano, con l'evidenziatore, vale sopra quello automatico." : ""}
        </p>
      )}
      {anyOff && <p className="muted hint history-legend"><span className="reps-off">Giallo</span> ripetizioni sotto o sopra quelle richieste dalla scheda, qualunque sia il carico.</p>}
      {groups.length === 0 && <span className="muted">Nessuna serie registrata.</span>}
      {groups.map(g => {
        const warm = hideWarmups ? [] : (w.warmups?.[g.key] || []).filter(r => r.done_at);
        let n = 0;
        return (
          <section key={g.key} className="snap-ex">
            <div className="snap-ex-head">
              <h3>{g.name}</h3>
              {/* «Rispondi in chat» con le serie già citate (Nave 11/12). */}
              {onReply && (
                <button type="button" className="btn ghost sm" onClick={() => onReply({
                  source: "seduta", day: w.performed_on,
                  label: `${g.name} · ${w.session_name || "seduta"} del ${formatDay(w.performed_on)}`,
                  value: g.sets.filter(s => s.done_at && s.kind !== "warmup").map(s => `${s.resistance || formatLoad(s.load, false)}×${repsText(s)}`).join(" · "),
                })}><MessageCircle size={16} strokeWidth={1.5} aria-hidden="true" />Rispondi</button>
              )}
            </div>
            {warm.length > 0 && <p className="muted history-ex-note" style={{ margin: 0 }}>Riscaldamento: <span className="num">{warm.map(r => `${formatLoad(r.load, false)} × ${r.reps ?? "—"}`).join(", ")}</span></p>}
            <ol className="snap-sets">
              {g.sets.map(s => {
                const t = trends.get(s.id);
                const off = offRange.get(s.id);
                const p = t?.prev;
                const isWarm = s.kind === "warmup";
                if (!isWarm) n += 1;
                const pos = n; // il numero di questa serie (n cambia con le righe dopo)
                const mk = marks?.of(markSet(s.id));
                const mc = mk && swatch(marks.legend, mk.color);
                // Senza un segno a mano, la serie si colora da sola se è migliorata o peggiorata.
                const auto = !mk && s.done_at && !isWarm ? t?.verdict : null;
                return (
                  <li key={s.id} className={`${s.done_at ? "" : "muted"}${mk ? " marked" : ""}${auto ? ` auto ${auto}` : ""}`}
                    style={mc ? { "--mark": mc.color } : auto ? { "--mark": colors[auto] } : undefined}
                    title={mk ? [mc?.label, mk.note].filter(Boolean).join(" · ") : undefined}>
                    <span className="num snap-n">{isWarm ? "R" : n}</span>
                    <span>
                      <span className="num" title={p ? `Volta prima: ${formatLoad(p.load, false)} × ${repsUnit(p)}` : undefined}>
                        {/* Il singolo numero si colora solo se va nel verso della serie: con più carico, le ripetizioni in meno non sono rosse. */}
                        <span className={t?.load && t.load === t.verdict && !s.resistance ? `trend ${t.load}` : undefined}>{s.resistance || formatLoad(s.load, false)}</span>
                        {" × "}
                        <span className={off ? "reps-off" : t?.reps && t.reps === t.verdict ? `trend ${t.reps}` : undefined}>{s.reps ?? "—"}</span>
                        {s.reps_strong != null && s.reps_strong !== s.reps && <span className="limb-strong" title="Ripetizioni dell'arto forte">/{s.reps_strong}</span>}
                        {s.timed && s.reps != null && "\u00a0s"}
                        {(t?.load || t?.reps) && <span className="sr-only">{trendLabel(t.load, "carico")}{trendLabel(t.reps, s.timed ? "secondi" : "ripetizioni")}</span>}
                        {auto && <span className="sr-only">{auto === "up" ? ", serie migliorata" : ", serie peggiorata"}</span>}
                      </span>
                      {off && <span className="reps-off-note">{off.side === "low" ? "sotto" : "sopra"} {keepTogether(off.range)}</span>}
                      {s.extra && <span className="snap-tag">{isWarm ? "riscaldamento aggiunto" : "aggiunta"}</span>}
                      {s.note ? <span className="muted"> · {s.note}</span> : ""}{!s.done_at ? " · non completata" : ""}
                      {mk?.note && <span className="mark-note">{mk.note}</span>}
                    </span>
                    {marks?.edit && (
                      <button type="button" className="icon-btn mark-btn" aria-label={`${mk ? "Cambia il segno" : "Segna"} della serie ${isWarm ? "di riscaldamento" : pos}`}
                        onClick={() => marks.edit(markSet(s.id), `${g.name} · serie ${isWarm ? "R" : pos}`)}>
                        <Highlighter size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                );
              })}
            </ol>
            {w.exercise_notes?.[g.key] && <p className="muted history-ex-note" style={{ margin: 0 }}>Nota: {w.exercise_notes[g.key]}</p>}
          </section>
        );
      })}
    </div>
  );
}
