import { BandSnow } from "../../ui/Winter.jsx";
import { useEffect, useMemo, useState } from "react";
import Ring from "../../ui/Ring.jsx";
import SectionTitle from "../../ui/SectionTitle.jsx";
import { Link } from "react-router-dom";
import { ArrowLeftRight, ArrowRight, Check, ChevronRight, ClipboardList, Clock, Dumbbell, Moon, NotebookPen, Pill, RotateCcw, Send, Sparkles, Toilet, UtensilsCrossed } from "lucide-react";
import { setSupplementTaken } from "../nutrition/mealLogApi.js";
import { clearDay, clearShift } from "../../lib/dayOverrides.js";
import { isShifted } from "../../lib/dayShift.js";
import { postToCoach } from "../../lib/coachPost.js";
import { useActor } from "../../lib/assist.jsx";
import { supabase } from "../../lib/supabase.js";
import { newId } from "../../lib/trainingOutbox.js";
import { callName, todayIso } from "../../lib/format.js";
import { addDays, formatNumber } from "../../lib/checkinMath.js";
import { cellOf, shortValue } from "../../lib/dayReport.js";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";
import { dayShortLabel } from "../../lib/fiber/planDay.js";
import { dayOnlyTimes, eatenTotals } from "../../lib/dayPlan.js";
import { useAthleteDay } from "./useAthleteDay.js";
import { useTonight } from "./useTonight.js";
import ChangeDaySheet from "./ChangeDaySheet.jsx";
import TodayTimesSheet from "./TodayTimesSheet.jsx";
import NextAppointment from "../report/NextAppointment.jsx";
import { AiConsentCard } from "./AiConsent.jsx";
import YearBanner from "../recap/YearBanner.jsx";
import CoachPinned from "./CoachPinned.jsx";
import SoloStart from "../solo/SoloStart.jsx";
import { MissedYesterday } from "../training/PastWorkoutSheet.jsx";
import { isAlone } from "../../lib/soloState.js";

const greeting = () => { const h = new Date().getHours(); return h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera"; };
const fmtKcal = v => Math.round(Number(v) || 0).toLocaleString("it-IT", { useGrouping: "always" });
const shortDate = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "numeric" });

// Video da caricare (revisione 6/12): esercizi con "Filma" nelle sedute fatte negli ultimi 14 giorni, finché
// l'atleta non spunta di averlo mandato (un post "video" in chat, come dalla seduta). Anche per sedute passate.
// Nei giorni di allenamento compaiono già dal mattino, per la seduta prevista oggi (Nave 10/12).
export const videoReminders = ({ training, sent, today, planned }) => {
  if (!sent || !training?.program) return [];
  const since = addDays(today, -14);
  const exercises = Object.fromEntries((training.program.sessions || []).map(s => [s.id, s.exercises || []]));
  const done = (training.workouts || [])
    .filter(w => w.status === "done" && w.performed_on >= since)
    .sort((a, b) => b.performed_on.localeCompare(a.performed_on))
    .flatMap(w => (exercises[w.session_id] || []).filter(ex => ex.film).map(ex => ({ w, ex })));
  // Seduta di oggi ancora da fare o in corso: la riga c'è da subito; finita la seduta resta la stessa voce.
  const todayPlan = planned?.session && !done.some(x => x.w.performed_on === today && x.w.session_id === planned.session.id)
    ? (planned.session.exercises || []).filter(ex => ex.film).map(ex => ({
      w: planned.workout || { id: `oggi-${planned.session.id}`, session_id: planned.session.id, session_name: planned.session.name, performed_on: today, planned: true },
      ex,
    }))
    : [];
  return [...todayPlan, ...done].filter(({ w, ex }) => !sent.some(c => c.exercise === ex.name && c.day === w.performed_on));
};

// La seduta più recente dell'elenco (già ordinato) e, a parte, quelle prima.
export const splitVideos = list => {
  const first = list[0]?.w;
  const same = v => v.w.id === first?.id;
  return { recent: list.filter(same), older: list.filter(v => !same(v)) };
};

function useVideoReminders(athleteId, training, planned) {
  const [sent, setSent] = useState(null);
  const [link, setLink] = useState(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const from = new Date(Date.now() - 21 * 864e5).toISOString();
    Promise.all([
      supabase.from("messages").select("context").eq("sender_id", athleteId).eq("kind", "post").gte("created_at", from),
      supabase.from("care_links").select("id, telegram_url").eq("athlete_id", athleteId).eq("status", "active").contains("modules", ["training"]).limit(1).maybeSingle(),
    ]).then(([m, l]) => {
      if (!active) return;
      setSent((m.data || []).map(x => x.context).filter(c => c?.type === "video"));
      setLink(l.data || null);
    }).catch(() => active && setSent([]));
    return () => { active = false; };
  }, [athleteId, version]);
  const list = useMemo(() => videoReminders({ training, sent, today: todayIso(), planned }), [sent, training, planned]);
  const markSent = async ({ w, ex }) => {
    if (!link) return;
    const context = { type: "video", exercise: ex.name, session: w.session_name || "", day: w.performed_on, sets: "" };
    setSent(s => [...(s || []), context]);
    const { error } = await supabase.from("messages").insert({ id: newId(), care_link_id: link.id, sender_id: athleteId, kind: "post", context,
      body: `Ho mandato su Telegram il video di ${ex.name}.` });
    if (error) setVersion(v => v + 1);
  };
  return { list, link, markSent };
}

// Oggi (revisione 6/12, anteprime approvate da Nave): in pochi secondi che giornata mi aspetta.
// Prossimo appuntamento, la giornata (allenamento e nutrizione) con Cambia giornata, le cose da fare e il Report.
const weekdayName = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric" });

export default function TodayHome() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const a = useAthleteDay(actor.id);
  const [changing, setChanging] = useState(false);
  const [moving, setMoving] = useState(false);
  const videos = useVideoReminders(actor.id, a.training, a.trainingItem);
  const tonight = useTonight(actor.id, a.plan?.content || null);
  const today = todayIso();
  const now = new Date();
  const dateLabel = `${now.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" })} · ore ${now.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" })}`;

  const items = a.day?.items || [];
  const dayType = a.day?.dayType || null;
  const t = a.trainingItem;
  const program = a.training?.program;
  const nextMeal = items.find(i => i.kind === "meal" && !i.done && !i.skipped);
  const eaten = items.length ? eatenTotals(items, a.day?.extras || []) : null;
  const rows = a.checkin?.morning?.rows || [];
  const morningSummary = (() => {
    const parts = ["weight", "sleep_hours", "sleep_quality"].map(k => {
      const v = shortValue(FIELD_BY_KEY[k], cellOf(rows, k, "morning"), formatNumber);
      return v && (k === "sleep_hours" ? `dormito ${v}` : k === "sleep_quality" ? `sonno ${v}` : v);
    }).filter(Boolean);
    return parts.join(" · ");
  })();
  const evening = a.checkin?.evening;
  const morning = a.checkin?.morning;
  const weekly = a.checkin?.weekly;
  const yEve = a.checkin?.yesterdayEvening;
  const todo = [
    yEve?.enabled && !yEve.done && { key: "ye", done: false, title: "Fine giornata di ieri", detail: `Non completata · ${yEve.answered}/${yEve.total}`, to: `/report?flusso=sera&giorno=${yEve.day}`, late: true },
    morning?.enabled && { key: "m", done: morning.done, title: "Mattino", detail: morning.done ? morningSummary : `${a.config?.short ? "Peso" : "Peso, sonno"} · ${morning.answered}/${morning.total}`, to: morning.done ? "/report" : "/report?flusso=mattino" },
    evening?.enabled && { key: "e", done: evening.done, title: "Fine giornata", detail: evening.done ? "Fatto" : `${a.config?.short ? "Fame, aderenza" : "Passi, stress, stanchezza, fame"} · ${evening.answered}/${evening.total}`, to: evening.done ? "/report" : "/report?flusso=sera" },
    weekly?.enabled && { key: "w", done: weekly.done, title: "Check settimanale",
      detail: weekly.done ? (isAlone() ? "Completato" : "Inviato al coach") : `${weekly.late ? `Settimana fino a ${weekdayName(weekly.end)} · ` : ""}${weekly.draft ? (isAlone() ? "iniziata, da chiudere" : "bozza iniziata, da inviare") : (isAlone() ? "le medie sono pronte: controlla e chiudi la settimana" : "le medie sono pronte: controlla e invia")}`.replace(/^./, c => c.toUpperCase()),
      to: weekly.end ? `/settimanale?settimana=${weekly.end}` : "/settimanale" },
  ].filter(Boolean);
  // Integratori di oggi tra le cose da fare (Nave 19/12), con la spunta subito visibile anche prima del salvataggio.
  const [taken, setTaken] = useState({});
  const sups = items.filter(i => i.kind === "supplement" && !i.workout).map(i => ({ ...i, done: taken[i.id] ?? i.done }));
  const toggleSup = async item => {
    if (readOnly) return;
    const next = !item.done;
    setTaken(x => ({ ...x, [item.id]: next }));
    try {
      await setSupplementTaken({ athleteId: actor.id, day: today, item, taken: next, logs: a.logs || [], planId: a.plan?.id || null });
      a.reload?.();
    } catch { setTaken(x => ({ ...x, [item.id]: !next })); }
  };
  // Video già segnalati oggi: restano spuntati nella lista (Nave 19/12: «sembra sparisca e basta»).
  const [videosDone, setVideosDone] = useState([]);
  // In vista i video dell'ultima seduta (o di quella di oggi); gli arretrati si aprono con un tocco, senza allungare la lista.
  const [allVideos, setAllVideos] = useState(false);
  const { recent: recentVideos, older: olderVideos } = splitVideos(videos.list);
  const doneCount = todo.filter(x => x.done).length + tonight.tasks.filter(x => x.done).length + sups.filter(x => x.done).length + videosDone.length;
  const todoTotal = todo.length + tonight.tasks.length + sups.length + videosDone.length;
  const trained = t?.kind === "done";
  const rest = t?.kind === "rest" || (!t && dayType?.training === false);
  // Orario della seduta di oggi: quello spostato solo per oggi, se c'è, altrimenti quello di sempre.
  const trainingAt = items.find(i => i.kind === "training")?.time || a.times?.training || null;
  const movedToday = Object.keys(dayOnlyTimes(a.times, today)).length > 0;
  const dayOverrides = a.training?.overrides || [];
  const shiftedToday = isShifted(dayOverrides, today);
  const dayChanged = shiftedToday || dayOverrides.some(o => o.day === today && o.source !== "shift");
  const [undoing, setUndoing] = useState(false);
  const undoChange = async () => {
    setUndoing(true);
    try {
      if (shiftedToday) await clearShift(actor.id, today); else await clearDay(actor.id, today);
      postToCoach(actor.id, "Ho rimesso la giornata di oggi come da piano.", { type: "day_change", day: today, choice: "piano" }).catch(() => {});
      a.reload?.();
    } catch { /* resta com'era: si può riprovare */ }
    setUndoing(false);
  };

  return (
    <section className="hf-page today-home">
      <header className="hf-band">
        <span className="hf-date">{dateLabel}</span>
        <div className="hf-title-row">
          <SectionTitle>{greeting()}{callName(actor.fullName, actor.nickname) ? `, ${callName(actor.fullName, actor.nickname)}` : ""}</SectionTitle>
        </div>
        <BandSnow />
      </header>

      <div className="hf-cards">
        <section className="hf-card today-day" aria-labelledby="td-day">
          <div className="hf-head">
            <h2 id="td-day" className="eyebrow-title">La tua giornata</h2>
            {!readOnly && (a.plan || program) && (
              <button type="button" className="btn secondary sm" onClick={() => setChanging(true)}>
                <ArrowLeftRight size={16} strokeWidth={1.75} aria-hidden="true" />Cambia<span className="sr-only"> giornata</span>
              </button>
            )}
          </div>
          {/* Due righe a tutta larghezza (24/12): prima erano due colonne strette, con i nomi delle sedute a capo. */}
          <div className="day-lines">
            {(program || t) && (
              <Link to={t?.to || "/allenamento"} className="day-line">
                <span className={`day-line-icon${rest ? " is-rest" : ""}${trained ? " is-done" : ""}`} aria-hidden="true">
                  {trained ? <Check size={22} strokeWidth={2.25} /> : rest ? <Moon size={21} strokeWidth={1.75} /> : <Dumbbell size={21} strokeWidth={1.75} />}
                </span>
                <span className="day-line-text">
                  <small>Allenamento</small>
                  <strong>{rest ? "Riposo" : (t?.label || "Allenamento").replace(/^Allenamento · /, "")}</strong>
                  <small>{t?.detail || (rest ? "Goditi il recupero" : trainingAt ? `ore ${trainingAt}${movedToday ? " · solo oggi" : ""}` : "Tocca per iniziare")}</small>
                </span>
                {rest || trained || t?.kind === "skipped" ? <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
                  : <span className="day-line-go" aria-hidden="true"><ArrowRight size={20} strokeWidth={2} /></span>}
              </Link>
            )}
            {a.plan && dayType && (
              <Link to="/alimentazione" className="day-line">
                {dayType.printed?.kcal
                  ? <Ring value={eaten?.kcal || 0} total={dayType.printed.kcal}><UtensilsCrossed size={18} strokeWidth={1.75} /></Ring>
                  : <span className="day-line-icon is-rest" aria-hidden="true"><UtensilsCrossed size={20} strokeWidth={1.75} /></span>}
                <span className="day-line-text">
                  <small>Nutrizione · {dayShortLabel(dayType).toLowerCase()}</small>
                  <strong>{dayType.printed?.kcal ? <><span className="num">{eaten ? fmtKcal(eaten.kcal) : 0}</span> <i>di <span className="num">{fmtKcal(dayType.printed.kcal)}</span> kcal</i></> : `Giorno ${dayType.key}`}</strong>
                  {nextMeal && <small>Prossimo: {nextMeal.title}, <span className="num">{nextMeal.time}</span></small>}
                </span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </Link>
            )}
          </div>
          {/* Giornata cambiata per errore (Nave 12/12): si torna indietro da qui, senza riaprire Cambia giornata. */}
          {!readOnly && dayChanged && (
            <div className="today-changed">
              <span className="muted">Giornata cambiata oggi.</span>
              <button type="button" className="btn link sm" disabled={undoing} onClick={undoChange}>
                <RotateCcw size={15} strokeWidth={2} aria-hidden="true" />Torna al piano</button>
            </div>
          )}
          {/* Sempre a portata (Nave 8/12): anche dopo la seduta si spostano pasti, spuntini e integratori di oggi. */}
          {!readOnly && (a.plan || program) && (
            <button type="button" className="btn link today-move" onClick={() => setMoving(true)}>
              <Clock size={16} strokeWidth={1.75} aria-hidden="true" />{movedToday ? "Orari di oggi · cambiati" : "Sposta gli orari di oggi"}
            </button>
          )}
          {a.loading && <p className="muted" style={{ margin: 0 }}>Caricamento…</p>}
        </section>

        {!readOnly && <YearBanner athleteId={actor.id} />}
        <SoloStart plan={a.plan} program={program} loading={a.loading || a.training?.loading} />
        {!isAlone() && <CoachPinned athleteId={actor.id} />}
        {!readOnly && !a.training?.loading && <MissedYesterday athleteId={actor.id} training={a.training} />}
        {!isAlone() && <NextAppointment athleteId={actor.id} hero readOnly={actor.remote} />}

        {(todoTotal > 0 || videos.list.length > 0) && (
          <section className="hf-card today-todo" aria-labelledby="td-todo">
            <div className="hf-head">
              <h2 id="td-todo" className="eyebrow-title">Da fare oggi</h2>
              {todoTotal > 0 && <span className="hf-meta num">{doneCount} di {todoTotal}<Ring value={doneCount} total={todoTotal} size={24} stroke={3.5} /></span>}
            </div>
            <ul className="hf-rows">
              {todo.map(x => (
                <li key={x.key} className={`todo-li${x.done ? " is-done" : ""}${x.late ? " is-late" : ""}`}>
                  <Link to={x.to} className="hf-row">
                    <span className={`today-check${x.done ? " on" : ""}`} aria-hidden="true">{x.done && <Check size={14} strokeWidth={3} />}</span>
                    <span className="hf-row-text"><strong>{x.title}</strong><small className="muted">{x.detail}</small></span>
                    {!x.done && <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />}
                  </Link>
                </li>
              ))}
              {/* Stasera per domani (Nave 11/12): solo freezer e ammollo, quando servono, da spuntare. */}
              {sups.map(x => (
                <li key={x.id} className={`todo-li${x.done ? " is-done" : ""}`}>
                  <div className="hf-row">
                    <button type="button" className={`today-check${x.done ? " on" : ""}`} disabled={readOnly}
                      aria-pressed={x.done} aria-label={`${x.title}: ${x.done ? "preso, tocca per togliere" : "da prendere"}`} onClick={() => toggleSup(x)}>
                      {x.done && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                    </button>
                    <span className="hf-row-text"><strong>{x.title}</strong><small className="muted">{[x.time && `ore ${x.time}`, x.auto ? "segnato da solo all'orario" : x.detail].filter(Boolean).join(" · ")}</small></span>
                    <Pill size={16} strokeWidth={1.75} className="todo-kind" aria-hidden="true" />
                  </div>
                </li>
              ))}
              {tonight.tasks.map(x => (
                <li key={x.id} className={`todo-li${x.done ? " is-done" : ""}`}>
                  <div className="hf-row">
                    <button type="button" className={`today-check${x.done ? " on" : ""}`} disabled={readOnly}
                      aria-pressed={x.done} aria-label={`${x.title}: ${x.done ? "fatto" : "da fare"}`} onClick={() => tonight.toggle(x.id)}>
                      {x.done && <Check size={14} strokeWidth={3} aria-hidden="true" />}
                    </button>
                    <span className="hf-row-text"><strong>Stasera · {x.title}</strong><small className="muted">{x.detail}</small></span>
                  </div>
                </li>
              ))}
              {videosDone.map(v => (
                <li key={`fatto:${v.w.id}:${v.ex.id}`} className="todo-li is-done">
                  <div className="hf-row">
                    <span className="today-check on" aria-hidden="true"><Check size={14} strokeWidth={3} /></span>
                    <span className="hf-row-text"><strong>Video caricato</strong><small className="muted">{v.ex.name} · segnalato al coach</small></span>
                  </div>
                </li>
              ))}
              {(allVideos ? videos.list : recentVideos).map(v => (
                <li key={`${v.w.id}:${v.ex.id}`} className="todo-li">
                  <div className="hf-row">
                    <button type="button" className="today-check" disabled={readOnly || !videos.link}
                      aria-label={`Ho caricato il video di ${v.ex.name}`} onClick={() => { setVideosDone(d => [...d, v]); videos.markSent(v); }} />
                    <span className="hf-row-text"><strong>Video da caricare</strong>
                      <small className="muted">{v.ex.name} · {v.w.session_name} di {v.w.performed_on === today ? "oggi" : shortDate(v.w.performed_on)}{v.w.status !== "done" ? " · da filmare in seduta" : ""}</small></span>
                    {videos.link?.telegram_url && (
                      <a className="btn secondary sm" href={videos.link.telegram_url} target="_blank" rel="noreferrer"><Send size={16} strokeWidth={1.75} aria-hidden="true" />Apri</a>
                    )}
                  </div>
                </li>
              ))}
            </ul>
            {olderVideos.length > 0 && (
              <button type="button" className="btn link today-older" aria-expanded={allVideos} onClick={() => setAllVideos(x => !x)}>
                {allVideos ? "Nascondi i video delle sedute passate"
                  : olderVideos.length === 1 ? "Un altro video di una seduta passata" : `Altri ${olderVideos.length} video delle sedute passate`}
              </button>
            )}
            {videos.list.length > 0 && <small className="muted today-hint">Spunta il cerchio quando hai caricato il video, anche per sedute passate.</small>}
          </section>
        )}

        {/* Scorciatoie (Nave 19/12): evacuazione e nota rapida si segnano nel momento in cui succedono. */}
        {!readOnly && a.config && (
          <div className="today-quick" role="group" aria-label="Segna adesso">
            <Link to="/report?voce=bristol" className="today-quick-btn"><Toilet size={18} strokeWidth={1.75} aria-hidden="true" />Evacuazione</Link>
            <Link to="/report?voce=day_notes" className="today-quick-btn"><NotebookPen size={18} strokeWidth={1.75} aria-hidden="true" />Nota rapida</Link>
          </div>
        )}

        <nav className="hf-card today-links" aria-label="Report">
          <ul className="hf-rows">
            <li>
              <Link to="/report" className="hf-row">
                <span className="hf-head-icon" aria-hidden="true"><ClipboardList size={16} strokeWidth={2} /></span>
                <span className="hf-row-text"><strong>Report di oggi</strong><small className="muted">Valori del giorno, settimana, andamento</small></span>
                <ChevronRight size={18} strokeWidth={2} className="ios-chev" aria-hidden="true" />
              </Link>
            </li>
          </ul>
        </nav>
        <Link to="/chiedi" className="ask-entry"><Sparkles size={18} strokeWidth={1.75} aria-hidden="true" /><span>{a.training?.program ? "Chiedi di dieta, allenamento, dati…" : "Chiedi di dieta, peso, dati…"}</span></Link>
        {!isAlone() && <AiConsentCard />}
      </div>

      <TodayTimesSheet open={moving} onClose={() => setMoving(false)} athleteId={actor.id} times={a.times || {}}
        meals={dayType?.meals || []} items={items} content={a.plan?.content || null}
        training={t?.kind === "training"} onChanged={a.reload} />
      <ChangeDaySheet open={changing} onClose={() => setChanging(false)} athleteId={actor.id} content={a.plan?.content || null}
        weekdays={program?.training_weekdays || []} overrides={a.training?.overrides || []} onChanged={a.reload} />
    </section>
  );
}
