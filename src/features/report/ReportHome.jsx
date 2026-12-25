import { BandSnow } from "../../ui/Winter.jsx";
import { useEffect, useRef, useState } from "react";
import SectionTitle from "../../ui/SectionTitle.jsx";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeftRight, CalendarCheck, CalendarDays, ChartLine, Check, ChevronLeft, ChevronRight, Moon, NotebookPen, Pencil, Plus, Sunrise, Toilet, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, formatNumber, weekEndFor } from "../../lib/checkinMath.js";
import { GROUP_LABELS } from "../../lib/checkinFields.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { weekTable } from "../../lib/reportWeek.js";
import { MOMENT_TITLES, addNote, isSkipped, skipValue, flowKeys, cellOf, dayFields, extraFields, dayProgress, isMulti, nextRowValues, notesOf, nowHm, removeNote, replaceNote, setValue, shortValue } from "../../lib/dayReport.js";
import { trainingOn } from "../../lib/trainingRotation.js";
import { loadDueWeekly, loadEntries, loadSettings, saveEntry } from "../checkin/checkinApi.js";
import FieldInput, { parseNumber } from "../checkin/FieldInput.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useAthleteDay } from "../athlete/useAthleteDay.js";
import ChangeDaySheet from "../athlete/ChangeDaySheet.jsx";
import { useDraft } from "../../lib/useDraft.js";
import { useBack } from "../../lib/backNav.js";
import { isAlone, ownsModule } from "../../lib/soloState.js";

// Prima la mattina, poi la fine giornata; dentro ogni momento le voci dello stesso gruppo stanno insieme
// (Nave 11/12: «Corpo» e «Sonno» comparivano due volte), nell'ordine in cui il gruppo compare la prima volta.
export function groupedFields(list) {
  const rank = new Map();
  list.forEach(f => { const k = `${f.moment}|${f.field.group}`; if (!rank.has(k)) rank.set(k, rank.size); });
  return list.map((f, i) => ({ f, i })).sort((a, b) => {
    const m = (a.f.moment === "morning" ? 0 : 1) - (b.f.moment === "morning" ? 0 : 1);
    if (m) return m;
    const g = rank.get(`${a.f.moment}|${a.f.field.group}`) - rank.get(`${b.f.moment}|${b.f.field.group}`);
    return g || a.i - b.i;
  }).map(x => x.f);
}
// «Evacuazioni (scala di Bristol)»: il nome in grande, la parentesi sotto in piccolo, così la riga non va a capo.
export function splitLabel(label = "") {
  const m = label.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  return m ? [m[1], m[2].charAt(0).toUpperCase() + m[2].slice(1)] : [label, null];
}

const blankCell = c => !c || c.v === null || c.v === undefined || c.v === "";
const ANYTIME = ["bristol", "day_notes"];
const rangeLabel = (a, b) => {
  const da = new Date(`${a}T12:00:00`), db = new Date(`${b}T12:00:00`);
  const month = d => d.toLocaleDateString("it-IT", { month: "short" });
  return da.getMonth() === db.getMonth() ? `${da.getDate()} – ${db.getDate()} ${month(db)}` : `${da.getDate()} ${month(da)} – ${db.getDate()} ${month(db)}`;
};
const shortDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "narrow" });

const SKIP_LABEL = { weight: "Oggi non mi sono pesato", sleep_hours: "Non so quanto ho dormito", steps: "Oggi non ho i passi" };

// Pannello di una voce: numero (una volta al giorno) o note (quante se ne vuole, con l'ora).
function FieldSheet({ item, current, readOnly, onSave, onClose, step = null, onSkip, onPrev, onJump, last = null }) {
  const field = item?.field;
  const multi = isMulti(field);
  const [value, setVal] = useState("");
  const [text, setText] = useDraft(item ? `report.${item.key}` : null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // la nota che si sta modificando ({ at, text })
  useEffect(() => {
    setVal(current?.v ?? "");
    setError(null);
  }, [item?.key, current]);
  useEffect(() => { setEditing(null); }, [item?.key]);
  if (!item) return <Sheet open={false} onClose={onClose} title="" />;
  const notes = notesOf(current);

  const blank = v => v === "" || v === null || v === undefined || (Array.isArray(v) && v.length === 0);
  const saveSingle = () => {
    let v = value;
    // Niente di scritto: nel check-in si passa oltre (la voce resta da fare); una voce saltata oggi resta saltata.
    if (blank(v) && (!current || isSkipped(current))) { if (step) onSkip(); else onClose(); return; }
    if (field.type === "number") {
      v = parseNumber(value);
      if (Number.isNaN(v) || (v !== "" && (v < field.min || v > field.max))) { setError(`Inserisci un numero tra ${field.min} e ${field.max.toLocaleString("it-IT")}.`); return; }
    }
    onSave(c => setValue(c, v), true);
  };
  const add = () => {
    if (!text.trim()) return;
    const t = text; const at = nowHm();
    if (editing !== null) {
      const old = editing;
      onSave(c => { const k = notesOf(c).findIndex(x => x.at === old.at && x.text === old.text); return k < 0 ? addNote(c, t, at) : replaceNote(c, k, t); }, false);
      setEditing(null);
    } else onSave(c => addNote(c, t, at), false);
    setText("");
  };
  // Note (24/12): un pulsante solo. Quello che è scritto si salva andando avanti, senza dover prima «aggiungere».
  const closeNotes = () => { add(); if (step) onSkip(); else onClose(); };
  // Tornando indietro o saltando a un'altra voce non si perde quello che si è appena messo.
  const keep = () => {
    if (multi) { add(); return; }
    if (readOnly || blank(value) || JSON.stringify(value) === JSON.stringify(current?.v)) return;
    const v = field.type === "number" ? parseNumber(value) : value;
    if (field.type === "number" && (Number.isNaN(v) || v < field.min || v > field.max)) return;
    onSave(c => setValue(c, v), false);
  };
  const isLast = step && step.index >= step.total;
  const answered = multi ? notes.length > 0 || Boolean(text.trim()) : !blank(value);
  const main = step ? (isLast ? (answered ? "Salva e finisci" : "Finisci") : "Avanti") : multi && !text.trim() ? "Chiudi" : "Salva";
  // «Oggi la salto»: solo dove ha senso. Una voce obbligatoria si salta solo se il dato può proprio mancare.
  const canSkip = !readOnly && !multi && blank(value) && !isSkipped(current) && !current && (!item.required || SKIP_LABEL[field.key]);

  return (
    <Sheet open onClose={onClose} title={field.label}>
      <form className={`day-field-sheet${step ? " in-flow" : ""}`} noValidate onSubmit={e => { e.preventDefault(); if (multi) closeNotes(); else saveSingle(); }}>
        {/* Check-in a passi (Nave 12/12): un segmento per voce, pieno se ha già una risposta, toccabile per saltare lì. */}
        {step && (
          <div className="flow-step v3">
            <span className="flow-count">{step.label} · <span className="num">{step.index} di {step.total}</span></span>
            <ol className="flow-dots" aria-label={`${step.label}: voce ${step.index} di ${step.total}`}>
              {step.items.map((it, i) => (
                <li key={it.key}>
                  <button type="button" className={`${it.filled ? "filled" : ""}${i + 1 === step.index ? " here" : ""}`}
                    aria-label={`${it.label}${it.filled ? ", compilata" : ""}`} aria-current={i + 1 === step.index ? "step" : undefined}
                    onClick={() => { keep(); onJump(it.key); }} />
                </li>
              ))}
            </ol>
          </div>
        )}
        <div className="flow-pane" key={item.key} data-dir={step?.dir || undefined}>
          {(field.hint || item.optional || item.required) && (
            <p className="field-hint muted">{item.required ? isAlone() ? "Obbligatoria. " : "Obbligatoria per il tuo coach. " : item.optional ? "Facoltativa. " : ""}{field.hint}</p>
          )}
          {multi ? (
            <>
              {notes.length > 0 && (
                <ul className="ios-group day-notes">
                  {notes.map((n, i) => (
                    <li key={`${i}-${n.at}`} className={`ios-row day-note-plain${editing && editing.at === n.at && editing.text === n.text ? " editing" : ""}`}>
                      {!readOnly ? (
                        <button type="button" className="day-note-text day-note-edit" aria-label={`Modifica la nota: ${n.text}`}
                          onClick={() => { setEditing({ at: n.at, text: n.text }); setText(n.text); }}>{n.text}</button>
                      ) : <span className="day-note-text">{n.text}</span>}
                      {!readOnly && (
                        <button type="button" className="icon-btn" aria-label="Togli la nota" onClick={() => { if (editing && editing.at === n.at && editing.text === n.text) { setEditing(null); setText(""); } onSave(c => removeNote(c, notesOf(c).findIndex(x => x.at === n.at && x.text === n.text)), false); }}>
                          <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              {readOnly && !notes.length && <p className="muted" style={{ margin: 0 }}>Nessuna nota per questo giorno.</p>}
              {!readOnly && (
                <textarea rows={notes.length ? 3 : 4} value={text} onChange={e => setText(e.target.value)} aria-label={editing !== null ? "Modifica la nota" : "Nuova nota"}
                  name="nota-del-giorno" autoComplete="off" autoCorrect="on" autoCapitalize="sentences" spellCheck="true"
                  placeholder={field.placeholder || (isAlone() ? "Scrivi quello che vuoi ricordare di oggi" : "Scrivi quello che vuoi far sapere al coach")} />
              )}
            </>
          ) : (
            <div className={`qfield field${error ? " invalid" : ""}`}>
              <span id="day-field-label" className="sr-only">{field.label}</span>
              <FieldInput field={field} id="day-field" value={value} readOnly={readOnly} invalid={Boolean(error)} suggest={last?.v ?? null}
                describedBy={error ? "day-field-err" : undefined} onChange={v => { setVal(v); setError(null); }} />
              {error ? <span id="day-field-err" className="error" role="alert">{error}</span>
                : isSkipped(current) && blank(value) ? <span className="field-foot muted">{field.key === "weight" ? "Oggi hai segnato che non ti sei pesato." : "Oggi l'hai saltata."} Se vuoi, scrivi comunque il valore.</span>
                  : current?.source === "health" ? <span className="field-foot muted">Da Salute{current.edited ? " · modificato a mano" : ""}</span>
                    : last && blank(value) ? <span className="field-foot muted">{last.when}: {shortValue(field, { v: last.v }, formatNumber)}</span> : null}
            </div>
          )}
        </div>
        {/* Comandi sempre nello stesso punto (24/12): prima si spostavano da una voce all'altra. */}
        {!readOnly && (
          <div className="field-actions">
            <div className="field-actions-main">
              {step && <button type="button" className="btn secondary lg flow-back" disabled={step.index === 1} aria-label={step.index > 1 ? `Indietro: ${step.prevLabel}` : "Indietro"} onClick={() => { keep(); onPrev(); }}>
                <ChevronLeft size={22} strokeWidth={2.2} aria-hidden="true" /></button>}
              <button type="submit" className="btn lg">{main}{step && !isLast && <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />}</button>
            </div>
            <div className="field-actions-more">
              {canSkip && <button type="button" className="btn link" onClick={() => onSave(c => skipValue(c), true)}>{SKIP_LABEL[field.key] || "Oggi la salto"}</button>}
              {!multi && !step && current && <button type="button" className="btn link" onClick={() => onSave(() => null, true)}>{isSkipped(current) ? "Togli «saltata oggi»" : "Togli la risposta"}</button>}
              {multi && editing !== null && <button type="button" className="btn link" onClick={() => { setEditing(null); setText(""); }}>Annulla la modifica</button>}
              {multi && editing === null && text.trim() && <button type="button" className="btn link" onClick={add}>Salva e scrivine un'altra</button>}
            </div>
          </div>
        )}
      </form>
    </Sheet>
  );
}

// Scheda Report dell'atleta: in alto la settimana con quanto è compilato ogni giorno,
// sotto le voci del giorno che si riempiono quando si vuole (niente check-in da inviare).
export default function ReportHome() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const [data, setData] = useState(undefined);
  const [openKey, setOpenKey] = useState(null);
  const [saveState, setSaveState] = useState(null);
  const today = todayIso();
  const [day, setDay] = useState(today);
  const entriesRef = useRef(null);
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  // Resta chiamato anche senza mostrare la giornata: sincronizza gli orari delle notifiche degli integratori.
  const athleteDay = useAthleteDay(actor.id);
  const [changing, setChanging] = useState(false);
  const goBack = useBack("/");
  // Check-in continuo (Nave 6/12): dal Mattino o da Fine giornata le voci si aprono una dopo l'altra.
  const [flow, setFlow] = useState(null); // { moment, keys }
  const [params, setParams] = useSearchParams();

  // Settimana mostrata (Nave 21/12): si scorre indietro per vedere o completare i giorni passati. È quella del giorno scelto.
  const [cfg, setCfg] = useState(undefined);
  const viewEnd = cfg ? weekEndFor(day, cfg.config.weekday) : null;
  const thisEnd = cfg ? weekEndFor(today, cfg.config.weekday) : null;
  useEffect(() => {
    let active = true;
    (async () => {
      const config = await loadSettings(actor.id);
      if (!config) { if (active) { setCfg(null); setData(null); } return; }
      const due = await loadDueWeekly(actor.id, config).catch(() => ({ show: false }));
      if (active) setCfg({ config, due });
    })().catch(() => active && (setCfg(null), setData(null)));
    return () => { active = false; };
  }, [actor.id, today]);
  useEffect(() => {
    if (!cfg || !viewEnd) return undefined;
    let active = true;
    loadEntries(actor.id, addDays(viewEnd, -6), viewEnd)
      .then(entries => { if (active) { entriesRef.current = entries; setData({ ...cfg, end: viewEnd, entries }); } })
      .catch(() => active && setData(d => d ?? null));
    return () => { active = false; };
  }, [cfg, viewEnd, actor.id]);
  // Ultime tre settimane, solo per proporre l'ultimo valore: se non arrivano il campo parte vuoto come prima.
  const [recent, setRecent] = useState([]);
  useEffect(() => {
    if (!cfg || readOnly) return undefined;
    let active = true;
    loadEntries(actor.id, addDays(today, -21), today).then(r => active && setRecent(r)).catch(() => {});
    return () => { active = false; };
  }, [cfg, actor.id, today, readOnly]);
  // Dati della settimana giusta: finché arrivano quelli della settimana scelta si mostra il caricamento.
  const weekReady = Boolean(data && data.end === viewEnd);
  const goWeek = dir => {
    if (!cfg) return;
    const end = addDays(viewEnd, dir * 7);
    if (end > thisEnd) return;
    // Nella settimana corrente si torna a oggi; in quelle passate si apre l'ultimo giorno.
    setOpenKey(null); setFlow(null); setSaveState(null);
    setDay(end === thisEnd ? today : end);
  };
  const swipe = useRef(null);
  const onTouchStart = e => { const t = e.touches[0]; swipe.current = { x: t.clientX, y: t.clientY }; };
  const onTouchEnd = e => {
    const st = swipe.current; swipe.current = null;
    if (!st) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - st.x, dy = t.clientY - st.y;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) goWeek(dx > 0 ? -1 : 1);
  };

  const dateLabel = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  const week = weekReady ? weekTable(data.config, data.entries, data.end) : null;
  const rowsOf = d => (data?.entries || []).filter(e => e.day === d);
  const dayRows = rowsOf(day);
  // Voci sull'allenamento solo nei giorni con la seduta (Nave 20/12: a riposo chiedeva il piacere di allenarsi).
  const trainingDay = d => trainingOn(d, athleteDay.training);
  const fields = weekReady ? groupedFields(dayFields(data.config, { training: trainingDay(day), rows: dayRows })) : [];
  const progress = weekReady ? dayProgress(data.config, dayRows, null, trainingDay(day)) : null;
  const weeklyOn = Boolean(data?.due?.show);
  // Ultimo valore registrato prima del giorno scelto (24/12): si vede in grigio e da lì partono i pulsanti − e +.
  const lastOf = f => {
    if (f.field.type !== "number") return null;
    const row = [...recent, ...(data?.entries || [])].filter(e => e.day < day && !blankCell(e.values?.[f.key])).sort((a, b) => (a.day < b.day ? 1 : -1))[0];
    const v = row ? Number(row.values[f.key].v) : NaN;
    if (!Number.isFinite(v)) return null;
    return { v, when: row.day === addDays(day, -1) ? (day === today ? "Ieri" : "Il giorno prima") : formatDay(row.day).replace(/^./, c => c.toUpperCase()) };
  };
  const days = week ? week.days.map(d => ({ d, ...dayProgress(data.config, rowsOf(d), null, trainingDay(d)) })) : [];
  // Voci che il coach non chiede ma l'atleta può segnare quando vuole (solo alimentazione, Nave 24/12).
  const extras = weekReady ? extraFields(data.config).filter(x => !fields.some(f => f.key === x.key)) : [];
  const [adding, setAdding] = useState(false);
  const openItem = fields.find(f => f.key === openKey) || extras.find(f => f.key === openKey) || null;
  const emptyOf = f => !shortValue(f.field, cellOf(rowsOf(day), f.key, f.moment));
  // Nel flusso ci sono anche le voci facoltative (note), nel loro ordine: si vedono man mano e si possono saltare.
  const startFlow = (moment, from = null) => {
    const keys = flowKeys(fields, moment);
    if (!keys.length) return;
    const first = (from && keys.includes(from) ? from : null) || keys.find(k => emptyOf(fields.find(f => f.key === k))) || keys[0];
    setFlow({ moment, keys });
    setOpenKey(first);
  };
  const nextInFlow = (after, justSaved = null) => {
    if (!flow) { setOpenKey(null); return; }
    const i = flow.keys.indexOf(after);
    const next = flow.keys.slice(i + 1).find(k => k !== justSaved && emptyOf(fields.find(f => f.key === k)));
    setFlowDir("next");
    if (next) setOpenKey(next);
    else { setOpenKey(null); setFlow(null); setSaveState(s => s || "saved"); setFinished(flow.moment); }
  };
  const prevInFlow = at => {
    if (!flow) return;
    const i = flow.keys.indexOf(at);
    if (i > 0) { setFlowDir("prev"); setOpenKey(flow.keys[i - 1]); }
  };
  const jumpInFlow = (at, to) => { if (!flow || at === to) return; setFlowDir(flow.keys.indexOf(to) < flow.keys.indexOf(at) ? "prev" : "next"); setOpenKey(to); };
  // Momento appena finito: la sua scheda lo dice per qualche secondo («Mattino fatto»).
  const [finished, setFinished] = useState(null);
  const [flowDir, setFlowDir] = useState(null);
  useEffect(() => { if (!finished) return undefined; const t = setTimeout(() => setFinished(null), 4000); return () => clearTimeout(t); }, [finished]);
  const closeSheet = () => { setOpenKey(null); setFlow(null); };
  // Dalle notifiche dei promemoria (Nave 10/12): ?flusso=sera|mattina apre le voci una dopo l'altra;
  // ?giorno=AAAA-MM-GG prima sceglie il giorno (il check-out di ieri dalla notifica del mattino).
  // Il giorno può stare anche in una settimana passata (Nave 21/12): la settimana si carica e poi parte il flusso.
  // ?voce=bristol|day_notes (dalla Home, Nave 19/12): apre subito quella voce di oggi.
  useEffect(() => {
    const v = params.get("voce");
    if (!weekReady || !v || readOnly) return;
    const next = new URLSearchParams(params); next.delete("voce");
    setParams(next, { replace: true });
    if (fields.some(f => f.key === v)) { setDay(today); setOpenKey(v); }
  }, [data, params]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const m = params.get("flusso");
    const g = params.get("giorno");
    if (!cfg || readOnly || (!m && !g)) return;
    const valid = g && /^\d{4}-\d{2}-\d{2}$/.test(g) && g <= today;
    // Prima si sposta sul giorno chiesto (anche di una settimana passata: «Fine giornata di ieri» il lunedì),
    // poi, quando le sue voci sono caricate, parte il flusso di quel giorno.
    if (valid && g !== day) { setDay(g); return; }
    if (!weekReady) return;
    const next = new URLSearchParams(params); next.delete("flusso"); next.delete("giorno");
    setParams(next, { replace: true });
    if (!m) return;
    if (g && !valid) { setDay(today); return; }
    startFlow(m === "sera" ? "evening" : "morning");
  }, [cfg, params, day, weekReady]); // eslint-disable-line react-hooks/exhaustive-deps

  // Salva una voce nella riga del suo momento; la riga è "inviata" appena ha almeno un valore.
  // update riceve la cella più recente e restituisce quella nuova: due note aggiunte di fila, anche
  // con la rete lenta, partono una dall'altra. La schermata si aggiorna subito; gli invii vanno in coda
  // e ognuno manda la riga com'è in quel momento, così l'ultimo salvataggio contiene tutto.
  const own = v => Object.fromEntries(Object.entries(v || {}).filter(([, c]) => c?.source !== "training"));
  const save = (item, update, close) => {
    const entries = entriesRef.current || [];
    const rowsNow = entries.filter(e => e.day === day);
    const cur = cellOf(rowsNow, item.key, item.moment);
    const nextCell = update(cur);
    const row = rowsNow.find(r => r.moment === item.moment);
    const values = nextRowValues(row?.values, item.key, nextCell);
    // Se la voce stava nell'altra riga (il coach l'ha spostata), la tolgo da lì per non contarla due volte.
    const other = rowsNow.find(r => r.moment !== item.moment && r.values?.[item.key]);
    const touched = [item.moment, ...(other ? [other.moment] : [])];
    const next = entries.filter(e => !(e.day === day && touched.includes(e.moment)));
    next.push({ ...(row || {}), day, moment: item.moment, values, status: Object.keys(own(values)).length ? "done" : "draft" });
    if (other) { const ov = nextRowValues(other.values, item.key, null); next.push({ ...other, values: ov, status: Object.keys(own(ov)).length ? "done" : "draft" }); }
    entriesRef.current = next;
    setData(prev => ({ ...prev, entries: next }));
    if (close) { if (flow && flow.keys.includes(item.key)) nextInFlow(item.key, item.key); else setOpenKey(null); }
    setSaveState("saving");
    const send = async moment => {
      const r = (entriesRef.current || []).find(e => e.day === day && e.moment === moment);
      const vals = own(r?.values);
      const { error, queued } = await saveEntry(actor.id, day, moment, vals, Object.keys(vals).length ? "done" : "draft");
      if (error) throw error;
      if (queued) wasQueued = true;
    };
    let wasQueued = false;
    pending.current += 1;
    queue.current = queue.current.catch(() => {}).then(async () => {
      try { for (const m of touched) await send(m); if (pending.current === 1) setSaveState(wasQueued ? "queued" : "saved"); }
      catch { setSaveState("error"); }
      finally { pending.current -= 1; }
    });
  };

  return (
    <section className="hf-page report-home">
      <header className="hf-band">
        <Link to="/" className="hf-back" onClick={goBack}><ChevronLeft size={18} strokeWidth={1.75} aria-hidden="true" />Oggi</Link>
        <span className="hf-date">{dateLabel}</span>
        {/* «Oggi» accanto al titolo, come nel Calendario di iPhone (Nave 21/12): la riga delle settimane resta
            simmetrica, frecce ai lati e settimana al centro, e non cambia quando compare il pulsante. */}
        <div className="rw-title-row">
          <SectionTitle>Report</SectionTitle>
          {cfg && viewEnd && viewEnd !== thisEnd && (
            <button type="button" className="btn ghost sm rw-today" onClick={() => { setOpenKey(null); setFlow(null); setDay(today); }}>Torna a oggi</button>
          )}
        </div>
        {cfg && viewEnd && (
          <div className="rw-nav">
            <button type="button" className="icon-btn rw-arrow" aria-label="Settimana prima" onClick={() => goWeek(-1)}>
              <ChevronLeft size={22} strokeWidth={2} aria-hidden="true" />
            </button>
            <span className="rw-label" aria-live="polite">
              {viewEnd === thisEnd ? "Questa settimana" : viewEnd === addDays(thisEnd, -7) ? "Settimana scorsa" : "Settimana"}
              <small className="num">{rangeLabel(addDays(viewEnd, -6), viewEnd)}</small>
            </span>
            <button type="button" className="icon-btn rw-arrow" aria-label="Settimana dopo" disabled={viewEnd >= thisEnd} onClick={() => goWeek(1)}>
              <ChevronRight size={22} strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        )}
        {days.length > 0 && (
          <ol className="hf-days" aria-label="Report della settimana" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
            {days.map(({ d, pct }) => {
              const future = d > today;
              return (
                <li key={d} className={`${pct >= 100 ? "full" : pct > 0 ? "part" : "none"}${d === day ? " today" : ""}`}>
                  <button type="button" className="hf-day-btn" disabled={future} onClick={() => setDay(d)}
                    aria-pressed={d === day} aria-label={`${formatDay(d)}: ${future ? "giorno che deve ancora arrivare" : `compilato al ${pct}%`}`}>
                    <span className="hf-dow">{shortDay(d)}</span>
                    <span className="hf-dnum" style={{ "--p": `${pct}%` }}>{Number(d.slice(8))}</span>
                  </button>
                </li>
              );
            })}
          </ol>
        )}
        <BandSnow />
      </header>

      <div className="hf-cards">
        {(data === undefined || (data && !weekReady)) && <div className="hf-card"><p className="muted" style={{ margin: 0 }}>Caricamento…</p></div>}
        {data === null && <div className="hf-card"><p style={{ margin: 0 }}>{ownsModule("checkin") ? <>Non hai ancora scelto le voci del Report. <Link to="/report/domande">Sceglile adesso</Link></> : "Il tuo coach non ha ancora scelto le voci del Report."}</p></div>}

        {weekReady && (
          <section className="hf-card day-report" aria-labelledby="r-day">
            <div className="hf-head">
              <h2 id="r-day">{day === today ? "Oggi" : day === addDays(today, -1) ? "Ieri" : formatDay(day)}</h2>
              <span className="hf-meta" role="status">
                {saveState === "saving" ? "Salvo…" : saveState === "error" ? "Non salvato, riprova" : saveState === "queued" ? "Sul telefono, parte con la rete" : <><span className="num">{progress.answered}/{progress.total}</span> voci</>}
              </span>
            </div>
            {fields.length === 0 && <p className="muted" style={{ margin: 0 }}>{ownsModule("checkin") ? <>Non hai ancora scelto le voci del Report. <Link to="/report/domande">Sceglile adesso</Link></> : "Il tuo coach non ha ancora scelto le voci del Report."}</p>}
            {/* Lista rifatta (Nave 12/12): una scheda per momento, con quante voci mancano e un pulsante solo per
                compilarle in fila; sotto le voci, toccabili una per una. */}
            {/* In qualsiasi momento (Nave 19/12): evacuazioni e nota rapida si segnano quando capita, anche fuori
                dal mattino e dalla fine giornata; restano salvate nella riga della sera e il flusso della sera le ripropone. */}
            {(() => {
              const list = fields.filter(f => ANYTIME.includes(f.key));
              if (!list.length) return null;
              return (
                <section className="ck-anytime" aria-label="In qualsiasi momento">
                  <span className="day-group">In qualsiasi momento</span>
                  <div className="ck-anytime-row">
                    {list.map(f => {
                      const shown = shortValue(f.field, cellOf(dayRows, f.key, f.moment), formatNumber);
                      const Icon = f.key === "bristol" ? Toilet : NotebookPen;
                      return (
                        <button key={f.key} type="button" className={`ck-anytime-btn${shown ? " filled" : ""}`} disabled={readOnly} onClick={() => setOpenKey(f.key)}>
                          <Icon size={20} strokeWidth={1.75} aria-hidden="true" />
                          <span><strong>{f.key === "bristol" ? "Evacuazione" : "Nota rapida"}</strong><small>{shown || (f.key === "bristol" ? "Segnala adesso" : "Scrivi cosa succede")}</small></span>
                          <Plus size={18} strokeWidth={2} aria-hidden="true" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })()}
            {["morning", "evening"].map(moment => {
              const list = fields.filter(f => f.moment === moment && !ANYTIME.includes(f.key));
              if (!list.length) return null;
              const mp = dayProgress(data.config, dayRows, moment, trainingDay(day));
              const firstEmpty = list.find(f => !f.optional && emptyOf(f)) || list.find(f => emptyOf(f));
              const late = day < today || new Date().getHours() >= 14;
              const suggested = !mp.done && (moment === "evening" ? late : !late || fields.every(f => f.moment !== "evening"));
              const Icon = moment === "morning" ? Sunrise : Moon;
              return (
                <section key={moment} className={`ck-moment${mp.done ? " done" : ""}${suggested ? " now" : ""}`} aria-label={MOMENT_TITLES[moment]}>
                  <div className="ck-moment-head">
                    <span className="ck-moment-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.75} /></span>
                    <span className="ck-moment-title">
                      <strong>{MOMENT_TITLES[moment]}</strong>
                      <small>{finished === moment && mp.answered ? "Fatto, grazie!" : mp.done ? "Tutto compilato" : mp.total ? `${mp.answered} di ${mp.total} ${mp.total === 1 ? "voce" : "voci"}` : "Solo voci facoltative"}{moment === "evening" && !mp.done ? " · anche prima di dormire" : ""}</small>
                    </span>
                    <span className="ck-moment-ring num" style={{ "--p": `${mp.total ? (mp.answered / mp.total) * 100 : 100}%` }} aria-hidden="true">
                      {mp.done ? <Check size={16} strokeWidth={3} /> : mp.total - mp.answered}
                    </span>
                  </div>
                  {!readOnly && !mp.done && firstEmpty && (
                    <button type="button" className={`btn block ck-moment-go${suggested ? "" : " secondary"}`} onClick={() => startFlow(moment, firstEmpty.key)}>
                      {mp.answered ? (moment === "morning" ? "Continua il mattino" : "Continua la fine giornata") : moment === "morning" ? "Compila il mattino" : "Compila la fine giornata"}
                      <ChevronRight size={18} strokeWidth={2.2} aria-hidden="true" />
                    </button>
                  )}
                  <ul className="ios-group day-fields">
                    {list.map((f, i) => {
                      const c = cellOf(dayRows, f.key, f.moment);
                      const shown = shortValue(f.field, c, formatNumber);
                      const groupTitle = i === 0 || f.field.group !== list[i - 1]?.field.group ? GROUP_LABELS[f.field.group] : null;
                      const [main, sub] = splitLabel(f.field.label);
                      return (
                        <li key={f.key} className="day-field-li">
                          {groupTitle && <span className="day-group">{groupTitle}</span>}
                          {/* Voce vuota toccata (Nave 19/12): dopo questa si passa alle altre vuote del momento, senza uscire ogni volta. */}
                          <button type="button" className={`ios-row day-field${shown ? " filled" : ""}`} onClick={() => (!shown && !readOnly && !mp.done ? startFlow(moment, f.key) : setOpenKey(f.key))}>
                            <span className={`day-dot${shown ? " on" : ""}`} aria-hidden="true">{shown && <Check size={12} strokeWidth={3} />}</span>
                            <span className="day-field-label">{main}{(sub || f.optional || f.required) && <small>{[sub, f.optional && "Facoltativa", f.required && "Obbligatoria"].filter(Boolean).join(" · ")}</small>}</span>
                            {shown ? <><span className="day-field-value">{shown}</span><ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" /></>
                              : <span className="day-field-add" aria-label={isMulti(f.field) ? "Scrivi" : "Aggiungi"}>{isMulti(f.field) ? <Pencil size={16} strokeWidth={2} aria-hidden="true" /> : <Plus size={18} strokeWidth={2} aria-hidden="true" />}</span>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
            {extras.length > 0 && !readOnly && (
              <button type="button" className="btn secondary block ck-extra" onClick={() => setAdding(true)}>
                <Plus size={18} strokeWidth={2} aria-hidden="true" />Aggiungi un'altra voce</button>
            )}
          </section>
        )}

        {data && (
          <ul className="ios-group day-links">
            {weeklyOn && (
              <li>
                <Link to={`/settimanale?settimana=${data.due.end}`} className="ios-row">
                  <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Check settimanale<small>{data.due.done ? (isAlone() ? "Completato" : "Inviato al coach") : data.due.late ? "La settimana è finita: controlla le medie e invia" : "Le medie sono già pronte, controlla e invia"}</small></span>
                  {data.due.done ? <Check size={16} strokeWidth={2.5} aria-label="Inviato" /> : <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />}
                </Link>
              </li>
            )}
            {week && week.rows.length > 0 && (
              <li>
                <Link to="/settimana" className="ios-row">
                  <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Valori della settimana<small>Medie calcolate da sole</small></span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                </Link>
              </li>
            )}
            {!readOnly && (athleteDay.plan || athleteDay.training?.program) && (
              <li>
                <button type="button" className="ios-row" onClick={() => setChanging(true)}>
                  <ArrowLeftRight size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Cambia giornata<small>{athleteDay.training?.program ? "Allenamento e nutrizione" : "Nutrizione"} di oggi, con il motivo</small></span>
                  <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                </button>
              </li>
            )}
            <li>
              <Link to="/andamento" className="ios-row">
                <ChartLine size={18} strokeWidth={1.75} aria-hidden="true" />
                <span className="day-field-label">Andamento<small>Peso, sonno, passi nel tempo</small></span>
                <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
              </Link>
            </li>
          </ul>
        )}

      </div>
      <ChangeDaySheet open={changing} onClose={() => setChanging(false)} athleteId={actor.id} content={athleteDay.plan?.content || null}
        weekdays={athleteDay.training?.program?.training_weekdays || []} overrides={athleteDay.training?.overrides || []} onChanged={athleteDay.reload} />

      <Sheet open={adding} onClose={() => setAdding(false)} title="Aggiungi un'altra voce">
        <p className="muted ck-extra-hint">Sono facoltative: segna quello che vuoi, quando vuoi. {isAlone() ? "Le ritrovi nel report." : "Il coach le vede nel report."}</p>
        {[...new Set(extras.map(x => x.field.group))].map(g => (
          <div key={g} className="ck-extra-group">
            <h3 className="ios-header">{GROUP_LABELS[g]}</h3>
            <ul className="ios-group">
              {extras.filter(x => x.field.group === g).map(x => (
                <li key={x.key}><button type="button" className="ios-row" onClick={() => { setAdding(false); setFlow(null); setOpenKey(x.key); }}>
                  <span className="ios-label">{splitLabel(x.field.label)[0]}</span><Plus size={18} strokeWidth={2} aria-hidden="true" /></button></li>
              ))}
            </ul>
          </div>
        ))}
      </Sheet>
      {openItem && (
        <FieldSheet item={openItem} last={lastOf(openItem)} current={cellOf(dayRows, openItem.key, openItem.moment)} readOnly={readOnly}
          onSave={(c, close) => save(openItem, c, close)} onClose={closeSheet}
          step={flow && flow.keys.includes(openItem.key) ? (() => {
            const idx = flow.keys.indexOf(openItem.key);
            const items = flow.keys.map(k => { const f = fields.find(x => x.key === k); return { key: k, label: splitLabel(f.field.label)[0], filled: !emptyOf(f) }; });
            return { label: MOMENT_TITLES[flow.moment], index: idx + 1, total: flow.keys.length, items, dir: flowDir, prevLabel: idx > 0 ? items[idx - 1].label : "" };
          })() : null}
          onSkip={() => nextInFlow(openItem.key)} onPrev={() => prevInFlow(openItem.key)} onJump={k => jumpInFlow(openItem.key, k)} />
      )}

    </section>
  );
}
