import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { aiReadReason, aiToolsStatus, callAi } from "../../lib/aiRead.js";
import { loadConsent } from "../../lib/aiConsent.js";
import { addDays, weekEndFor } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { weekText } from "../../lib/weekSummary.js";
import { loadEntries, loadSettings, loadWeekly } from "./checkinApi.js";
import "../../styles/ia-chiedi-2112.css";

const LISTS = [["main", "In breve"], ["notes", "Dalle note"], ["ask", "Da chiedere"]];

// Riassunto della settimana per il coach (Nave 21/12): si fa solo quando lo chiede, non si salva e non lo vede l'atleta.
export default function WeekSummary({ athlete, readOnly }) {
  const [ok, setOk] = useState(null);
  const [consent, setConsent] = useState(undefined);
  const [back, setBack] = useState(1); // 0 = settimana in corso, 1 = la scorsa
  const [state, setState] = useState({});
  useEffect(() => {
    let active = true;
    setState({});
    aiToolsStatus().then(s => active && setOk(Boolean(s.summary_ok)));
    loadConsent(athlete.id).then(c => active && setConsent(c)).catch(() => active && setConsent(null));
    return () => { active = false; };
  }, [athlete.id]);
  if (!ok || readOnly || consent === undefined) return null;

  const run = async () => {
    setState({ busy: true });
    try {
      const config = await loadSettings(athlete.id);
      if (!config) { setState({ note: "I check-in di questo atleta non sono ancora impostati." }); return; }
      const weekEnd = addDays(weekEndFor(todayIso(), config.weekday), -7 * back);
      const from = addDays(weekEnd, -13);
      const [entries, weekly, w] = await Promise.all([
        loadEntries(athlete.id, from, weekEnd), loadWeekly(athlete.id, weekEnd),
        supabase.from("workout_logs").select("performed_on, status").eq("athlete_id", athlete.id).gte("performed_on", from).lte("performed_on", weekEnd),
      ]);
      if (w.error) throw w.error;
      const text = weekText({ config, entries, weekly, workouts: w.data || [], weekEnd, names: [athlete.full_name, athlete.nickname] });
      if (!text) { setState({ note: "In questa settimana non c'è ancora niente da riassumere." }); return; }
      const res = await callAi({ task: "summary", text, subject: athlete.id });
      setState(res?.error ? { note: aiReadReason(res.reason) } : { ...res.summary, weekEnd });
    } catch { setState({ note: "Non riesco a leggere la settimana. Controlla la connessione e riprova." }); }
  };

  return (
    <section className="week-ai" aria-label="Riassunto della settimana con l'IA">
      <div className="week-ai-head">
        <div className="seg" role="group" aria-label="Settimana da riassumere">
          {[[1, "Scorsa"], [0, "In corso"]].map(([v, l]) => (
            <button key={v} type="button" className="seg-btn" aria-pressed={back === v} aria-selected={back === v} disabled={state.busy} onClick={() => { setBack(v); setState({}); }}>{l}</button>
          ))}
        </div>
        <button type="button" className="btn secondary sm" disabled={state.busy || !consent?.granted} onClick={run}>
          <Sparkles size={16} strokeWidth={1.75} aria-hidden="true" />{state.busy ? "Leggo la settimana…" : "Riassumi la settimana"}
        </button>
      </div>
      {!consent?.granted && <p className="muted hint">{consent ? "L'atleta ha scelto di non far leggere i suoi dati all'IA." : "Serve il consenso dell'atleta: lo trova nella sua schermata Oggi e nelle impostazioni."}</p>}
      {state.note && <p role="status">{state.note}</p>}
      {state.main && (
        <div role="status">
          {LISTS.filter(([k]) => state[k]?.length).map(([k, label]) => (
            <div key={k}><h4>{label}{k === "main" ? `, settimana fino a ${formatDay(state.weekEnd)}` : ""}</h4><ul>{state[k].map((x, i) => <li key={i}>{x}</li>)}</ul></div>
          ))}
          <p className="muted hint">Scritto dall'IA dai dati qui sotto: controlla prima di usarlo.</p>
        </div>
      )}
    </section>
  );
}
