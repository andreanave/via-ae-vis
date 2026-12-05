import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, MessageSquareText, NotebookPen, Send, SlidersHorizontal } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { MODULE_LABELS, initials } from "../../lib/format.js";
import TaskList from "./TaskList.jsx";
import NextCheck from "./NextCheck.jsx";
import AthleteList, { useCoachAthletes } from "./AthleteList.jsx";
import CheckinSummary from "../checkin/CheckinSummary.jsx";
import CheckinSettingsEditor from "../checkin/CheckinSettingsEditor.jsx";
import NutritionPanel from "../nutrition/NutritionPanel.jsx";
import ProgramEditor from "../training/ProgramEditor.jsx";
import AthleteProgress from "../progress/AthleteProgress.jsx";
import CrossChart from "../progress/CrossChart.jsx";
import ToAnswer from "./ToAnswer.jsx";
import Chat from "../messages/Chat.jsx";
import Sheet from "../../ui/Sheet.jsx";

const dayLabel = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });

// In testa alla scheda (revisione 5/12 sera): al massimo due righe operative, ultimo Report e chat da leggere.
function QuickRows({ athleteId, chatUnread, hasCheckin, onChat }) {
  const [last, setLast] = useState(undefined);
  useEffect(() => {
    if (!hasCheckin) return;
    supabase.from("daily_entries").select("day").eq("athlete_id", athleteId).eq("status", "done")
      .order("day", { ascending: false }).limit(1).maybeSingle()
      .then(({ data }) => setLast(data?.day || null), () => setLast(null));
  }, [athleteId, hasCheckin]);
  const toReport = () => document.getElementById("coach-report")?.scrollIntoView({ behavior: "smooth", block: "start" });
  if (!hasCheckin && !chatUnread) return null;
  return (
    <div className="ios-group quick-rows">
      {hasCheckin && (
        <button type="button" className="ios-row" onClick={toReport}>
          <span className="ios-label">Ultimo Report<small>{last === undefined ? "…" : last ? dayLabel(last) : "Ancora nessuno"}</small></span>
          <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
        </button>
      )}
      {chatUnread > 0 && (
        <button type="button" className="ios-row" onClick={onChat}>
          <span className="ios-label">Chat<small>{chatUnread === 1 ? "1 messaggio da leggere" : `${chatUnread} messaggi da leggere`}</small></span>
          <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

// Scheda dell'atleta vista dal coach, nelle stesse 4 sezioni dell'app dell'atleta (vocali 30/11 e 4/12):
// Report (check-in, andamento, KPI), Allenamento, Nutrizione, Chat. Note, promemoria e "Cosa chiedere"
// si aprono in pannelli a comparsa, senza cambiare pagina.
const SECTIONS = [
  { key: "report", label: "Report" },
  { key: "allenamento", label: "Allenamento", module: "training" },
  { key: "nutrizione", label: "Nutrizione", module: "nutrition" },
  { key: "chat", label: "Chat" },
];
// Indirizzi vecchi (?sezione=checkin, alimentazione...) restano validi.
const ALIASES = { panoramica: "report", checkin: "report", andamento: "report", alimentazione: "nutrizione" };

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
  const [params, setParams] = useSearchParams();
  const askedOpen = params.get("apri");
  useEffect(() => { if (askedOpen === "note") setSheet("note"); }, [id, askedOpen]);
  const { athletes } = useCoachAthletes(actor.id);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("profiles").select("id, full_name").eq("id", id).maybeSingle(),
      supabase.from("care_links").select("id, modules, telegram_url, started_at")
        .eq("athlete_id", id).eq("professional_id", actor.id).maybeSingle(),
      supabase.from("coach_notes").select("body").eq("athlete_id", id).eq("professional_id", actor.id).maybeSingle(),
    ]).then(([p, l, n]) => {
      if (!active) return;
      setAthlete(p.data || null);
      setLink(l.data || null);
      setTelegram(l.data?.telegram_url || "");
      savedNote.current = n.data?.body || "";
      setNote(savedNote.current);
    });
    return () => { active = false; };
  }, [id, actor.id]);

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
  const current = sections.find(x => x.key === (ALIASES[asked] || asked))?.key || "report";
  const open = key => setParams(key === "report" ? {} : { sezione: key }, { replace: true });
  const hasCheckin = link.modules.includes("checkin");

  return (
    <div className="coach-split">
    <aside className="coach-aside" aria-label="Elenco atleti">
      <AthleteList athletes={athletes} current={id} />
    </aside>
    <section className="stack coach-main" style={{ gap: "1.25rem" }}>
      <div className="hf-band athlete-band">
        <Link to="/" className="hf-back coach-phone-only"><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />Atleti</Link>
        <div className="athlete-head">
          <span className="avatar xl" aria-hidden="true">{initials(athlete.full_name)}</span>
          <div className="page-head" style={{ flex: 1, minWidth: 180, marginBottom: 0 }}>
            <span className="hf-date">{link.modules.map(m => MODULE_LABELS[m]).join(" · ")}</span>
            <h1>{athlete.full_name || "Atleta"}</h1>
          </div>
          <div className="athlete-head-actions">
            <button type="button" className="btn ghost" onClick={() => setSheet("note")}>
              <NotebookPen strokeWidth={1.5} aria-hidden="true" />Note e promemoria
            </button>
            {link.telegram_url && (
              <a className="btn ghost" href={link.telegram_url} target="_blank" rel="noreferrer"><Send strokeWidth={1.5} aria-hidden="true" />Video</a>
            )}
          </div>
        </div>
      </div>

      <nav aria-label="Sezioni della scheda" className="subnav">
        {sections.map(x => (
          <button key={x.key} type="button" aria-current={current === x.key ? "page" : undefined} onClick={() => open(x.key)}>{x.label}</button>
        ))}
      </nav>

      {current === "report" && (
        <div className="stack" style={{ gap: "1.25rem" }}>
          <NextCheck athleteId={id} professionalId={actor.id} readOnly={readOnly} onAdd={() => setSheet("note")} refreshKey={sheet} />
          <QuickRows athleteId={id} chatUnread={(athletes || []).find(a => a.id === id)?.attention?.origins?.find(o => o.key === "chat")?.count || 0}
            hasCheckin={hasCheckin} onChat={() => open("chat")} />
          <section className="panel" aria-labelledby="p-cross">
            <h2 id="p-cross" className="panel-title">Settimana per settimana</h2>
            <CrossChart athleteId={id} />
          </section>
          <AthleteProgress athleteId={id} />
          {hasCheckin && (
            <section className="panel" id="coach-report" aria-labelledby="p-report">
              <div className="section-head">
                <h2 id="p-report" className="panel-title">Report compilati</h2>
                <button type="button" className="btn ghost sm" onClick={() => setSheet("ask")}>
                  <SlidersHorizontal size={16} strokeWidth={1.5} aria-hidden="true" />Cosa chiedere
                </button>
              </div>
              <CheckinSummary athleteId={id} refreshKey={checkinVersion} />
            </section>
          )}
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

      <Sheet open={sheet === "note"} onClose={() => setSheet(null)} title="Note e promemoria">
        <div className="stack" style={{ gap: "1.5rem" }}>
          <section aria-labelledby="p-tasks">
            <h3 id="p-tasks" className="panel-title">Promemoria</h3>
            <TaskList professionalId={actor.id} athleteId={id} readOnly={readOnly} />
          </section>

          <section aria-labelledby="p-note" className="stack" style={{ gap: "0.5rem" }}>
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

          <section aria-labelledby="p-tg">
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
      </Sheet>
    </section>
    </div>
  );
}
