import { repsUnit } from "../../lib/timedSets.js";
import { useEffect, useState } from "react";
import { CalendarX2, ClipboardCheck, Dumbbell, History, MessageSquareText, Scale, Settings2, Trophy } from "lucide-react";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { DEFAULT_PREVIEW } from "./CoachViewSettings.jsx";
import { supabase } from "../../lib/supabase.js";
import { formatDay } from "../../lib/format.js";
import { addDays } from "../../lib/checkinMath.js";
import { sinceVisit, visitLabel } from "../../lib/sinceVisit.js";
import "../../styles/comunicati-1112.css";

const KEEP_MIN = 30;
const kg = v => `${String(v).replace(".", ",")} kg`;
const signed = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${String(Math.abs(v)).replace(".", ",")}`;

// Quando il coach aveva aperto la scheda l'ultima volta. Ricaricando la pagina entro mezz'ora si rivede lo
// stesso riquadro (sessionStorage), poi la visita di adesso diventa «l'ultima».
async function lastVisit(professionalId, athleteId, record) {
  const k = `app.visita.${athleteId}`;
  try {
    const kept = JSON.parse(sessionStorage.getItem(k) || "null");
    if (kept && Date.now() - kept.at < KEEP_MIN * 6e4) return kept.since;
  } catch { /* */ }
  const { data } = await supabase.from("coach_visits").select("visited_at").eq("professional_id", professionalId).eq("athlete_id", athleteId).maybeSingle();
  const since = data?.visited_at || null;
  try { sessionStorage.setItem(k, JSON.stringify({ since, at: Date.now() })); } catch { /* */ }
  if (record) {
    await supabase.from("coach_visits").upsert({ professional_id: professionalId, athlete_id: athleteId, visited_at: new Date().toISOString() },
      { onConflict: "professional_id,athlete_id" });
  }
  return since;
}

// «Dall'ultima visita» in cima alla scheda dell'atleta (Nave 11/12): record, peso, note, sedute fatte e saltate,
// check-in arrivati da quando il coach l'ha aperta l'ultima volta. Alla prima visita non compare.
// Personalizzabile (Nave 13/12): la rotella apre le voci da mostrare e lo stile (elenco o riquadri).
export default function SinceVisitCard({ athleteId, professionalId, readOnly, onSettings }) {
  const [state, setState] = useState(null);
  const [prefs] = useCoachPrefs(professionalId);
  useEffect(() => {
    let active = true;
    (async () => {
      const since = await lastVisit(professionalId, athleteId, !readOnly);
      if (!since) return;
      const sinceDay = since.slice(0, 10);
      const [w, e, wk] = await Promise.all([
        supabase.from("workout_logs").select("id, performed_on, status, session_name, notes, finished_at, synced_at")
          .eq("athlete_id", athleteId).gte("performed_on", addDays(sinceDay, -180)).then(r => r.data || []),
        supabase.from("daily_entries").select("day, values").eq("athlete_id", athleteId).eq("moment", "morning")
          .gte("day", addDays(sinceDay, -30)).then(r => r.data || []),
        supabase.from("weekly_checkins").select("week_end, status, confirmed_at").eq("athlete_id", athleteId)
          .eq("status", "confirmed").gt("confirmed_at", since).then(r => r.data || []),
      ]);
      const ids = w.filter(x => x.status === "done").map(x => x.id);
      const sets = ids.length
        ? (await supabase.from("set_logs").select("workout_id, exercise_name, load, reps, timed, kind, note").in("workout_id", ids)).data || []
        : [];
      if (active) setState({ since, news: sinceVisit({ since, workouts: w, sets, entries: e, weeklies: wk }) });
    })().catch(() => {});
    return () => { active = false; };
  }, [athleteId, professionalId, readOnly]);

  const style = prefs.previewStyle || "list";
  if (!state?.news || style === "off") return null;
  const { since, news } = state;
  const when = visitLabel(since);
  const keys = prefs.previewKeys || DEFAULT_PREVIEW;
  const on = k => keys.includes(k);
  const gear = onSettings && (
    <button type="button" className="icon-btn since-visit-gear" aria-label="Scegli cosa mostrare nell'anteprima" onClick={onSettings}>
      <Settings2 size={17} strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
  const rows = [];
  if (on("sedute") && (news.done || news.skipped.length)) {
    rows.push({ k: "sedute", icon: Dumbbell, text: [news.done ? `${news.done} ${news.done === 1 ? "seduta fatta" : "sedute fatte"}` : "", news.skipped.length ? `${news.skipped.length} ${news.skipped.length === 1 ? "saltata" : "saltate"}` : ""].filter(Boolean).join(" · ") });
  }
  if (on("record")) news.records.forEach((r, i) => rows.push({ k: `r${i}`, icon: Trophy, tone: "good", text: <><strong>Record</strong> {r.name}: {kg(r.load)}{r.reps ? ` × ${repsUnit(r)}` : ""} <span className="muted">(prima {kg(r.before)})</span></> }));
  if (on("peso") && news.weight) {
    const w = news.weight;
    rows.push({ k: "peso", icon: Scale, text: <><strong>Peso</strong> {w.from !== null ? <>{kg(w.from)} → {kg(w.to)} <span className="muted">({signed(w.diff)})</span></> : kg(w.to)}</> });
  }
  if (on("saltate")) news.skipped.forEach((s, i) => rows.push({ k: `s${i}`, icon: CalendarX2, tone: "warn", text: <><strong>Saltata</strong> {s.name}, {formatDay(s.day)}{s.note ? <> · «{s.note}»</> : ""}</> }));
  if (on("note")) news.notes.slice(0, 3).forEach((n, i) => rows.push({ k: `n${i}`, icon: MessageSquareText, text: <><strong>{n.where}</strong>, {formatDay(n.day)}: «{n.body}»</> }));
  if (on("note") && news.notes.length > 3) rows.push({ k: "altre", icon: MessageSquareText, text: <span className="muted">e altre {news.notes.length - 3} note</span> });
  if (on("checkin")) news.checkins.forEach(d => rows.push({ k: `c${d}`, icon: ClipboardCheck, text: <><strong>Check-in</strong> della settimana al {formatDay(d)}</> }));

  if (news.empty || rows.length === 0) {
    return <p className="since-visit-empty muted"><History size={15} aria-hidden="true" />Niente di nuovo dall'ultima visita ({when}).{gear}</p>;
  }
  return (
    <section className={`hf-card since-visit${style === "tiles" ? " tiles" : ""}`} aria-labelledby="since-visit-t">
      <h2 id="since-visit-t" className="since-visit-title"><History size={16} aria-hidden="true" />Dall'ultima visita <span className="muted">· {when}</span>{gear}</h2>
      <ul>
        {rows.map(r => {
          const Icon = r.icon;
          return <li key={r.k} className={r.tone || undefined}><Icon size={16} strokeWidth={1.75} aria-hidden="true" /><span>{r.text}</span></li>;
        })}
      </ul>
    </section>
  );
}
