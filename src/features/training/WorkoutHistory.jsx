import { useEffect, useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import { formatDay } from "../../lib/format.js";
import { loadWorkouts } from "./trainingApi.js";
import { setTrends } from "../../lib/workoutTrend.js";

const TREND = { up: "aumentato", down: "diminuito" };
const trendLabel = (t, what) => (t ? `, ${what} ${TREND[t]} rispetto alla volta prima` : "");

const STATUS = { done: "Completata", skipped: "Saltata", in_progress: "In corso" };
export const formatLoad = (load, bodyweight) => {
  if (load === null || load === undefined || load === "") return "—";
  const n = Number(load);
  if (bodyweight && n === 0) return "corpo libero";
  return `${bodyweight ? "+" : ""}${String(n).replace(".", ",")} kg`;
};

// Sedute registrate dall'atleta: serie per esercizio, note per serie e della seduta.
export default function WorkoutHistory({ athleteId }) {
  const [data, setData] = useState(undefined);
  const [open, setOpen] = useState({});

  useEffect(() => { loadWorkouts(athleteId).then(setData).catch(() => setData({ workouts: [], sets: [] })); }, [athleteId]);
  // Verde se carico o ripetizioni sono saliti rispetto alla volta precedente, rosso se sono scesi (6/12).
  const trends = useMemo(() => (data ? setTrends(data.workouts, data.sets) : new Map()), [data]);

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

  return (
    <div className="history">
      {trends.size > 0 && (
        <p className="muted hint history-legend">
          <span className="trend up">verde</span> carico o ripetizioni in aumento, <span className="trend down">rosso</span> in calo, rispetto alla volta precedente con lo stesso esercizio.
        </p>
      )}
      {months.map(m => (
        <section key={m.key} className="history-month" aria-label={m.label}>
          <h2 className="eyebrow">{m.label} · {m.items.filter(w => w.status === "done").length} sedute</h2>
          <ul className="history-list">
            {m.items.map(w => {
              const sets = data.sets.filter(s => s.workout_id === w.id).sort((a, b) => a.set_index - b.set_index);
              const byExercise = [];
              for (const s of sets) {
                const key = s.session_exercise_id || s.exercise_name;
                let g = byExercise.find(x => x.key === key);
                if (!g) byExercise.push(g = { key, name: s.exercise_name, sets: [] });
                g.sets.push(s);
              }
              const isOpen = open[w.id];
              const d = new Date(`${w.performed_on}T12:00:00`);
              const done = sets.filter(s => s.done_at).length;
              return (
                <li key={w.id} className={`history-row ${w.status}`}>
                  <button type="button" className="history-toggle" aria-expanded={Boolean(isOpen)} onClick={() => setOpen({ ...open, [w.id]: !isOpen })}>
                    <span className="history-date num" aria-hidden="true">
                      <strong>{d.getDate()}</strong>{d.toLocaleDateString("it-IT", { weekday: "short" })}
                    </span>
                    <span className="history-main">
                      <span className="history-name">{w.session_name || "Seduta"}</span>
                      <span className="muted">{STATUS[w.status]}{w.status !== "skipped" ? ` · ${done} serie` : ""}{byExercise.length ? ` · ${byExercise.length} ${byExercise.length === 1 ? "esercizio" : "esercizi"}` : ""}{w.notes || Object.keys(w.exercise_notes || {}).length ? " · con note" : ""}</span>
                    </span>
                    <ChevronDown size={18} strokeWidth={1.5} aria-hidden="true" className="history-chev" />
                  </button>
                  {isOpen && (
                    <div className="history-body">
                      <span className="sr-only">{formatDay(w.performed_on)}</span>
                      {w.notes && <p className="coach-cue"><span><strong>Nota della seduta:</strong> {w.notes}</span></p>}
                      {byExercise.length === 0 && <span className="muted">Nessuna serie registrata.</span>}
                      {byExercise.map(g => (
                        <div key={g.key} className="history-ex-block">
                          <div className="history-ex">{g.name}</div>
                          {(w.warmups?.[g.key] || []).some(r => r.done_at) && (
                            <p className="muted history-ex-note">Riscaldamento: <span className="num">{w.warmups[g.key].filter(r => r.done_at).map(r => `${formatLoad(r.load, false)} × ${r.reps ?? "—"}`).join(", ")}</span></p>
                          )}
                          <ol className="history-sets">
                            {g.sets.map(s => (
                              <li key={s.id} className={s.done_at ? "" : "muted"}>
                                {(() => {
                                  const t = trends.get(s.id);
                                  const p = t?.prev;
                                  return (
                                    <span className="num" title={p ? `Volta prima: ${formatLoad(p.load, false)} × ${p.reps ?? "—"}` : undefined}>
                                      <span className={t?.load ? `trend ${t.load}` : undefined}>{formatLoad(s.load, false)}</span>
                                      {" × "}
                                      <span className={t?.reps ? `trend ${t.reps}` : undefined}>{s.reps ?? "—"}</span>
                                      {(t?.load || t?.reps) && <span className="sr-only">{trendLabel(t.load, "carico")}{trendLabel(t.reps, "ripetizioni")}</span>}
                                    </span>
                                  );
                                })()}{s.note ? <span className="muted"> · {s.note}</span> : ""}{!s.done_at ? " · non completata" : ""}
                              </li>
                            ))}
                          </ol>
                          {w.exercise_notes?.[g.key] && <p className="muted history-ex-note">Nota: {w.exercise_notes[g.key]}</p>}
                        </div>
                      ))}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
