import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { BRISTOL_TYPES, FIELD_BY_KEY, bristolList } from "../../lib/checkinFields.js";
import { addDays, choiceWeek, dailyValue, formatNumber, groupEntries, weekDays, weekEndFor, weeklyFor } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { loadEntries, loadSettings } from "./checkinApi.js";
import WeekComments from "./WeekComments.jsx";
import { loadComments, namesOf } from "./reportPosts.js";
import { useCallName } from "../messages/SavedReplies.jsx";
import WeekCompare from "./WeekCompare.jsx";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useDesk } from "../../ui/desk/useDesk.js";
import { ArrowLeftRight, MessageSquarePlus, MessageSquareText, Settings2, SlidersHorizontal, StickyNote } from "lucide-react";
import { CellSheetBody, NoteField, useReportNotes } from "./ReportNotes.jsx";
import { weekValue } from "../../lib/weekCompare.js";
import { notesOf } from "../../lib/dayReport.js";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { REPORT_SPANS, reportSpan } from "../coach/CoachViewSettings.jsx";
import "../../styles/comunicati-1112.css";
import "../../styles/note-report-2112.css";
import { isAlone } from "../../lib/soloState.js";


// Resoconto per il professionista: settimana corrente (anche se non ancora confermata) e confronto
// con le settimane precedenti sui parametri scelti.
// initialWeek: settimana da aprire (da «Rivedi i check-in»), se è tra quelle mostrate.
// Parti del report che il coach può nascondere (Nave 19/12). Nascoste, i dati restano.
// Intestazione di colonna: la settimana finisce sempre nello stesso giorno, basta «13 dic» (Nave 20/12: era tagliata).
const shortDay = iso => formatDay(iso).split(" ").slice(1).join(" ");

const REPORT_PARTS = [
  ["notes", "I tuoi appunti", "Appunti sulla settimana e sulle voci"],
  ["answers", "Note del resoconto", "Quello che l'atleta scrive nel settimanale"],
  ["values", "Valori giorno per giorno", "Ogni numero registrato nei giorni"],
  ["diary", "Note giorno per giorno", "Evacuazioni e note scritte nei giorni"],
  ["comments", "Commenti con l'atleta", "Post sui dati con il loro filo"],
];

// initialKey: voce da aprire in quella settimana (dal riquadro «Commento sul report» in chat): apre il foglio della casella.
export default function CheckinSummary({ athleteId, refreshKey, professionalId, readOnly, initialWeek, initialKey, onAsk }) {
  const [config, setConfig] = useState(undefined);
  const [entries, setEntries] = useState([]);
  const [weeklies, setWeeklies] = useState([]);
  const [selected, setSelected] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [pick, setPick] = useState(null);
  const phone = useDesk() === "phone";
  // Settimane dello storico (Nave 13/12): 3, 4, 6, 8 o 12, scelte dal coach e ricordate su ogni dispositivo.
  const [prefs, updatePrefs] = useCoachPrefs(professionalId);
  const WEEKS = reportSpan(prefs.reportWeeks).weeks;
  // Colonne e righe scelte dal coach (Nave 19/12): settimane nascoste e voci nascoste, per ogni atleta.
  const hidden = prefs.reportHidden?.[athleteId] || { weeks: [], keys: [] };
  const setHidden = patch => updatePrefs({ reportHidden: { ...(prefs.reportHidden || {}), [athleteId]: { ...hidden, ...patch } } });
  const [choosing, setChoosing] = useState(false);
  // Parti del report da mostrare (Nave 19/12: «menu di configurazione dei propri report»), uguali per tutti gli atleti.
  const hiddenParts = prefs.reportParts || [];
  const showPart = k => !professionalId || !hiddenParts.includes(k);
  const [cell, setCell] = useState(null); // { end, key }
  const [comments, setComments] = useState([]);
  const [commentNames, setCommentNames] = useState({});
  const [commentsVersion, setCommentsVersion] = useState(0);

  useEffect(() => {
    let active = true;
    (async () => {
      const cfg = await loadSettings(athleteId);
      if (!active) return;
      if (!cfg) { setConfig(null); return; }
      const currentEnd = weekEndFor(todayIso(), cfg.weekday);
      const firstDay = addDays(currentEnd, -7 * WEEKS + 1);
      const [rows, w] = await Promise.all([
        loadEntries(athleteId, firstDay, currentEnd),
        supabase.from("weekly_checkins").select("*").eq("athlete_id", athleteId).gte("week_end", firstDay).then(r => r.data || []),
      ]);
      if (!active) return;
      setConfig(cfg); setEntries(rows); setWeeklies(w);
      const openWeek = initialWeek && initialWeek >= firstDay && initialWeek <= currentEnd && weekEndFor(initialWeek, cfg.weekday) === initialWeek;
      // Senza settimana indicata (Nave 21/12): se la settimana in corso non è ancora inviata e la scorsa sì,
      // si apre la scorsa, quella appena inviata con le sue note. Prima si apriva «Questa», quasi vuota.
      const prevEnd = addDays(currentEnd, -7);
      const sent = end => w.some(x => x.week_end === end && x.status === "confirmed");
      setSelected(openWeek ? initialWeek : !sent(currentEnd) && sent(prevEnd) ? prevEnd : currentEnd);
      if (openWeek && initialKey && FIELD_BY_KEY[initialKey] && professionalId) setCell({ end: initialWeek, key: initialKey });
    })();
    return () => { active = false; };
  }, [athleteId, refreshKey, initialWeek, initialKey, WEEKS]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDay = useMemo(() => groupEntries(entries), [entries]);
  const oldestWeek = config ? addDays(weekEndFor(todayIso(), config.weekday), -7 * (WEEKS - 1)) : null;
  const newestWeek = config ? weekEndFor(todayIso(), config.weekday) : null;
  // Post di tutte le settimane mostrate, anche senza resoconto dell'atleta (Nave 20/12): segni nelle caselle, come Excel.
  useEffect(() => {
    if (!professionalId || !oldestWeek) { setComments([]); return undefined; }
    let active = true;
    loadComments(athleteId, oldestWeek, newestWeek).then(data => {
      if (!active) return;
      setComments(data);
      setCommentNames(namesOf(data));
    });
    return () => { active = false; };
  }, [professionalId, athleteId, oldestWeek, newestWeek, commentsVersion]);
  const athleteName = useCallName(athleteId, Boolean(professionalId) && !readOnly);
  const report = useReportNotes(athleteId, professionalId, oldestWeek, Boolean(professionalId));

  if (config === undefined) return <p className="muted">Caricamento…</p>;
  if (config === null) return <p className="muted">Il check-in non è ancora attivo.</p>;

  const currentEnd = weekEndFor(todayIso(), config.weekday);
  const allWeekEnds = Array.from({ length: WEEKS }, (_, i) => addDays(currentEnd, -7 * i));
  const weekEnds = allWeekEnds.filter(end => end === currentEnd || !(hidden.weeks || []).includes(end));
  const weeklyOf = end => weeklyFor(weeklies, end);

  // Valore di una settimana: quello confermato (fotografia al momento dell'invio) o quello calcolato ora.
  const valueOf = (end, key) => weekValue(key, end, byDay, weeklyOf(end));
  // Scelte (sì o no, risposte del coach): quante volte nei giorni o la risposta del settimanale.
  const choiceOf = (end, key) => choiceWeek(key, weekDays(end), byDay, weeklyOf(end)?.answers?.[key]);
  const isChoice = key => FIELD_BY_KEY[key]?.type === "choice";
  const answerText = (key, v) => (isChoice(key) ? FIELD_BY_KEY[key].options?.[v] || String(v) : v);

  const asked = [...new Set([...config.weekly.map(w => w.key), ...config.morning, ...config.evening])];
  const inUse = [...config.weekly.map(w => w.key).filter(k => !["text", "choice"].includes(FIELD_BY_KEY[k].type)), ...asked.filter(isChoice)];
  // Voci che non si chiedono più ma hanno risposte nelle settimane mostrate (Nave 24/12: lo storico resta sempre).
  const oldKeys = Object.keys(FIELD_BY_KEY).filter(k => !asked.includes(k) && FIELD_BY_KEY[k].type !== "text" && !["workouts_done", "bowel_frequency"].includes(k)
    && allWeekEnds.some(end => (isChoice(k) ? choiceOf(end, k) : ![null, undefined, ""].includes(valueOf(end, k).value))));
  const allNumeric = [...inUse, ...oldKeys];
  const numericKeys = allNumeric.filter(k => !(hidden.keys || []).includes(k));
  const textKeys = config.weekly.map(w => w.key).filter(k => FIELD_BY_KEY[k].type === "text");
  const sel = weeklyOf(selected);

  // Note scritte dall'atleta per settimana e voce (Nave 21/12: «vedo solo i valori, perdo delle informazioni»):
  // quelle dei giorni (sonno, com'è andata, disturbi…) e quella del settimanale. key "" = note per il coach.
  const writtenOf = (end, key) => {
    const w = weeklyOf(end);
    if (key === "") return { days: [], weekly: String(w?.notes || "").trim() };
    const days = weekDays(end).map(d => ({ d, notes: notesOf(dailyValue(byDay[d], key)).map(n => String(n.text || "").trim()).filter(Boolean) }))
      .filter(x => x.notes.length);
    const a = w?.answers?.[key];
    return { days, weekly: typeof a === "string" ? a.trim() : "" };
  };
  const writtenCount = (end, key) => { const x = writtenOf(end, key); return x.days.reduce((n, d) => n + d.notes.length, 0) + (x.weekly ? 1 : 0); };
  const showWritten = showPart("answers") || showPart("diary");
  const fieldOrder = Object.keys(FIELD_BY_KEY);
  const writtenKeys = !showWritten ? [] : [
    ...fieldOrder.filter(k => FIELD_BY_KEY[k].type === "text" && weekEnds.some(end => writtenCount(end, k) > 0)),
    ...(weekEnds.some(end => writtenCount(end, "") > 0) ? [""] : []),
  ];
  const writtenLabel = key => (key === "" ? (isAlone() ? "Note della settimana" : "Note per il coach") : FIELD_BY_KEY[key].label);
  const replyItems = [
    ...numericKeys.map(key => {
      const f = FIELD_BY_KEY[key];
      if (isChoice(key)) { const text = choiceOf(selected, key); return text ? { key, short: `${f.label}: ${text}`, value: text } : null; }
      const v = valueOf(selected, key).value;
      if (v === null || v === undefined || v === "") return null;
      const val = `${formatNumber(v, f)}${f.unit && f.format !== "duration" ? ` ${f.unit}` : ""}`;
      return { key, short: `${f.label} ${val}`, value: val };
    }),
    ...textKeys.map(key => (sel?.answers?.[key] ? { key, short: FIELD_BY_KEY[key].label, value: sel.answers[key] } : null)),
  ].filter(Boolean);
  const canReply = Boolean(professionalId) && !readOnly && replyItems.length > 0;
  const commentsOf = (end, key) => comments.filter(c => c.week_end === end && (c.field_key || "") === (key || ""));
  const cellValue = (end, key) => {
    const f = FIELD_BY_KEY[key];
    if (!f) return "";
    if (isChoice(key)) return choiceOf(end, key);
    const v = valueOf(end, key).value;
    return v === null || v === undefined || v === "" ? "" : `${formatNumber(v, f)}${f.unit && f.format !== "duration" ? ` ${f.unit}` : ""}`;
  };
  const status = sel?.status === "confirmed" ? "Confermato dall'atleta" : sel ? "Bozza in corso" : "Non ancora iniziato";

  const hiddenCount = (hidden.weeks?.length || 0) + (hidden.keys?.length || 0) + hiddenParts.length;

  return (
    <div className="summary">
      {professionalId && (
        <div className="report-tools">
          <div className="seg sm report-weeks" role="group" aria-label="Periodo dello storico">
            {REPORT_SPANS.map(x => (
              <button key={x.weeks} type="button" className="seg-btn" aria-pressed={WEEKS === x.weeks} disabled={readOnly} onClick={() => updatePrefs({ reportWeeks: x.weeks })}>{x.label}</button>
            ))}
          </div>
          {phone ? (
            <button type="button" className="btn ghost sm" disabled={readOnly} onClick={() => setChoosing(true)}>
              <Settings2 size={16} strokeWidth={1.75} aria-hidden="true" />Configura il report{hiddenCount ? ` · ${hiddenCount} nascoste` : ""}
            </button>
          ) : (<>
            <button type="button" className="btn ghost sm" onClick={() => setComparing(true)}>
              <ArrowLeftRight size={16} strokeWidth={1.5} aria-hidden="true" />Confronta due settimane
            </button>
            <Menu label="Altre azioni del report" items={[
              onAsk && { label: "Cosa chiedere", hint: "Le domande dei check-in di questo atleta", icon: SlidersHorizontal, onSelect: onAsk },
              { label: "Configura il report", hint: hiddenCount ? `${hiddenCount} nascoste` : "Righe, settimane e parti da mostrare", icon: Settings2, disabled: readOnly, onSelect: () => setChoosing(true) },
            ]} />
          </>)}
        </div>
      )}
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Configura il report">
        <div className="ios-form">
          <h3 className="ios-header">Parti del report (per tutti gli atleti)</h3>
          <ul className="ios-group">
            {REPORT_PARTS.map(([k, label, hint]) => (
              <li key={k} className="ios-row">
                <label className="ios-label" htmlFor={`rp-${k}`}>{label}<small>{hint}</small></label>
                <input id={`rp-${k}`} type="checkbox" role="switch" className="ios-switch" checked={!hiddenParts.includes(k)}
                  onChange={e => updatePrefs({ reportParts: e.target.checked ? hiddenParts.filter(x => x !== k) : [...hiddenParts, k] })} />
              </li>
            ))}
          </ul>
          <p className="muted hint" style={{ margin: "0 0 1rem" }}>Nascondere una parte non cancella niente: i dati restano e la riaccendi quando vuoi.</p>
          <h3 className="ios-header">Settimane (colonne)</h3>
          <ul className="ios-group">
            {allWeekEnds.map(end => (
              <li key={end} className="ios-row">
                <label className="ios-label" htmlFor={`rw-${end}`}>{end === currentEnd ? "Questa settimana" : `Fino al ${formatDay(end)}`}{weeklyOf(end)?.status === "confirmed" ? <small>Confermata</small> : null}</label>
                <input id={`rw-${end}`} type="checkbox" role="switch" className="ios-switch" disabled={end === currentEnd} checked={!(hidden.weeks || []).includes(end)}
                  onChange={e => setHidden({ weeks: e.target.checked ? (hidden.weeks || []).filter(x => x !== end) : [...(hidden.weeks || []), end] })} />
              </li>
            ))}
          </ul>
          <h3 className="ios-header">Voci (righe)</h3>
          <ul className="ios-group">
            {allNumeric.map(key => (
              <li key={key} className="ios-row">
                <label className="ios-label" htmlFor={`rk-${key}`}>{FIELD_BY_KEY[key].label}{oldKeys.includes(key) && <small>Non più chiesta</small>}</label>
                <input id={`rk-${key}`} type="checkbox" role="switch" className="ios-switch" checked={!(hidden.keys || []).includes(key)}
                  onChange={e => setHidden({ keys: e.target.checked ? (hidden.keys || []).filter(x => x !== key) : [...(hidden.keys || []), key] })} />
              </li>
            ))}
          </ul>
          <button type="button" className="btn block" onClick={() => setChoosing(false)}>Fatto</button>
        </div>
      </Sheet>
      <p className="muted report-caption" id="report-caption">{professionalId ? "Settimana per settimana: tocca una casella per una nota tua o un post all'atleta" : "Settimana per settimana: tocca una colonna per i dettagli"}</p>
      <div className="table-scroll">
        <table className="data-table report-table" aria-describedby="report-caption">
          <thead>
            <tr>
              <th>Parametro</th>
              {weekEnds.map(end => (
                <th key={end} className="n">
                  <button type="button" className="week-tab" aria-pressed={selected === end}
                    onClick={() => setSelected(end)}>
                    {end === currentEnd ? "Questa" : shortDay(end)}
                    {weeklyOf(end)?.status === "confirmed" ? " ✓" : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {numericKeys.flatMap((key, i) => {
              const f = FIELD_BY_KEY[key];
              const firstOld = oldKeys.includes(key) && !oldKeys.includes(numericKeys[i - 1]);
              return [firstOld && <tr key="old" className="rn-sep"><th scope="rowgroup" colSpan={weekEnds.length + 1}>{config.extras ? "Aggiunte dall'atleta o non più chieste" : "Non più chieste"}</th></tr>, (
                <tr key={key}>
                  <th scope="row">{f.label}{f.unit && f.format !== "duration" ? ` (${f.unit})` : ""}</th>
                  {weekEnds.map(end => {
                    const choice = isChoice(key) ? choiceOf(end, key) || "—" : null;
                    const r = choice ? {} : valueOf(end, key);
                    return (
                      <td key={end} className={`n${selected === end ? " sel" : ""}${professionalId ? " rn-td" : ""}`}
                        title={r.origin === "override" ? `Corretto dall'atleta (calcolato ${formatNumber(r.computed, f)})` : r.count ? `Da ${r.count} rilevazioni` : ""}>
                        {(() => {
                          const content = choice ? <span className={`rn-choice${choice === "—" ? " muted" : ""}`}>{choice}</span> : <>
                            {formatNumber(r.value, f)}
                            {r.origin === "override" && <span aria-label="corretto dall'atleta"> *</span>}
                            {r.origin === "computed" && r.count > 0 && <span className="muted count"> /{r.count}</span>}
                          </>;
                          if (!professionalId) return content;
                          const hasNote = Boolean(report.get(end, key));
                          const nComments = commentsOf(end, key).length;
                          return (
                            <button type="button" className="rn-cell-btn" onClick={() => setCell({ end, key })}
                              aria-label={`${f.label}, settimana al ${formatDay(end)}: ${choice || formatNumber(r.value, f)}${hasNote ? ", con appunto" : ""}${nComments ? `, ${nComments} commenti` : ""}`}>
                              <span className="rn-cell-val">{content}</span>
                              {nComments > 0 && <span className="rn-bubble num" aria-hidden="true">{nComments}</span>}
                              {hasNote && <span className="rn-flag" aria-hidden="true" />}
                            </button>
                          );
                        })()}
                      </td>
                    );
                  })}
                </tr>
              )];
            })}
            {writtenKeys.length > 0 && (
              <tr className="rn-sep"><th scope="rowgroup" colSpan={weekEnds.length + 1}>Note scritte dall'atleta</th></tr>
            )}
            {writtenKeys.map(key => (
              <tr key={`t-${key}`} className="rn-text-row">
                <th scope="row">{writtenLabel(key)}</th>
                {weekEnds.map(end => {
                  const n = writtenCount(end, key);
                  const hasNote = professionalId && Boolean(report.get(end, key));
                  const nComments = professionalId ? commentsOf(end, key).length : 0;
                  return (
                    <td key={end} className={`n${selected === end ? " sel" : ""} rn-td`}>
                      {n > 0 || hasNote || nComments ? (
                        <button type="button" className="rn-cell-btn rn-text-btn" onClick={() => { setSelected(end); setCell({ end, key, text: true }); }}
                          aria-label={`${writtenLabel(key)}, settimana al ${formatDay(end)}: ${n === 1 ? "una nota" : `${n} note`}${hasNote ? ", con appunto" : ""}${nComments ? `, ${nComments} commenti` : ""}`}>
                          <span className="rn-cell-val">{n > 0 ? <><MessageSquareText size={14} strokeWidth={2} aria-hidden="true" />{n}</> : <span className="muted">—</span>}</span>
                          {nComments > 0 && <span className="rn-bubble num" aria-hidden="true">{nComments}</span>}
                          {hasNote && <span className="rn-flag" aria-hidden="true" />}
                        </button>
                      ) : <span className="muted rn-empty">—</span>}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p className="muted hint">/n = numero di rilevazioni usate · * = valore corretto dall'atleta · ✓ = confermato{professionalId ? <> · <span className="rn-flag inline" aria-hidden="true" /> nota per te · <span className="rn-bubble inline num" aria-hidden="true">1</span> post con l'atleta · tocca una casella per scrivere</> : null}</p>
        {(phone || !professionalId) && (
          <button type="button" className="btn ghost sm" onClick={() => setComparing(true)}>
            <ArrowLeftRight size={16} strokeWidth={1.5} aria-hidden="true" />Confronta due settimane
          </button>
        )}
      </div>
      <Sheet open={comparing} onClose={() => setComparing(false)} title="Confronta due settimane" wide>
        {comparing && <WeekCompare athleteId={athleteId} config={config} />}
      </Sheet>
      <Sheet open={Boolean(cell)} onClose={() => setCell(null)} title={cell ? (cell.text ? writtenLabel(cell.key) : FIELD_BY_KEY[cell.key]?.label || "Voce") : ""}>
        {cell?.text && !professionalId && <WrittenNotes data={writtenOf(cell.end, cell.key)} />}
        {cell && professionalId && (
          <CellSheetBody weekEnd={cell.end} fieldKey={cell.key} value={cell.text ? "" : cellValue(cell.end, cell.key)} note={report.get(cell.end, cell.key)}
            details={cell.text ? <WrittenNotes data={writtenOf(cell.end, cell.key)} /> : null} label={cell.text ? writtenLabel(cell.key) : undefined}
            onSaveNote={t => report.save(cell.end, cell.key, t)} comments={commentsOf(cell.end, cell.key)} athleteId={athleteId} names={commentNames}
            readOnly={readOnly} userId={professionalId} athleteName={athleteName} onChanged={() => setCommentsVersion(v => v + 1)} />
        )}
      </Sheet>

      <div className="week-detail">
        <span className="eyebrow">{status}</span>
        <h3>Settimana dal {formatDay(weekDays(selected)[0])} al {formatDay(selected)}</h3>

        {/* Appunti del coach (Nave 19/12): al posto di Excel e Word, uno per settimana più quelli sulle singole voci. */}
        {professionalId && showPart("notes") && (
          <section className="rn-week">
            <h4><StickyNote size={15} strokeWidth={2} aria-hidden="true" />I tuoi appunti sulla settimana <small>solo tu li vedi</small></h4>
            <NoteField value={report.get(selected, "")} onSave={t => report.save(selected, "", t)} label="Appunti sulla settimana" readOnly={readOnly}
              placeholder="Cosa noti, cosa cambiare, cosa ricontrollare la prossima volta" rows={3} />
            {Object.values(report.notes).filter(n => n.week_end === selected && n.field_key).map(n => (
              <button key={n.field_key} type="button" className="rn-item" onClick={() => setCell({ end: selected, key: n.field_key })}>
                <strong>{FIELD_BY_KEY[n.field_key]?.label || n.field_key}</strong><span>{n.body}</span>
              </button>
            ))}
            {report.error && <p className="error" role="alert" style={{ margin: 0 }}>{report.error}</p>}
          </section>
        )}

        {/* Solo le note scritte (Nave 19/12: le righe vuote con «—» rendevano la scheda difficile da leggere). */}
        {showPart("answers") && (
          <>
            {textKeys.filter(key => String(sel?.answers?.[key] || "").trim()).map(key => (
              <p key={key} className="week-note"><strong>{FIELD_BY_KEY[key].label}</strong><span className="pre">{sel.answers[key]}</span></p>
            ))}
            {/* Risposte a voci di testo tolte dal check-in: non si perdono (Nave 19/12). */}
            {Object.entries(sel?.answers || {}).filter(([key, v]) => !textKeys.includes(key) && FIELD_BY_KEY[key]?.type === "text" && String(v || "").trim()).map(([key, v]) => (
              <p key={key} className="week-note"><strong>{FIELD_BY_KEY[key].label}</strong><span className="pre">{v}</span></p>
            ))}
            {sel && !Object.values(sel.answers || {}).some(v => typeof v === "string" && v.trim()) && !sel.notes && <p className="muted" style={{ margin: 0 }}>Nessuna nota scritta nel resoconto.</p>}
            {sel?.notes && <p><strong>Note dell'atleta:</strong> {sel.notes}</p>}
          </>
        )}

        {/* Giorno per giorno (Nave 19/12): evacuazioni con i tipi di Bristol e tutte le note scritte nei giorni,
            anche di voci non più chieste (nessuna informazione persa). */}
        {showPart("diary") && (() => {
          const days = weekDays(selected).map(d => {
            const present = [...new Set(["morning", "evening"].flatMap(m => Object.keys(byDay[d]?.[m]?.values || {})))];
            const order = k => { const i = [...(config.morning || []), ...(config.evening || [])].indexOf(k); return i < 0 ? 999 : i; };
            const lines = present.filter(k => FIELD_BY_KEY[k] && (FIELD_BY_KEY[k].type === "text" || FIELD_BY_KEY[k].type === "bristol"))
              .sort((a, b) => order(a) - order(b))
              .map(k => {
                const c = dailyValue(byDay[d], k);
                if (!c) return null;
                if (FIELD_BY_KEY[k].type === "bristol") {
                  const list = bristolList(c.v);
                  return { k, label: "Evacuazioni", text: list.length ? list.map(t => `tipo ${t}${BRISTOL_TYPES[t] ? ` (${BRISTOL_TYPES[t].toLowerCase()})` : ""}`).join(", ") : "nessuna", warn: list.some(t => t <= 2 || t >= 6) };
                }
                const notes = notesOf(c);
                return notes.length ? { k, label: FIELD_BY_KEY[k].label, notes } : null;
              }).filter(Boolean);
            return { d, lines };
          }).filter(x => x.lines.length);
          if (!days.length) return null;
          return (
            <div className="day-diary">
              <span className="eyebrow">Note giorno per giorno</span>
              {days.map(({ d, lines }) => (
                <section key={d} className="day-diary-day">
                  <h4>{formatDay(d)}</h4>
                  <dl>
                    {lines.map(l => (
                      <div key={l.k} className={l.warn ? "warn" : ""}>
                        <dt>{l.label}</dt>
                        <dd>{l.notes ? l.notes.map((n, i) => <span key={i} className="pre">{n.text}</span>) : l.text}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          );
        })()}
        {/* Valori giorno per giorno: ogni numero registrato nella settimana resta raggiungibile. */}
        {showPart("values") && (() => {
          const days = weekDays(selected);
          const keys = [...new Set(days.flatMap(d => ["morning", "evening"].flatMap(m => Object.keys(byDay[d]?.[m]?.values || {}))))]
            .filter(k => FIELD_BY_KEY[k] && ["number", "scale", "choice"].includes(FIELD_BY_KEY[k].type))
            .sort((a, b) => Object.keys(FIELD_BY_KEY).indexOf(a) - Object.keys(FIELD_BY_KEY).indexOf(b));
          if (!keys.length) return null;
          return (
            <details className="day-values" open>
              <summary><span className="eyebrow">Valori giorno per giorno</span></summary>
              <div className="table-scroll">
                <table className="data-table report-table day-values-table">
                  <thead><tr><th>Voce</th>{days.map(d => <th key={d} className="n">{formatDay(d).split(" ").slice(0, 2).join(" ")}</th>)}</tr></thead>
                  <tbody>
                    {keys.map(k => (
                      <tr key={k}>
                        <th scope="row">{FIELD_BY_KEY[k].label}</th>
                        {days.map(d => {
                          const c = dailyValue(byDay[d], k);
                          return <td key={d} className="n">{c && c.v !== null && c.v !== undefined && c.v !== "" ? isChoice(k) ? <span className="rn-choice">{answerText(k, c.v)}</span> : formatNumber(c.v, FIELD_BY_KEY[k]) : <span className="muted">—</span>}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </details>
          );
        })()}

        {/* Commento come post su un dato (Nave 13/12: non più in chat, dove si perde): resta qui sotto con il suo filo. */}
        {/* Su computer si commenta toccando la casella della tabella o dal riquadro accanto, che ha la scelta della voce. */}
        {phone && canReply && showPart("comments") && (
          <>
            <span className="eyebrow">Commenta un dato</span>
            <ul className="reply-chips">
              {replyItems.map(it => (
                <li key={it.key}>
                  <button type="button" className="chip" onClick={() => setPick({ key: it.key, value: it.value, n: Date.now() })}>
                    <MessageSquarePlus size={14} strokeWidth={1.75} aria-hidden="true" />{it.short}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      {showPart("comments") && (
        <WeekComments weekEnd={selected} athleteId={athleteId} fieldKeys={config.weekly.map(w => w.key)} pick={pick}
          version={commentsVersion} onPosted={() => setCommentsVersion(v => v + 1)} />
      )}
    </div>
  );
}

// Note scritte dall'atleta in una settimana su una voce: giorno per giorno e nel settimanale.
function WrittenNotes({ data }) {
  if (!data.days.length && !data.weekly) return <p className="muted rn-written-empty">Nessuna nota scritta in questa settimana.</p>;
  return (
    <div className="rn-written">
      {data.days.map(({ d, notes }) => (
        <section key={d}>
          <h4>{formatDay(d)}</h4>
          {notes.map((t, i) => <p key={i} className="pre">{t}</p>)}
        </section>
      ))}
      {data.weekly && (
        <section>
          <h4>Nel settimanale</h4>
          <p className="pre">{data.weekly}</p>
        </section>
      )}
    </div>
  );
}
