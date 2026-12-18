import { useEffect, useMemo, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { BRISTOL_TYPES, FIELD_BY_KEY, bristolList } from "../../lib/checkinFields.js";
import { addDays, aggregateField, dailyValue, formatNumber, groupEntries, resolveWeeklyValue, weekDays, weekEndFor } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import { loadEntries, loadSettings } from "./checkinApi.js";
import WeekComments from "./WeekComments.jsx";
import WeekCompare from "./WeekCompare.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { ArrowLeftRight, Columns3, MessageSquarePlus } from "lucide-react";
import { notesOf } from "../../lib/dayReport.js";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import { REPORT_SPANS, reportSpan } from "../coach/CoachViewSettings.jsx";
import "../../styles/comunicati-1112.css";


// Resoconto per il professionista: settimana corrente (anche se non ancora confermata) e confronto
// con le settimane precedenti sui parametri scelti.
// initialWeek: settimana da aprire (da «Rivedi i check-in»), se è tra quelle mostrate.
export default function CheckinSummary({ athleteId, refreshKey, professionalId, readOnly, initialWeek }) {
  const [config, setConfig] = useState(undefined);
  const [entries, setEntries] = useState([]);
  const [weeklies, setWeeklies] = useState([]);
  const [selected, setSelected] = useState(null);
  const [comparing, setComparing] = useState(false);
  const [pick, setPick] = useState(null);
  // Settimane dello storico (Nave 13/12): 3, 4, 6, 8 o 12, scelte dal coach e ricordate su ogni dispositivo.
  const [prefs, updatePrefs] = useCoachPrefs(professionalId);
  const WEEKS = reportSpan(prefs.reportWeeks).weeks;
  // Colonne e righe scelte dal coach (Nave 19/12): settimane nascoste e voci nascoste, per ogni atleta.
  const hidden = prefs.reportHidden?.[athleteId] || { weeks: [], keys: [] };
  const setHidden = patch => updatePrefs({ reportHidden: { ...(prefs.reportHidden || {}), [athleteId]: { ...hidden, ...patch } } });
  const [choosing, setChoosing] = useState(false);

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
      setSelected(initialWeek && initialWeek >= firstDay && initialWeek <= currentEnd && w.some(x => x.week_end === initialWeek) ? initialWeek : currentEnd);
    })();
    return () => { active = false; };
  }, [athleteId, refreshKey, initialWeek, WEEKS]);

  const byDay = useMemo(() => groupEntries(entries), [entries]);

  if (config === undefined) return <p className="muted">Caricamento…</p>;
  if (config === null) return <p className="muted">Il check-in non è ancora attivo.</p>;

  const currentEnd = weekEndFor(todayIso(), config.weekday);
  const allWeekEnds = Array.from({ length: WEEKS }, (_, i) => addDays(currentEnd, -7 * i));
  const weekEnds = allWeekEnds.filter(end => end === currentEnd || !(hidden.weeks || []).includes(end));
  const weeklyOf = end => weeklies.find(w => w.week_end === end);

  // Valore di una settimana: quello confermato (fotografia al momento dell'invio) o quello calcolato ora.
  const valueOf = (end, key) => {
    const w = weeklyOf(end);
    if (w?.status === "confirmed" && w.snapshot?.[key]) return w.snapshot[key];
    const agg = aggregateField(key, weekDays(end), byDay);
    return resolveWeeklyValue(agg, w?.overrides?.[key]);
  };

  const allNumeric = config.weekly.map(w => w.key).filter(k => !["text", "choice"].includes(FIELD_BY_KEY[k].type));
  const numericKeys = allNumeric.filter(k => !(hidden.keys || []).includes(k));
  const textKeys = config.weekly.map(w => w.key).filter(k => ["text", "choice"].includes(FIELD_BY_KEY[k].type));
  const sel = weeklyOf(selected);
  const replyItems = [
    ...numericKeys.map(key => {
      const f = FIELD_BY_KEY[key], v = valueOf(selected, key).value;
      if (v === null || v === undefined || v === "") return null;
      const val = `${formatNumber(v, f)}${f.unit && f.format !== "duration" ? ` ${f.unit}` : ""}`;
      return { key, short: `${f.label} ${val}`, value: val };
    }),
    ...textKeys.map(key => (sel?.answers?.[key] ? { key, short: FIELD_BY_KEY[key].label, value: sel.answers[key] } : null)),
  ].filter(Boolean);
  const canReply = Boolean(professionalId) && !readOnly && replyItems.length > 0 && Boolean(sel?.id);
  const status = sel?.status === "confirmed" ? "Confermato dall'atleta" : sel ? "Bozza in corso" : "Non ancora iniziato";

  return (
    <div className="summary">
      {professionalId && (
        <div className="report-tools">
          <div className="seg sm report-weeks" role="group" aria-label="Periodo dello storico">
            {REPORT_SPANS.map(x => (
              <button key={x.weeks} type="button" className="seg-btn" aria-pressed={WEEKS === x.weeks} disabled={readOnly} onClick={() => updatePrefs({ reportWeeks: x.weeks })}>{x.label}</button>
            ))}
          </div>
          <button type="button" className="btn ghost sm" disabled={readOnly} onClick={() => setChoosing(true)}>
            <Columns3 size={16} strokeWidth={1.75} aria-hidden="true" />Colonne e righe{(hidden.weeks?.length || hidden.keys?.length) ? ` · ${(hidden.weeks?.length || 0) + (hidden.keys?.length || 0)} nascoste` : ""}
          </button>
        </div>
      )}
      <Sheet open={choosing} onClose={() => setChoosing(false)} title="Colonne e righe">
        <div className="ios-form">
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
                <label className="ios-label" htmlFor={`rk-${key}`}>{FIELD_BY_KEY[key].label}</label>
                <input id={`rk-${key}`} type="checkbox" role="switch" className="ios-switch" checked={!(hidden.keys || []).includes(key)}
                  onChange={e => setHidden({ keys: e.target.checked ? (hidden.keys || []).filter(x => x !== key) : [...(hidden.keys || []), key] })} />
              </li>
            ))}
          </ul>
          <button type="button" className="btn block" onClick={() => setChoosing(false)}>Fatto</button>
        </div>
      </Sheet>
      <p className="muted report-caption" id="report-caption">Settimana per settimana: tocca una colonna per i dettagli</p>
      <div className="table-scroll">
        <table className="data-table report-table" aria-describedby="report-caption">
          <thead>
            <tr>
              <th>Parametro</th>
              {weekEnds.map(end => (
                <th key={end} className="n">
                  <button type="button" className="week-tab" aria-pressed={selected === end}
                    onClick={() => setSelected(end)}>
                    {end === currentEnd ? "Questa" : formatDay(end)}
                    {weeklyOf(end)?.status === "confirmed" ? " ✓" : ""}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {numericKeys.map(key => {
              const f = FIELD_BY_KEY[key];
              return (
                <tr key={key}>
                  <th scope="row">{f.label}{f.unit ? ` (${f.unit})` : ""}</th>
                  {weekEnds.map(end => {
                    const r = valueOf(end, key);
                    return (
                      <td key={end} className={`n${selected === end ? " sel" : ""}`}
                        title={r.origin === "override" ? `Corretto dall'atleta (calcolato ${formatNumber(r.computed, f)})` : r.count ? `Da ${r.count} rilevazioni` : ""}>
                        {formatNumber(r.value, f)}
                        {r.origin === "override" && <span aria-label="corretto dall'atleta"> *</span>}
                        {r.origin === "computed" && r.count > 0 && <span className="muted count"> /{r.count}</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="muted hint">/n = numero di rilevazioni usate · * = valore corretto dall'atleta · ✓ = confermato</p>
        <button type="button" className="btn ghost sm" onClick={() => setComparing(true)}>
          <ArrowLeftRight size={16} strokeWidth={1.5} aria-hidden="true" />Confronta due settimane
        </button>
      </div>
      <Sheet open={comparing} onClose={() => setComparing(false)} title="Confronta due settimane" wide>
        {comparing && <WeekCompare athleteId={athleteId} config={config} />}
      </Sheet>

      <div className="week-detail">
        <span className="eyebrow">{status}</span>
        <h3>Settimana dal {formatDay(weekDays(selected)[0])} al {formatDay(selected)}</h3>
        {/* Solo le note scritte (Nave 19/12: le righe vuote con «—» rendevano la scheda difficile da leggere). */}
        {textKeys.filter(key => String(sel?.answers?.[key] || "").trim()).map(key => (
          <p key={key} className="week-note"><strong>{FIELD_BY_KEY[key].label}</strong><span className="pre">{sel.answers[key]}</span></p>
        ))}
        {sel && !textKeys.some(key => String(sel?.answers?.[key] || "").trim()) && !sel.notes && <p className="muted" style={{ margin: 0 }}>Nessuna nota scritta nel resoconto.</p>}
        {sel?.notes && <p><strong>Note dell'atleta:</strong> {sel.notes}</p>}
        {/* Giorno per giorno (Nave 19/12): evacuazioni con i tipi di Bristol e tutte le note scritte nei giorni. */}
        {(() => {
          const dayKeys = [...new Set([...(config.morning || []), ...(config.evening || [])])].filter(k => FIELD_BY_KEY[k] && (FIELD_BY_KEY[k].type === "text" || FIELD_BY_KEY[k].type === "bristol"));
          const days = weekDays(selected).map(d => {
            const lines = dayKeys.map(k => {
              const c = dailyValue(byDay[d], k);
              if (!c) return null;
              if (FIELD_BY_KEY[k].type === "bristol") {
                const list = bristolList(c.v);
                return { k, label: "Evacuazioni", text: list.length ? list.map(t => `tipo ${t}${BRISTOL_TYPES[t] ? ` (${BRISTOL_TYPES[t].toLowerCase()})` : ""}`).join(", ") : "nessuna", warn: list.some(t => t <= 2 || t >= 6) };
              }
              return { k, label: FIELD_BY_KEY[k].label, notes: notesOf(c) };
            }).filter(Boolean);
            return { d, lines };
          }).filter(x => x.lines.length);
          if (!days.length) return null;
          return (
            <div className="day-diary">
              <span className="eyebrow">Giorno per giorno</span>
              {days.map(({ d, lines }) => (
                <section key={d} className="day-diary-day">
                  <h4>{formatDay(d)}</h4>
                  <dl>
                    {lines.map(l => (
                      <div key={l.k} className={l.warn ? "warn" : ""}>
                        <dt>{l.label}</dt>
                        <dd>{l.notes ? l.notes.map((n, i) => <span key={i} className="pre">{n.at ? <b className="num">{n.at}</b> : null}{n.text}</span>) : l.text}</dd>
                      </div>
                    ))}
                  </dl>
                </section>
              ))}
            </div>
          );
        })()}
        {/* Commento come post su un dato (Nave 13/12: non più in chat, dove si perde): resta qui sotto con il suo filo. */}
        {canReply && (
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

      {sel?.id ? (
        <WeekComments weeklyId={sel.id} athleteId={athleteId} fieldKeys={config.weekly.map(w => w.key)} pick={pick} />
      ) : (
        <p className="muted">Potrai commentare questa settimana quando l'atleta avrà iniziato il resoconto.</p>
      )}
    </div>
  );
}
