import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Award, Dumbbell, Layers, Repeat, Share, Trophy } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { useTrainingData } from "./useTrainingData.js";
import { durationMin } from "./WorkoutHistory.jsx";
import { todayIso } from "../../lib/format.js";
import { recapShareText, workoutRecap } from "../../lib/workoutRecap.js";
import { drawWorkoutCard, storyLook, storyText, workoutStory } from "../../lib/storyCard.js";
import { useBrand } from "../../lib/brand.jsx";
import Sheet from "../../ui/Sheet.jsx";
import StoryCanvas from "../../ui/StoryCanvas.jsx";
import ShareBar from "../recap/ShareBar.jsx";
import "../../styles/anno-2412.css";
import "../../styles/ritocchi-2512.css";

const longDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
const durationText = mins => (mins == null ? "" : mins >= 60 ? `${Math.floor(mins / 60)} h ${String(mins % 60).padStart(2, "0")} min` : `${mins} min`);
const TITLES = ["Ottimo lavoro!", "Seduta chiusa, bravo!", "Fatto anche oggi!"];

// Immagine della seduta per le storie (Nave 24/12), con la grafica del riepilogo dell'anno e il nome dello studio.
function StorySheet({ story, workout, onText, message, onClose }) {
  const { brand } = useBrand();
  const [blob, setBlob] = useState(null);
  const draw = useCallback((ctx, t) => drawWorkoutCard(ctx, story, { look: storyLook(brand), t }), [story, brand]);
  return (
    <Sheet open onClose={onClose} title="Condividi la seduta">
      <div className="story-sheet">
        <StoryCanvas draw={draw} label={storyText(story)} onReady={setBlob} />
        <ShareBar blob={blob} filename={`seduta-${workout.performed_on}.png`} />
        <button type="button" className="btn link" onClick={onText}>Manda come testo</button>
        {message && <p className="muted hint" role="status" style={{ margin: 0 }}>{message}</p>}
      </div>
    </Sheet>
  );
}

// Riepilogo di fine seduta (Nave 10/12): compare appena l'atleta termina la seduta, per chiudere con
// qualcosa di motivante. Numero dell'allenamento, peso sollevato, serie, ripetizioni, miglior serie e record.
export default function WorkoutRecap() {
  const { workoutId } = useParams();
  const actor = useActor();
  const navigate = useNavigate();
  const data = useTrainingData(actor.id);
  const [total, setTotal] = useState(null);
  const [shared, setShared] = useState("");
  const [story, setStory] = useState(null);

  const workout = data.workouts.find(w => w.id === workoutId) || (data.bonusWorkouts || []).find(w => w.id === workoutId) || null;
  const session = data.program?.sessions?.find(s => s.id === workout?.session_id) || null;
  const recap = useMemo(() => (workout ? workoutRecap({ workout, workouts: data.workouts, sets: data.sets, exercises: session?.exercises || [] }) : null),
    [workout, data.workouts, data.sets, session]);

  // Numero progressivo contato sul server (lo storico sul telefono ha solo le ultime sedute); senza rete quello locale.
  useEffect(() => {
    if (!workout) return;
    let active = true;
    supabase.from("workout_logs").select("id", { count: "exact", head: true })
      .eq("athlete_id", actor.id).eq("status", "done").lte("performed_on", workout.performed_on)
      .then(({ count, error }) => { if (active && !error && count != null) setTotal(count); });
    return () => { active = false; };
  }, [actor.id, workout?.id, workout?.performed_on]);

  if (!workout) {
    if (data.loading) return <p className="muted">Caricamento…</p>;
    return <div className="notice">Seduta non trovata. <Link to="/allenamento">Torna all'allenamento</Link></div>;
  }

  const n = Math.max(total || 0, recap.localCount);
  const mins = durationMin(workout);
  const past = workout.performed_on !== todayIso(); // registrata o riletta dopo: niente «oggi»
  const title = past ? TITLES[n % 2] : TITLES[n % TITLES.length];
  const readOnly = actor.assisting;

  const share = async () => {
    const text = recapShareText({ workout, recap, total: n, durationText: durationText(mins) });
    try {
      if (navigator.share) { await navigator.share({ title: workout.session_name || "Allenamento", text }); return; }
      await navigator.clipboard.writeText(text);
      setShared("Copiato: incollalo dove vuoi.");
    } catch (e) {
      if (e?.name !== "AbortError") setShared("Non sono riuscito a condividerlo.");
    }
  };

  // "Non hai finito?": riapre la seduta come in corso e torna in palestra.
  // Se la seduta è già inviata non è più in coda: ci rimette prima le sue serie, come il registro.
  const resume = async () => {
    if (!data.outbox.get(workout.id)) {
      data.outbox.putWorkout(workout);
      for (const s of data.sets.filter(x => x.workout_id === workout.id)) data.outbox.putSet(workout.id, s);
    }
    data.outbox.putWorkout({ ...data.outbox.get(workout.id).workout, status: "in_progress", finished_at: null });
    data.setPending(data.outbox.pendingCount());
    data.sync();
    navigate(`/allenamento/seduta/${workout.id}`, { replace: true });
  };

  return (
    <section className="recap" aria-labelledby="recap-title">
      <div className="recap-hero">
        <div className="recap-burst" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => <i key={i} style={{ "--i": i }} />)}
          <span className="recap-medal"><Trophy size={34} strokeWidth={1.75} /></span>
        </div>
        <h1 id="recap-title">{title}</h1>
        <p className="recap-sub">
          {n > 0 && <>Il tuo <span className="num">{n}°</span> allenamento</>}
          {n > 0 && recap.weekCount > 0 && " · "}
          {recap.weekCount > 0 && <><span className="num">{recap.weekCount}°</span> questa settimana</>}
        </p>
      </div>

      <article className="recap-card">
        <header>
          <h2>{workout.session_name || "Allenamento"}</h2>
          <p className="muted">{longDay(workout.performed_on)}{mins ? <> · <span className="num">{durationText(mins)}</span></> : null}</p>
        </header>
        <dl className="recap-stats">
          {recap.volume > 0 && (
            <div><dt><span className="recap-ic" aria-hidden="true"><Dumbbell size={18} strokeWidth={1.75} /></span>Peso sollevato</dt>
              <dd className="num">{recap.volume.toLocaleString("it-IT", { useGrouping: "always" })}<small> kg</small></dd></div>
          )}
          <div><dt><span className="recap-ic" aria-hidden="true"><Layers size={18} strokeWidth={1.75} /></span>Serie</dt><dd className="num">{recap.sets}</dd></div>
          {recap.reps > 0 && <div><dt><span className="recap-ic" aria-hidden="true"><Repeat size={18} strokeWidth={1.75} /></span>Ripetizioni</dt><dd className="num">{recap.reps}</dd></div>}
        </dl>
        {recap.records > 0 && (
          <p className="recap-records"><Award size={16} strokeWidth={2} aria-hidden="true" />
            {recap.records === 1 ? `Un nuovo record di carico${past ? "" : " oggi"}` : `${recap.records} nuovi record di carico${past ? "" : " oggi"}`}
          </p>
        )}
        {recap.exercises.length > 0 ? (
          <table className="recap-table">
            <thead><tr><th scope="col">Esercizio</th><th scope="col">Miglior serie</th></tr></thead>
            <tbody>
              {recap.exercises.map(r => (
                <tr key={r.key}>
                  <th scope="row"><span className="num">{r.count} ×</span> {r.name}</th>
                  <td className="num">{r.record && <span className="recap-pr" title="Nuovo record di carico">PR</span>}{String(r.bestText).replace(/ /g, "\u00a0")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : <p className="muted" style={{ margin: 0 }}>Nessuna serie segnata come fatta.</p>}
      </article>

      <div className="recap-actions">
        <button type="button" className="btn lg block" onClick={() => navigate("/allenamento", { replace: true })}>Fatto</button>
        <button type="button" className="btn secondary lg block" onClick={() => { setShared(""); setStory(workoutStory({ workout, recap, total: n, durationText: durationText(mins) })); }}><Share size={18} strokeWidth={1.75} aria-hidden="true" />Condividi</button>
        {!readOnly && workout.performed_on === todayIso() && (
          <p className="recap-resume muted">Non hai finito? <button type="button" className="btn link" onClick={resume}>Riprendi l'allenamento</button></p>
        )}
      </div>
      {story && <StorySheet story={story} workout={workout} onText={share} message={shared} onClose={() => setStory(null)} />}
    </section>
  );
}
