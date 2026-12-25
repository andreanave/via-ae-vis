import { scrollToY } from "../../lib/scroller.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Check, ChevronRight, Pencil, X } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { FIELD_BY_KEY, GROUP_LABELS } from "../../lib/checkinFields.js";
import { shortValue } from "../../lib/dayReport.js";
import { aggregateField, choiceCounts, choiceText, formatNumber, groupEntries, missingRequired, resolveWeeklyValue, weekDays, weekEndFor } from "../../lib/checkinMath.js";
import { formatDay, todayIso } from "../../lib/format.js";
import FieldInput, { parseNumber } from "./FieldInput.jsx";
import { loadDueWeekly, loadEntries, loadSettings, loadWeekly } from "./checkinApi.js";
import WeekComments from "./WeekComments.jsx";
import { isAlone, ownsModule } from "../../lib/soloState.js";

// Resoconto settimanale: propone i valori dai giorni registrati, l'atleta controlla, corregge e conferma.
export default function WeeklyCheckin() {
  const actor = useActor();
  const [params] = useSearchParams();
  const [config, setConfig] = useState(undefined);
  const [weekEnd, setWeekEnd] = useState(null);
  const [entries, setEntries] = useState([]);
  const [weekly, setWeekly] = useState(null);
  const [overrides, setOverrides] = useState({}); // testo digitato per le correzioni
  const [editing, setEditing] = useState({});
  const [answers, setAnswers] = useState({});
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState({ day_notes: true }) // il diario della settimana si vede già aperto (Nave 13/12);
  const [missing, setMissing] = useState([]);
  const [saveState, setSaveState] = useState("idle");
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const timer = useRef(null);
  const fieldRefs = useRef({});

  useEffect(() => {
    let active = true;
    (async () => {
      const cfg = await loadSettings(actor.id);
      if (!active) return;
      if (!cfg) { setConfig(null); return; }
      // Senza settimana indicata: quella da inviare adesso (anche la scorsa, se non è ancora inviata), altrimenti la corrente.
      const due = params.get("settimana") ? null : await loadDueWeekly(actor.id, cfg).catch(() => null);
      const end = params.get("settimana") || (due?.show ? due.end : weekEndFor(todayIso(), cfg.weekday));
      const days = weekDays(end);
      const [rows, w] = await Promise.all([loadEntries(actor.id, days[0], days[6]), loadWeekly(actor.id, end)]);
      if (!active) return;
      setConfig(cfg); setWeekEnd(end); setEntries(rows); setWeekly(w);
      setOverrides(Object.fromEntries(Object.entries(w?.overrides || {}).map(([k, c]) => [k, String(c.v ?? "")])));
      setEditing(Object.fromEntries(Object.keys(w?.overrides || {}).map(k => [k, true])));
      setAnswers(w?.answers || {});
      setNotes(w?.notes || "");
    })();
    return () => { active = false; clearTimeout(timer.current); };
  }, [actor.id, params]);

  const days = weekEnd ? weekDays(weekEnd) : [];
  const byDay = useMemo(() => groupEntries(entries), [entries]);
  const confirmed = weekly?.status === "confirmed";
  const readOnly = actor.assisting || confirmed;

  const parsedOverrides = () => {
    const out = {};
    for (const [key, text] of Object.entries(overrides)) {
      if (!editing[key]) continue;
      const v = parseNumber(text);
      if (v !== "" && !Number.isNaN(v)) out[key] = { v };
    }
    return out;
  };

  const resolved = useMemo(() => {
    if (!config) return {};
    const po = {};
    for (const [key, text] of Object.entries(overrides)) {
      if (!editing[key]) continue;
      const v = parseNumber(text);
      if (v !== "" && !Number.isNaN(v)) po[key] = { v };
    }
    return Object.fromEntries(config.weekly.map(w => {
      const agg = aggregateField(w.key, days, byDay);
      return [w.key, { ...resolveWeeklyValue(agg, po[w.key]), aggregate: agg, choices: choiceText(choiceCounts(w.key, days, byDay)) }];
    }));
  }, [config, overrides, editing, byDay, weekEnd]);

  // A passi, come nel design: prima i numeri raccolti dai giorni, poi le sensazioni, infine note e invio.
  const steps = useMemo(() => {
    if (!config) return [];
    const of = test => config.weekly.filter(w => test(FIELD_BY_KEY[w.key])).map(w => w.key);
    return [
      { title: "Numeri della settimana", keys: of(f => f.type === "number") },
      { title: "Come ti sei sentito", keys: of(f => f.type === "scale" || f.type === "bristol") },
      { title: "Commenti e note", keys: of(f => f.type !== "number" && f.type !== "scale" && f.type !== "bristol"), notes: true },
      // Riepilogo prima dell'invio (Nave 21/12): tutte le voci divise per argomento, ognuna si corregge con un tocco.
      { title: "Riepilogo", keys: [], final: true },
    ].filter(x => x.keys.length || x.final || x.notes);
  }, [config]);
  const goTo = i => { setStep(i); setError(""); scrollToY(0); };
  const next = () => {
    const miss = missingRequired(config.weekly.filter(w => steps[step].keys.includes(w.key)), resolved, answers);
    setMissing(miss);
    if (miss.length) {
      setError(`Manca ${miss.length === 1 ? "un campo obbligatorio" : `${miss.length} campi obbligatori`}: ${miss.map(k => FIELD_BY_KEY[k].label).join(", ")}.`);
      fieldRefs.current[miss[0]]?.querySelector("input, textarea, button")?.focus();
      return;
    }
    goTo(step + 1);
  };

  const payload = status => {
    const base = {
      athlete_id: actor.id, week_end: weekEnd, overrides: parsedOverrides(), answers, notes,
      status, updated_at: new Date().toISOString(),
    };
    if (status === "confirmed") {
      base.confirmed_at = new Date().toISOString();
      base.snapshot = Object.fromEntries(Object.entries(resolved).map(([k, r]) => [k, { value: r.value, origin: r.origin, computed: r.computed, count: r.count }]));
    }
    return base;
  };

  const saveDraft = async () => {
    if (readOnly || !weekEnd) return;
    setSaveState("saving");
    const { data, error: err } = await supabase.from("weekly_checkins")
      .upsert(payload("draft"), { onConflict: "athlete_id,week_end" }).select("*").single();
    if (err) { setSaveState("error"); return; }
    setWeekly(data); setSaveState("saved");
  };
  const scheduleSave = () => { clearTimeout(timer.current); timer.current = setTimeout(saveDraft, 1000); };
  useEffect(() => { if (config && weekEnd && saveState === "dirty") scheduleSave(); }, [overrides, answers, notes, editing]);
  const dirty = () => setSaveState("dirty");

  const confirm = async event => {
    event.preventDefault();
    // «Vai» sulla tastiera a metà dei passi va avanti, non invia: si invia solo dal riepilogo.
    if (!steps[step]?.final) { next(); return; }
    const miss = missingRequired(config.weekly, resolved, answers);
    setMissing(miss);
    if (miss.length) {
      setError(`Manca ${miss.length === 1 ? "un campo obbligatorio" : `${miss.length} campi obbligatori`}: ${miss.map(k => FIELD_BY_KEY[k].label).join(", ")}.`);
      const at = steps.findIndex(x => x.keys.includes(miss[0]));
      if (at >= 0 && at !== step) { setStep(at); return; }
      const first = fieldRefs.current[miss[0]];
      first?.scrollIntoView({ behavior: "smooth", block: "center" });
      first?.querySelector("input, textarea, button")?.focus({ preventScroll: true });
      return;
    }
    clearTimeout(timer.current);
    setError("");
    const { data, error: err } = await supabase.from("weekly_checkins")
      .upsert(payload("confirmed"), { onConflict: "athlete_id,week_end" }).select("*").single();
    if (err) { setError("Non riesco a inviare il resoconto. Riprova."); return; }
    setWeekly(data);
    scrollToY(0, "smooth");
  };

  if (config === undefined) return <p className="muted">Caricamento…</p>;
  if (config === null || config.weekly.length === 0) {
    return <div className="notice">{ownsModule("checkin") ? <>Non hai ancora scelto le voci del check-in settimanale. <Link to="/report/domande">Sceglile adesso</Link></> : "Il tuo coach non ha ancora impostato il check-in settimanale."}</div>;
  }

  // Nel settimanale la Bristol è la media della settimana: un numero da 1 a 7.
  const BRISTOL_WEEKLY = { ...FIELD_BY_KEY.bristol, type: "number", step: 0.1 };
  const describe = (key, r) => {
    const field = FIELD_BY_KEY[key];
    const agg = r.aggregate;
    if (field.type === "text" || field.type === "choice" || field.agg === "none") return null;
    if (agg.count === 0) return key === "weight" ? "Nessuna pesata nei giorni: scrivi qui il tuo peso." : "Nessun dato registrato nei giorni: scrivi qui il valore della settimana.";
    return `${countText(field, agg.count)}: ${formatNumber(agg.value, field)}${field.unit ? ` ${field.unit}` : ""}`;
  };
  // «Media di 4 pesate», «Una sola pesata» (Nave 13/12: con un valore solo non è una media).
  function countText(field, count) {
    const noun = field.countLabel || "giorni";
    const one = { pesate: "pesata", giorni: "giorno", evacuazioni: "evacuazione" }[noun] || noun;
    if (field.agg === "sum") return `Totale di ${count} ${count === 1 ? one : noun}`;
    if (count === 1) return one === "giorno" ? "Un giorno solo" : `Una sola ${one}`;
    return `Media di ${count} ${noun}`;
  }

  const renderField = w => {
        const field = FIELD_BY_KEY[w.key];
        const r = resolved[w.key];
        const id = `w-${w.key}`;
        const isMissing = missing.includes(w.key);
        const summary = describe(w.key, r);
        const isText = field.type === "text" || field.type === "choice";
        const showInput = isText || editing[w.key] || r.aggregate.count === 0 || !CALC.includes(field.agg);
        // Scelte già date nei giorni: si mostra quante volte, senza richiederle per la settimana.
        const counted = field.type === "choice" && r.aggregate.count > 0;
        const shownValue = !isText && !showInput && r.value != null;
        return (
          <div key={w.key} ref={el => { fieldRefs.current[w.key] = el; }}
            className={`qfield field wk-field${isMissing ? " invalid" : ""}`}>
            <div className="sum-head">
              <div>
                <label id={`${id}-label`} htmlFor={id}>{field.label}{w.required ? " *" : <span className="opt-tag"> · facoltativo</span>}</label>
                {summary && !shownValue && <span className="muted hint">{summary}</span>}
                {summary && shownValue && <span className="muted hint">{countText(field, r.aggregate.count)}</span>}
              </div>
              {shownValue && (
                <span className="num sum-value">{formatNumber(r.value, field)}{field.unit && field.format !== "duration" ? <small> {field.unit}</small> : field.type === "scale" ? <small> / {field.max}</small> : null}</span>
              )}
            </div>
            {r.origin === "override" && r.computed !== null && (
              <span className="muted hint">
                Nel resoconto: {formatNumber(r.value, field)} {field.unit || ""} (corretto da te; calcolato {formatNumber(r.computed, field)})
              </span>
            )}

            {counted ? <p className="wk-counts">{r.choices}</p> : isText ? (
              <FieldInput field={field} id={id} value={answers[w.key] ?? ""} readOnly={readOnly}
                invalid={isMissing} describedBy={isMissing ? `${id}-err` : undefined}
                onChange={v => { setAnswers({ ...answers, [w.key]: v }); dirty(); }} />
            ) : showInput ? (
              <FieldInput field={field.type === "bristol" ? BRISTOL_WEEKLY : field} id={id} readOnly={readOnly}
                value={field.type === "number" || field.type === "bristol" ? overrides[w.key] ?? "" : parseNumber(overrides[w.key] ?? "")}
                invalid={isMissing} describedBy={isMissing ? `${id}-err` : undefined}
                onChange={v => { setOverrides({ ...overrides, [w.key]: String(v) }); setEditing({ ...editing, [w.key]: true }); dirty(); }} />
            ) : null}

            <div className="wk-field-actions">
            {!readOnly && !isText && r.aggregate.count > 0 && CALC.includes(field.agg) && (
              <button type="button" className="btn link"
                onClick={() => {
                  if (editing[w.key]) { const o = { ...overrides }; delete o[w.key]; setOverrides(o); setEditing({ ...editing, [w.key]: false }); }
                  else { setOverrides({ ...overrides, [w.key]: String(r.aggregate.value) }); setEditing({ ...editing, [w.key]: true }); }
                  dirty();
                }}>
                {editing[w.key] ? "Usa il valore calcolato" : "Correggi il valore"}
              </button>
            )}

            {r.aggregate.count > 0 && w.key !== "workouts_done" && (
              <button type="button" className="btn link" aria-expanded={Boolean(open[w.key])}
                onClick={() => setOpen({ ...open, [w.key]: !open[w.key] })}>
                {open[w.key] ? "Nascondi i giorni" : "Vedi i giorni"}
              </button>
            )}
            </div>

            {/* Sedute fatte (Nave 21/12): quali, giorno per giorno, invece dei numeri accanto ai giorni. */}
            {w.key === "workouts_done" && <SessionList sources={r.aggregate.sources} />}

            {r.aggregate.count > 0 && w.key !== "workouts_done" && (
              <>
                {open[w.key] && (
                  <ul className="lines days">
                    {days.map(d => {
                      const s = r.aggregate.sources.find(x => x.day === d);
                      return (
                        <li key={d}>
                          <span style={{ flex: 1 }}>{formatDay(d)}</span>
                          <span className="num">{s ? `${field.type === "text" ? s.value : formatNumber(s.value, field)}${s.source === "health" ? " · Salute" : ""}${s.edited ? " · modificato" : ""}` : "—"}</span>
                          {!readOnly && d <= todayIso() && (
                            <Link to={`/report?giorno=${d}`}>
                              {s ? "Modifica" : "Completa"}
                            </Link>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </>
            )}
            {isMissing && <span id={`${id}-err`} className="error">Questo campo è obbligatorio.</span>}
          </div>
        );
        };

  return (
    <div className="form-page" style={{ gap: "2.5rem" }}>
    <form onSubmit={confirm} noValidate className="form-page hf-form" style={{ maxWidth: "none" }}>
      <div className="wizard-head hf-band">
        <div className="wizard-top">
          <Link to="/" className="round-btn" aria-label="Chiudi, la bozza resta salvata"><X size={20} strokeWidth={1.5} aria-hidden="true" /></Link>
          {!readOnly && <span className="num muted">{step + 1} / {steps.length}</span>}
        </div>
        {!readOnly && <div className="progress thin" aria-hidden="true"><span style={{ "--value": `${Math.round(((step + 1) / steps.length) * 100)}%` }} /></div>}
        <div className="page-head">
          <span className="eyebrow">
            {formatDay(days[0])} – {formatDay(days[6])}
            {confirmed ? " · Inviato" : saveState === "saving" ? " · Salvataggio…" : saveState === "saved" || weekly?.status === "draft" ? " · Bozza salvata" : ""}
          </span>
          <h1>{readOnly ? "Check-in settimanale" : steps[step]?.title}</h1>
        </div>
      </div>
      {confirmed && <div className="notice" role="status">{isAlone() ? "Settimana chiusa: la ritrovi qui e nell'Andamento." : "Resoconto inviato. Il tuo coach lo vede già."}</div>}
      {!confirmed && step === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          Sono le medie dei giorni che hai registrato: controllale e vai avanti. Le voci con * sono obbligatorie.
        </p>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}

      {!readOnly && (() => {
        // Voci divise per argomento (Sonno, Corpo, Allenamento…), ognuna nel suo riquadro.
        const list = config.weekly.filter(w => steps[step]?.keys.includes(w.key));
        const groups = [];
        for (const w of list) {
          const g = FIELD_BY_KEY[w.key]?.group || "custom";
          let cur = groups.find(x => x.g === g);
          if (!cur) groups.push(cur = { g, items: [] });
          cur.items.push(w);
        }
        return groups.map(({ g, items }) => (
          <section key={g} className="wk-group" aria-label={GROUP_LABELS[g] || "Altre voci"}>
            {groups.length > 1 && <h2 className="wk-group-title">{GROUP_LABELS[g] || "Altre voci"}</h2>}
            {items.map(w => renderField(w))}
          </section>
        ));
      })()}

      {(readOnly || steps[step]?.final) && (
        <WeekSummary config={config} resolved={resolved} answers={answers} notes={notes} days={days}
          onEdit={readOnly ? null : key => { const at = steps.findIndex(x => (key === "__notes" ? x.notes : x.keys.includes(key))); if (at >= 0) goTo(at); }} />
      )}

      {!readOnly && steps[step]?.notes && <div className="qfield field">
        <label htmlFor="w-notes">{isAlone() ? "Note della settimana" : "Note per il coach"} <span className="muted" style={{ fontWeight: 400 }}>· facoltative</span></label>
        <textarea id="w-notes" className="input" rows={4} readOnly={readOnly} style={{ width: "100%" }}
          value={notes} onChange={e => { setNotes(e.target.value); dirty(); }} />
      </div>}

      {!readOnly && (
        <div className="wizard-foot">
          {step > 0 && <button className="btn secondary lg" type="button" onClick={() => goTo(step - 1)}>Indietro</button>}
          {/* Le chiavi diverse servono: con lo stesso bottone riusato, il tocco su «Continua» diventava anche l'invio. */}
          {steps[step]?.final
            ? <button key="invia" className="btn lg" type="submit">Conferma e invia</button>
            : <button key="avanti" className="btn lg" type="button" onClick={next}>Continua</button>}
        </div>
      )}
    </form>
    {weekEnd && <WeekComments weekEnd={weekEnd} athleteId={actor.id} />}
    </div>
  );
}

// Voci con un valore della settimana calcolato dai giorni.
const CALC = ["avg", "sum", "clock"];
const dayShort = iso => new Date(`${iso}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric" });

// Sedute della settimana per nome, giorno per giorno.
function SessionList({ sources = [] }) {
  const rows = sources.flatMap(s => (s.names?.length ? s.names : Array.from({ length: Number(s.value) || 0 }, () => "Seduta")).map((n, i) => ({ day: s.day, name: n, i })));
  if (!rows.length) return null;
  return (
    <ul className="wk-sessions" aria-label="Sedute fatte">
      {rows.map(r => (
        <li key={`${r.day}-${r.i}`}><span className="wk-sess-day">{dayShort(r.day)}</span><span className="wk-sess-name">{r.name}</span><Check size={16} strokeWidth={2.5} aria-hidden="true" /></li>
      ))}
    </ul>
  );
}

// Riepilogo del settimanale (Nave 21/12): voci divise per argomento, valore a destra, «Modifica» per tornare al passo.
function WeekSummary({ config, resolved, answers, notes, onEdit }) {
  const groups = [];
  for (const w of config.weekly) {
    const g = FIELD_BY_KEY[w.key]?.group || "custom";
    let cur = groups.find(x => x.g === g);
    if (!cur) groups.push(cur = { g, items: [] });
    cur.items.push(w);
  }
  const valueOf = w => {
    const field = FIELD_BY_KEY[w.key];
    if (field.type === "text" || field.type === "choice" || field.agg === "none") {
      const v = answers[w.key];
      if (field.type === "choice" && resolved[w.key]?.choices) return resolved[w.key].choices;
      if (v === undefined || v === null || String(v).trim() === "") return null;
      return field.type === "choice" ? field.options?.[v] || String(v) : String(v);
    }
    const r = resolved[w.key];
    if (r?.value === null || r?.value === undefined) return null;
    if (field.type === "bristol") return `media ${formatNumber(r.value, { ...field, step: 0.1 })}`;
    return shortValue(field, { v: r.value }, formatNumber);
  };
  return (
    <div className="wk-summary">
      {groups.map(({ g, items }) => (
        <section key={g} className="wk-sum-group" aria-labelledby={`wk-sum-${g}`}>
          <div className="wk-sum-head">
            <h2 id={`wk-sum-${g}`}>{GROUP_LABELS[g] || "Altre voci"}</h2>
            {onEdit && (
              <button type="button" className="btn ghost sm" onClick={() => onEdit(items[0].key)} aria-label={`Modifica ${GROUP_LABELS[g] || "altre voci"}`}>
                <Pencil size={14} strokeWidth={2} aria-hidden="true" />Modifica
              </button>
            )}
          </div>
          <ul className="ios-group wk-sum-list">
            {items.map(w => {
              const field = FIELD_BY_KEY[w.key];
              const v = valueOf(w);
              const long = v && (field.type === "text" || v.length > 24);
              const r = resolved[w.key];
              return (
                <li key={w.key} className={`wk-sum-row${long ? " long" : ""}${v ? "" : " empty"}`}>
                  <button type="button" className="wk-sum-btn" disabled={!onEdit} onClick={() => onEdit?.(w.key)}>
                    <span className="wk-sum-label">{field.label}{r?.origin === "override" && <small>corretto da te</small>}</span>
                    <span className="wk-sum-value num">{v || (w.required ? "Manca" : "—")}</span>
                    {w.key === "workouts_done" && r?.aggregate?.sources?.length > 0 && <SessionList sources={r.aggregate.sources} />}
                    {onEdit && <ChevronRight size={16} strokeWidth={2} aria-hidden="true" className="ios-chev" />}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      <section className="wk-sum-group" aria-labelledby="wk-sum-notes">
        <div className="wk-sum-head">
          <h2 id="wk-sum-notes">{isAlone() ? "Note della settimana" : "Note per il coach"}</h2>
          {onEdit && <button type="button" className="btn ghost sm" onClick={() => onEdit("__notes")}><Pencil size={14} strokeWidth={2} aria-hidden="true" />Modifica</button>}
        </div>
        <p className={`wk-sum-notes${notes?.trim() ? "" : " muted"}`}>{notes?.trim() || "Nessuna nota."}</p>
      </section>
    </div>
  );
}
