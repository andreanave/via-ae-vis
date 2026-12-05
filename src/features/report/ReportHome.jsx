import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarCheck, CalendarDays, ChartLine, Check, ChevronRight, Trash2 } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, formatNumber, weekEndFor } from "../../lib/checkinMath.js";
import { bristolList, GROUP_LABELS } from "../../lib/checkinFields.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { averageText, weekTable } from "../../lib/reportWeek.js";
import { addNote, cellOf, dayFields, dayProgress, isMulti, nextRowValues, notesOf, nowHm, removeNote, setValue, shortValue } from "../../lib/dayReport.js";
import { loadEntries, loadSettings, loadWeekly, saveEntry } from "../checkin/checkinApi.js";
import FieldInput, { parseNumber } from "../checkin/FieldInput.jsx";
import Sheet from "../../ui/Sheet.jsx";
import NextAppointment from "./NextAppointment.jsx";
import { useAthleteDay } from "../athlete/useAthleteDay.js";

const greeting = () => { const h = new Date().getHours(); return h < 13 ? "Buongiorno" : h < 18 ? "Buon pomeriggio" : "Buonasera"; };
const shortDay = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "narrow" });
// Valore compatto della cella del giorno nella tabella della settimana.
const cell = (v, field) => {
  if (v === null || v === undefined) return "·";
  if (field.type === "text") return "✓";
  if (field.type === "choice") return "●";
  if (field.format === "duration") { const h = Math.floor(v); const m = Math.round((v - h) * 60); return m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`; }
  if (field.type === "bristol") { const list = bristolList(v); return list.length ? list.join("·") : "0"; }
  return formatNumber(v, field);
};

// Pannello di una voce: numero (una volta al giorno) o note (quante se ne vuole, con l'ora).
function FieldSheet({ item, current, readOnly, onSave, onClose }) {
  const field = item?.field;
  const multi = isMulti(field);
  const [value, setVal] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState(null);
  useEffect(() => {
    setVal(current?.v ?? "");
    setText("");
    setError(null);
  }, [item?.key, current]);
  if (!item) return <Sheet open={false} onClose={onClose} title="" />;
  const notes = notesOf(current);

  const saveSingle = () => {
    let v = value;
    if (field.type === "number") {
      v = parseNumber(value);
      if (Number.isNaN(v) || (v !== "" && (v < field.min || v > field.max))) { setError(`Inserisci un numero tra ${field.min} e ${field.max}.`); return; }
    }
    onSave(c => setValue(c, v), true);
  };
  const add = () => {
    if (!text.trim()) return;
    const t = text; const at = nowHm();
    onSave(c => addNote(c, t, at), false);
    setText("");
  };

  return (
    <Sheet open onClose={onClose} title={field.label}>
      <div className="stack day-field-sheet">
        {field.hint && <p className="muted hint" style={{ margin: 0 }}>{field.hint}</p>}
        {multi ? (
          <>
            {notes.length > 0 ? (
              <ul className="ios-group day-notes">
                {notes.map((n, i) => (
                  <li key={`${i}-${n.at}`} className="ios-row">
                    <span className="day-note-at num">{n.at || "—"}</span>
                    <span className="day-note-text">{n.text}</span>
                    {!readOnly && (
                      <button type="button" className="icon-btn" aria-label="Togli la nota" onClick={() => { const n = notes[i]; onSave(c => removeNote(c, notesOf(c).findIndex(x => x.at === n.at && x.text === n.text)), false); }}>
                        <Trash2 size={16} strokeWidth={1.75} aria-hidden="true" />
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            ) : <p className="muted" style={{ margin: 0 }}>Ancora nessuna nota per questo giorno.</p>}
            {!readOnly && (
              <form className="stack" style={{ gap: "0.6rem" }} onSubmit={e => { e.preventDefault(); add(); }}>
                <textarea rows={3} value={text} onChange={e => setText(e.target.value)} aria-label="Nuova nota"
                  placeholder={field.placeholder || "Scrivi quello che vuoi far sapere al coach"} />
                <button type="submit" className="btn block" disabled={!text.trim()}>Aggiungi la nota</button>
              </form>
            )}
          </>
        ) : (
          <>
            <div className={`qfield field${error ? " invalid" : ""}`}>
              <span id="day-field-label" className="sr-only">{field.label}</span>
              <FieldInput field={field} id="day-field" value={value} readOnly={readOnly} invalid={Boolean(error)}
                onChange={v => { setVal(v); setError(null); }} />
              {current?.source === "health" && <span className="muted hint">Da Salute{current.edited ? " · modificato a mano" : ""}</span>}
              {error && <span className="error">{error}</span>}
            </div>
            {!readOnly && <button type="button" className="btn block" onClick={saveSingle}>Salva</button>}
            {!readOnly && current && <button type="button" className="btn ghost block" onClick={() => onSave(() => null, true)}>Togli la risposta</button>}
          </>
        )}
      </div>
    </Sheet>
  );
}

// Scheda Report dell'atleta: in alto la settimana con quanto è compilato ogni giorno,
// sotto le voci del giorno che si riempiono quando si vuole (niente check-in da inviare).
export default function ReportHome() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const [data, setData] = useState(undefined);
  const [weekOpen, setWeekOpen] = useState(false);
  const [openKey, setOpenKey] = useState(null);
  const [saveState, setSaveState] = useState(null);
  const today = todayIso();
  const [day, setDay] = useState(today);
  const entriesRef = useRef(null);
  const queue = useRef(Promise.resolve());
  const pending = useRef(0);
  // Resta chiamato anche senza mostrare la giornata: sincronizza gli orari delle notifiche degli integratori.
  useAthleteDay(actor.id);

  useEffect(() => {
    let active = true;
    (async () => {
      const config = await loadSettings(actor.id);
      if (!config) { if (active) setData(null); return; }
      const end = weekEndFor(today, config.weekday);
      const [entries, weekly] = await Promise.all([loadEntries(actor.id, addDays(end, -6), end), loadWeekly(actor.id, end)]);
      if (active) { entriesRef.current = entries; setData({ config, end, entries, weekly }); }
    })().catch(() => active && setData(null));
    return () => { active = false; };
  }, [actor.id, today]);

  const dateLabel = new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" });
  const week = data ? weekTable(data.config, data.entries, data.end) : null;
  const rowsOf = d => (data?.entries || []).filter(e => e.day === d);
  const fields = data ? dayFields(data.config) : [];
  const dayRows = rowsOf(day);
  const progress = data ? dayProgress(data.config, dayRows) : null;
  const weeklyOn = data && data.config.weekly.length > 0 && (data.end === today || data.weekly?.status === "draft");
  const days = week ? week.days.map(d => ({ d, ...dayProgress(data.config, rowsOf(d)) })) : [];
  const openItem = fields.find(f => f.key === openKey) || null;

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
    if (close) setOpenKey(null);
    setSaveState("saving");
    const send = async moment => {
      const r = (entriesRef.current || []).find(e => e.day === day && e.moment === moment);
      const vals = own(r?.values);
      const { error } = await saveEntry(actor.id, day, moment, vals, Object.keys(vals).length ? "done" : "draft");
      if (error) throw error;
    };
    pending.current += 1;
    queue.current = queue.current.catch(() => {}).then(async () => {
      try { for (const m of touched) await send(m); if (pending.current === 1) setSaveState("saved"); }
      catch { setSaveState("error"); }
      finally { pending.current -= 1; }
    });
  };

  return (
    <section className="hf-page report-home">
      <header className="hf-band">
        <span className="hf-date">{dateLabel}</span>
        <h1>{greeting()}{actor.fullName ? `, ${actor.fullName.split(" ")[0]}` : ""}</h1>
        {days.length > 0 && (
          <ol className="hf-days" aria-label="Report della settimana">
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
      </header>

      <div className="hf-cards">
        {data === undefined && <div className="hf-card"><p className="muted" style={{ margin: 0 }}>Caricamento…</p></div>}
        {data === null && <div className="hf-card"><p style={{ margin: 0 }}>Il tuo coach non ha ancora scelto le voci del Report.</p></div>}

        {data && (
          <section className="hf-card day-report" aria-labelledby="r-day">
            <div className="hf-head">
              <h2 id="r-day">{day === today ? "Oggi" : formatDay(day)}</h2>
              <span className="hf-meta" role="status">
                {saveState === "saving" ? "Salvo…" : saveState === "error" ? "Non salvato, riprova" : <><span className="num">{progress.answered}/{progress.total}</span> voci</>}
              </span>
            </div>
            {fields.length === 0 && <p className="muted" style={{ margin: 0 }}>Il tuo coach non ha ancora scelto le voci del Report.</p>}
            <ul className="ios-group day-fields">
              {fields.map((f, i) => {
                const c = cellOf(dayRows, f.key, f.moment);
                const shown = shortValue(f.field, c, formatNumber);
                const groupTitle = f.field.group !== fields[i - 1]?.field.group ? GROUP_LABELS[f.field.group] : null;
                return (
                  <li key={f.key} className="day-field-li">
                    {groupTitle && <span className="day-group">{groupTitle}</span>}
                    <button type="button" className={`ios-row day-field${shown ? " filled" : ""}`} onClick={() => setOpenKey(f.key)}>
                      <span className={`day-dot${shown ? " on" : ""}`} aria-hidden="true">{shown && <Check size={12} strokeWidth={3} />}</span>
                      <span className="day-field-label">{f.field.label}{isMulti(f.field) && <small>Anche più volte al giorno</small>}</span>
                      <span className={`day-field-value${shown ? "" : " empty"}`}>{shown || (isMulti(f.field) ? "Scrivi" : "Aggiungi")}</span>
                      <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        {data && (
          <ul className="ios-group day-links">
            {weeklyOn && (
              <li>
                <Link to="/settimanale" className="ios-row">
                  <CalendarCheck size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Check settimanale<small>{data.weekly?.status === "confirmed" ? "Inviato al coach" : "Le medie sono già pronte, controlla e invia"}</small></span>
                  {data.weekly?.status === "confirmed" ? <Check size={16} strokeWidth={2.5} aria-label="Inviato" /> : <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />}
                </Link>
              </li>
            )}
            {week && week.rows.length > 0 && (
              <li>
                <button type="button" className="ios-row" onClick={() => setWeekOpen(true)}>
                  <CalendarDays size={18} strokeWidth={1.75} aria-hidden="true" />
                  <span className="day-field-label">Valori della settimana<small>Medie calcolate da sole</small></span>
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

        <NextAppointment athleteId={actor.id} />
      </div>

      {openItem && (
        <FieldSheet item={openItem} current={cellOf(dayRows, openItem.key, openItem.moment)} readOnly={readOnly}
          onSave={(c, close) => save(openItem, c, close)} onClose={() => setOpenKey(null)} />
      )}

      <Sheet open={weekOpen} onClose={() => setWeekOpen(false)} title="Questa settimana">
        {week && (
          <div className="stack">
            <div className="week-grid" role="table" aria-label="Valori della settimana">
              <div className="week-row head" role="row">
                <span role="columnheader" />
                {week.days.map(d => <span key={d} role="columnheader" className={d === today ? "today" : undefined}>{shortDay(d)}</span>)}
              </div>
              {week.rows.map(r => (
                <div key={r.key} className="week-row" role="row">
                  <span role="rowheader" className="week-label">{r.field.label}<small>{averageText(r, formatNumber)}</small></span>
                  {r.values.map((v, i) => <span key={week.days[i]} role="cell" className={`num${v === null ? " empty" : ""}`}>{cell(v, r.field)}</span>)}
                </div>
              ))}
            </div>
            <p className="muted hint" style={{ margin: 0 }}>Le medie si aggiornano da sole con quello che inserisci ogni giorno.</p>
          </div>
        )}
      </Sheet>
    </section>
  );
}
