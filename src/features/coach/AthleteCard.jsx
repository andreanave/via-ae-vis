import { useEffect, useRef, useState } from "react";
import Avatar from "../../ui/Avatar.jsx";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, MoreHorizontal, CirclePause, ClipboardList, Dumbbell, FileSpreadsheet, LayoutDashboard, LineChart, MessageCircle, NotebookPen, Salad, MessageSquareText, Send, SlidersHorizontal, Settings2, UsersRound } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { MODULE_LABELS, initials, nameWithNickname } from "../../lib/format.js";
import TaskList from "./TaskList.jsx";
import DatedNotes from "./DatedNotes.jsx";
import CheckinSummary from "../checkin/CheckinSummary.jsx";
import CheckinSettingsEditor from "../checkin/CheckinSettingsEditor.jsx";
import NutritionPanel from "../nutrition/NutritionPanel.jsx";
import ProgramEditor from "../training/ProgramEditor.jsx";
import CoachCharts from "../progress/CoachCharts.jsx";
import ToAnswer from "./ToAnswer.jsx";
import Chat from "../messages/Chat.jsx";
import Sheet from "../../ui/Sheet.jsx";
import Menu from "../../ui/Menu.jsx";
import CoachSetup from "../onboarding/CoachSetup.jsx";
import IntakeAnswers from "../onboarding/IntakeAnswers.jsx";
import CommunitySwitch from "../community/CommunitySwitch.jsx";
import { LEVEL_LABELS } from "../community/communityApi.js";
import { keepTogether } from "../../ui/text.js";
import { loadPlanAges } from "../../lib/planAge.js";
import SinceVisitCard from "./SinceVisitCard.jsx";
import AthletePauseSheet, { PauseBanner, pauseLabel } from "./AthletePause.jsx";
import ExportPanel from "../export/ExportPanel.jsx";
import CoachViewSettings from "./CoachViewSettings.jsx";
import { confirmLeave } from "../../lib/unsavedGuard.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { SoonAiButton } from "../../ui/SoonAi.jsx";
import AthleteDashboard from "./AthleteDashboard.jsx";
import AthleteSwitcher from "./AthleteSwitcher.jsx";

// Scheda dell'atleta vista dal coach, nelle stesse 4 sezioni dell'app dell'atleta (vocali 30/11 e 4/12):
// Report (check-in, andamento, KPI), Allenamento, Nutrizione, Chat. Note, promemoria e "Cosa chiedere"
// si aprono in pannelli a comparsa, senza cambiare pagina.
// Panoramica (Nave 19/12): la prima pagina è una dashboard con tutto a colpo d'occhio, le altre restano com'erano.
const SECTIONS = [
  { key: "panoramica", label: "Panoramica", icon: LayoutDashboard },
  { key: "report", label: "Report", icon: LineChart },
  { key: "allenamento", label: "Allenamento", module: "training", icon: Dumbbell },
  { key: "nutrizione", label: "Nutrizione", module: "nutrition", icon: Salad },
  { key: "chat", label: "Chat", icon: MessageCircle, count: "unread" },
  // Note e promemoria come linguetta accanto alle altre (Nave 13/12), non più in un pannello a comparsa.
  { key: "note", label: "Note", icon: NotebookPen, count: "tasks" },
];
// Indirizzi vecchi (?sezione=checkin, alimentazione...) restano validi.
const ALIASES = { checkin: "report", andamento: "report", alimentazione: "nutrizione" };

export default function AthleteCard() {
  const { id } = useParams();
  const actor = useActor();
  const [athlete, setAthlete] = useState(undefined);
  const [link, setLink] = useState(null);
  const [note, setNote] = useState("");
  const [noteState, setNoteState] = useState("idle"); // idle | saving | saved | error
  const [telegram, setTelegram] = useState("");
  const [tgSaved, setTgSaved] = useState(false);
  const savedNote = useRef("");
  const readOnly = actor.assisting;
  const [sheet, setSheet] = useState(null); // null | "note" | "ask"
  // /atleti/ID?apri=note (dall'agenda): apre subito note e promemoria.
  const [checkinVersion, setCheckinVersion] = useState(0);
  const [intake, setIntake] = useState(null);
  const [intakeVersion, setIntakeVersion] = useState(0);
  const [age, setAge] = useState(null);
  const [counts, setCounts] = useState({});
  useEffect(() => { setCounts({}); }, [id]);
  // Età di dieta e scheda accendibili dal coach (Nave 13/12): a chi non cambia davvero scheda non servono.
  const [prefs] = useCoachPrefs(actor.id);
  const [params, setParams] = useSearchParams();
  const askedOpen = params.get("apri");
  useEffect(() => { if (askedOpen === "note") setParams({ sezione: "note" }, { replace: true }); }, [id, askedOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("profiles").select("*").eq("id", id).maybeSingle(),
      supabase.from("care_links").select("id, modules, telegram_url, started_at, setup_done_at, studio_id, community, pause_state, paused_at")
        .eq("athlete_id", id).eq("professional_id", actor.id).maybeSingle(),
      supabase.from("coach_notes").select("body").eq("athlete_id", id).eq("professional_id", actor.id).maybeSingle(),
      supabase.from("athlete_intakes").select("id, form, answers, status, submitted_at").eq("athlete_id", id).eq("professional_id", actor.id).maybeSingle(),
    ]).then(([p, l, n, ik]) => {
      if (!active) return;
      setAthlete(p.data || null);
      setLink(l.data || null);
      setTelegram(l.data?.telegram_url || "");
      savedNote.current = n.data?.body || "";
      setNote(savedNote.current);
      setIntake(ik.data || null);
    });
    return () => { active = false; };
  }, [id, actor.id, intakeVersion]);

  // Da quanto dura la dieta e da quanto la scheda non cambia esercizi (Nave 11/12); si ricarica cambiando sezione,
  // così dopo aver salvato la scheda o attivato un piano il dato è già giusto.
  const askedSection = params.get("sezione");
  useEffect(() => {
    if (!link) return undefined;
    let active = true;
    loadPlanAges([{ id, modules: link.modules }]).then(a => { if (active) setAge(a[id] || null); }).catch(() => {});
    return () => { active = false; };
  }, [id, link, askedSection]);

  const saveNote = async () => {
    if (readOnly || note === savedNote.current) return;
    setNoteState("saving");
    const { error } = await supabase.from("coach_notes")
      .upsert({ athlete_id: id, professional_id: actor.id, body: note, updated_at: new Date().toISOString() });
    if (error) { setNoteState("error"); return; }
    savedNote.current = note;
    setNoteState("saved");
  };

  const telegramValid = !telegram || /^https:\/\/(t\.me|telegram\.me)\//.test(telegram.trim());
  const saveTelegram = async () => {
    if (readOnly || !link || !telegramValid || (telegram.trim() || null) === link.telegram_url) return;
    const value = telegram.trim() || null;
    const { error } = await supabase.from("care_links").update({ telegram_url: value }).eq("id", link.id);
    if (!error) { setLink({ ...link, telegram_url: value }); setTgSaved(true); }
  };

  if (athlete === undefined) return <p className="muted">Caricamento…</p>;
  if (!athlete || !link) {
    return (
      <section>
        <p>Questo atleta non è tra quelli che segui.</p>
        <Link to="/">Torna agli atleti</Link>
      </section>
    );
  }

  const sections = SECTIONS.filter(x => !x.module || link.modules.includes(x.module));
  const asked = params.get("sezione");
  const current = sections.find(x => x.key === (ALIASES[asked] || asked))?.key || "panoramica";
  // Cambiando sezione con una scheda o un modulo non salvati, prima l'avviso (Nave 13/12).
  const open = async key => {
    if (!(await confirmLeave())) return;
    setParams(key === "panoramica" ? {} : { sezione: key }, { replace: true });
    window.scrollTo?.({ top: 0, behavior: "smooth" });
  };
  const hasCheckin = link.modules.includes("checkin");

  return (
    <div className="coach-split athlete-open">
    <section className="stack coach-main" style={{ gap: "1.25rem" }}>
      <div className="hf-band athlete-band">
        <div className="athlete-topbar">
          <Link to="/" className="hf-back"><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />Atleti</Link>
          <AthleteSwitcher professionalId={actor.id} athleteId={id} section={current === "panoramica" ? null : current} />
        </div>
        <div className="athlete-head">
          <Avatar id={athlete.id} path={athlete.avatar_path ?? undefined} name={athlete.full_name} className="avatar xl" />
          <div className="page-head" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
            <span className="hf-date">{keepTogether(link.modules.map(m => MODULE_LABELS[m]).join(" · "))}</span>
            <h1>{nameWithNickname(athlete.full_name, athlete.nickname) || "Atleta"}</h1>
            {((prefs.planAgeDiet && age?.diet) || (prefs.planAgeProgram && age?.program)) && (
              <div className="plan-age" aria-label="Da quanto durano dieta e scheda">
                {prefs.planAgeDiet && age.diet && (
                  <span className="plan-age-pill" title={`Piano alimentare attivo dal ${age.diet.sinceLabel}`}>
                    <Salad size={14} strokeWidth={1.75} aria-hidden="true" />Stessa dieta {age.diet.long}
                  </span>
                )}
                {prefs.planAgeProgram && age.program && (
                  <span className="plan-age-pill" title={`Ultimo cambio di esercizi il ${age.program.sinceLabel}`}>
                    <Dumbbell size={14} strokeWidth={1.75} aria-hidden="true" />Stessi esercizi {age.program.long}
                  </span>
                )}
              </div>
            )}
          </div>
          {/* Sotto il nome solo l'essenziale (Nave 12/12: «troppi pulsanti sotto l'atleta»): Note e promemoria in vista,
              il resto nel menu «Altro». La pausa attiva resta visibile come pillola. */}
          <div className="athlete-head-actions compact">
            {link.pause_state && (
              <button type="button" className="btn ghost" onClick={() => setSheet("pause")}>
                <CirclePause strokeWidth={1.5} aria-hidden="true" />{pauseLabel(link.pause_state)}
              </button>
            )}
            <Menu label="Altre azioni sull'atleta" buttonClass="btn ghost athlete-more" icon={MoreHorizontal} items={[
              ...(link.setup_done_at && intake ? [{ label: "Anamnesi", icon: ClipboardList, onSelect: () => setSheet("intake") }] : []),
              { label: "Community", hint: link.community && link.community !== "off" ? LEVEL_LABELS[link.community] : "Spenta", icon: UsersRound, onSelect: () => setSheet("community") },
              ...(link.pause_state ? [] : [{ label: "Pausa o archivia", icon: CirclePause, onSelect: () => setSheet("pause") }]),
              { label: "Esporta in Excel", icon: FileSpreadsheet, onSelect: () => setSheet("export") },
              { label: "Cosa mostrare", hint: "Anteprima, età di dieta e scheda, storico", icon: Settings2, onSelect: () => setSheet("view") },
              ...(link.telegram_url ? [{ label: "Video su Telegram", icon: Send, onSelect: () => window.open(link.telegram_url, "_blank", "noopener") }] : []),
            ]} />
          </div>
        </div>
      </div>

      <PauseBanner link={link} readOnly={readOnly} onChanged={p => setLink(l => ({ ...l, ...p }))} />
      <SinceVisitCard key={id} athleteId={id} professionalId={actor.id} readOnly={readOnly} onSettings={() => setSheet("preview")} />

      {!link.setup_done_at && (
        <CoachSetup athleteId={id} athleteName={athlete.full_name} athleteNickname={athlete.nickname} link={link} actorId={actor.id} readOnly={readOnly}
          refreshKey={`${checkinVersion}-${current}-${sheet}`} onOpenSection={open} onOpenAsk={() => setSheet("ask")}
          onFinished={() => { setLink({ ...link, setup_done_at: new Date().toISOString() }); setIntakeVersion(v => v + 1); }} />
      )}

      {/* Barra delle sezioni ferma in alto mentre si scorre (Nave 19/12: strumenti per muoversi nella dashboard). */}
      <nav aria-label="Sezioni della scheda" className="subnav ad-nav">
        {sections.map(x => {
          const Icon = x.icon;
          const n = x.count ? counts[x.count] : 0;
          return (
            <button key={x.key} type="button" aria-current={current === x.key ? "page" : undefined} onClick={() => open(x.key)}>
              <Icon size={16} strokeWidth={1.9} aria-hidden="true" />{x.label}
              {n > 0 && <span className="ad-nav-count num" aria-label={`${n} ${x.count === "unread" ? "da leggere" : "aperti"}`}>{n}</span>}
            </button>
          );
        })}
      </nav>

      {current === "panoramica" && (
        <AthleteDashboard athlete={athlete} link={link} intake={intake} professionalId={actor.id} note={savedNote.current}
          onOpen={open} onIntake={() => setSheet("intake")} onCounts={setCounts} />
      )}

      {/* Report (6/12): un solo storico dei report e i grafici a doppio asse, nient'altro. */}
      {current === "report" && (
        <div className="stack" style={{ gap: "1.25rem" }}>
          {hasCheckin && (
            <section className="panel" id="coach-report" aria-labelledby="p-report">
              <div className="section-head">
                <h2 id="p-report" className="panel-title">Storico report</h2>
                <button type="button" className="btn ghost sm" onClick={() => setSheet("ask")}>
                  <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />Cosa chiedere
                </button>
              </div>
              <div className="soon-ai-line"><SoonAiButton className="btn ghost sm">Riassunto della settimana</SoonAiButton></div>
              <CheckinSummary athleteId={id} refreshKey={checkinVersion} professionalId={actor.id} readOnly={readOnly} initialWeek={params.get("settimana") || undefined} />
            </section>
          )}
          <section className="panel" aria-labelledby="p-charts">
            <h2 id="p-charts" className="panel-title">Grafici</h2>
            <CoachCharts athleteId={id} professionalId={actor.id} readOnly={readOnly} />
          </section>
        </div>
      )}

      {current === "allenamento" && <ProgramEditor embedded />}

      {current === "nutrizione" && <NutritionPanel athleteId={id} actorId={actor.id} readOnly={readOnly} />}

      {current === "chat" && (
        <div className="coach-chat single">
          <button type="button" className="hf-card tomorrow-card" onClick={() => setSheet("answer")}>
            <span className="hf-head-icon" aria-hidden="true"><MessageSquareText size={16} strokeWidth={2} /></span>
            <span className="ios-label"><strong>Note su pasti ed esercizi</strong><small>Le note dell'atleta da leggere e a cui rispondere</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </button>
          <Chat linkId={link.id} embedded />
        </div>
      )}
      {current === "chat" && (
        <Sheet open={sheet === "answer"} onClose={() => setSheet(null)} title="Note su pasti ed esercizi" wide>
          <ToAnswer athleteId={id} professionalId={actor.id} chatLinkId={link.id} readOnly={readOnly} />
        </Sheet>
      )}

      <Sheet open={sheet === "ask"} onClose={() => setSheet(null)} title="Cosa chiedere nei report" wide>
        <CheckinSettingsEditor athleteId={id} readOnly={readOnly}
          onSaved={() => setCheckinVersion(v => v + 1)} />
      </Sheet>

      {intake && (
        <Sheet open={sheet === "intake"} onClose={() => setSheet(null)} title="Scheda anamnestica" wide>
          <IntakeAnswers intake={intake} athleteId={id} actorId={actor.id} readOnly={readOnly}
            canNutrition={link.modules.includes("nutrition")} onChanged={() => { setSheet(null); setIntakeVersion(v => v + 1); }} />
        </Sheet>
      )}

      <Sheet open={sheet === "pause"} onClose={() => setSheet(null)} title="Stato dell'atleta">
        <AthletePauseSheet link={link} readOnly={readOnly} onChanged={p => setLink(l => ({ ...l, ...p }))} onDone={() => setSheet(null)} />
      </Sheet>

      {/* Nave 11/12: report, sedute, check-in e schede dell'atleta in Excel. */}
      <Sheet open={sheet === "export"} onClose={() => setSheet(null)} title="Esporta in Excel">
        <ExportPanel inSheet mode="athlete" athleteIds={[id]} label={athlete.nickname || athlete.full_name} modules={link.modules} />
      </Sheet>

      <Sheet open={sheet === "view" || sheet === "preview"} onClose={() => setSheet(null)} title={sheet === "preview" ? "Anteprima dell'atleta" : "Cosa mostrare"}>
        <CoachViewSettings professionalId={actor.id} readOnly={readOnly} part={sheet === "preview" ? "preview" : "all"} />
      </Sheet>

      <Sheet open={sheet === "community"} onClose={() => setSheet(null)} title="Community dello studio">
        <CommunitySwitch link={link} readOnly={readOnly} onChanged={v => setLink(l => ({ ...l, community: v }))} />
      </Sheet>

      {current === "note" && (
        <div className="notes-tab">
          <section aria-labelledby="p-tasks" className="panel">
            <h3 id="p-tasks" className="panel-title">Promemoria</h3>
            <TaskList professionalId={actor.id} athleteId={id} readOnly={readOnly} />
          </section>

          <section aria-labelledby="p-dated" className="panel stack" style={{ gap: "0.5rem" }}>
            <h3 id="p-dated" className="panel-title">Note per data</h3>
            <p className="muted hint" style={{ margin: 0 }}>Visibili solo a te, una per visita, telefonata o cosa da ricordare.</p>
            <DatedNotes athleteId={id} professionalId={actor.id} readOnly={readOnly} />
          </section>

          <section aria-labelledby="p-note" className="panel stack" style={{ gap: "0.5rem" }}>
            <div className="section-head">
              <h3 id="p-note" className="panel-title">Nota generale</h3>
              <span className="muted" role="status" style={{ fontSize: "0.85rem" }}>
                {noteState === "saving" ? "Salvataggio…" : noteState === "saved" ? "Salvata" : noteState === "error" ? "Non salvata, riprova" : ""}
              </span>
            </div>
            <p className="muted hint" style={{ margin: 0 }}>Visibile solo a te. Per scrivere all'atleta usa la chat.</p>
            <textarea className="input" rows={6} style={{ width: "100%", padding: "0.75rem", resize: "vertical" }}
              aria-label="Nota generale sull'atleta" value={note} readOnly={readOnly}
              onChange={e => { setNote(e.target.value); setNoteState("idle"); }} onBlur={saveNote} />
            {!readOnly && (
              <button type="button" className="btn save-btn" disabled={note === savedNote.current || noteState === "saving"} onClick={saveNote}>
                {note === savedNote.current && noteState === "saved" ? "Salvata" : "Salva la nota"}
              </button>
            )}
          </section>

          <section aria-labelledby="p-tg" className="panel">
            <h3 id="p-tg" className="panel-title">Chat Telegram per i video</h3>
            <div className={`field${telegramValid ? "" : " invalid"}`} style={{ marginBottom: 0 }}>
              <label htmlFor="tg">Link alla chat (facoltativo)</label>
              <div className="inline-save">
                <input id="tg" className="input" placeholder="https://t.me/…" value={telegram} readOnly={readOnly}
                  aria-invalid={!telegramValid} onChange={e => { setTelegram(e.target.value); setTgSaved(false); }} onBlur={saveTelegram} />
                {!readOnly && (
                  <button type="button" className="btn save-btn" onClick={saveTelegram}
                    disabled={!telegramValid || (telegram.trim() || null) === (link.telegram_url || null)}>
                    {tgSaved && (telegram.trim() || null) === (link.telegram_url || null) ? "Salvato" : "Salva"}
                  </button>
                )}
              </div>
              {!telegramValid && <span className="error">Il link deve iniziare con https://t.me/</span>}
            </div>
          </section>
        </div>
      )}
    </section>
    </div>
  );
}
