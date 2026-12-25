import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ChevronRight, Plus } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { CHECKIN_TIMES, DEFAULT_TRAINING_TIME, isWorkoutSupplement, mealsAt, mealTime, mealTimeKey, splitTimes, supplementTime, suppTimeKey, SUPP_MODE_KEY } from "../../lib/dayPlan.js";
import SupplementModePicker from "./SupplementModePicker.jsx";
import { dayTypeFor } from "../../lib/fiber/planDay.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { loadDayTimes, saveDayTimes } from "../nutrition/mealLogApi.js";
import { supabase } from "../../lib/supabase.js";
import Band from "../../ui/Band.jsx";
import { useBack } from "../../lib/backNav.js";
import { todayIso } from "../../lib/format.js";
import { isVariantKey, shiftIdFor, shiftsOf, variantLabelFor, variantsOf, whenText, withRotation, withVariant, withoutVariant } from "../../lib/dayVariants.js";
import VariantSheet from "./VariantSheet.jsx";
import { isAlone, ownsModule } from "../../lib/soloState.js";

// Lunedì di una settimana, n settimane prima o dopo quella di oggi.
const mondayIso = (iso, weeks = 0) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + weeks * 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// Fasce orarie dell'atleta: decidono l'ordine della giornata e cosa compare in "Adesso".
export default function DayTimes() {
  const goBack = useBack("/", true);
  const actor = useActor();
  const [rows, setRows] = useState(null);
  const [supps, setSupps] = useState([]);
  const [times, setTimes] = useState({});
  const [state, setState] = useState("");
  const [editing, setEditing] = useState(null); // null | "new" | variante
  const [params] = useSearchParams();
  const fromIntake = params.get("da") === "scheda";

  useEffect(() => {
    let active = true;
    const links = supabase.from("care_links").select("modules").eq("athlete_id", actor.id).eq("status", "active")
      .then(({ data }) => data || [], () => []);
    Promise.all([loadActivePlan(actor.id).catch(() => null), loadDayTimes(actor.id), links]).then(([plan, saved, cares]) => {
      // Senza il modulo allenamento (es. solo alimentazione) la fascia dell'allenamento non serve.
      const training = ownsModule("training") || (!cares.length && !isAlone()) || cares.some(c => (c.modules || []).includes("training"));
      if (!active) return;
      const meals = new Map();
      // Un orario per nome di pasto, nell'ordine della giornata di oggi e poi degli altri tipi di giorno.
      const today = plan ? dayTypeFor(plan.content) : null;
      const all = [...(today?.meals || []), ...(plan?.content.dayTypes || []).flatMap(d => d.meals)];
      for (const m of all) if (!/intra/i.test(m.name) && !meals.has(mealTimeKey(m))) meals.set(mealTimeKey(m), m);
      setRows([
        { key: "checkin:morning", label: "Check-in del mattino", def: CHECKIN_TIMES.morning },
        ...[...meals.values()].sort((a, b) => mealTime(a, {}).localeCompare(mealTime(b, {})))
          .map(m => ({ key: mealTimeKey(m), label: m.name, def: mealTime(m, saved) })),
        ...(training ? [{ key: "training", label: "Allenamento", sub: "Di solito. Per un giorno solo: Home › Sposta gli orari di oggi", def: DEFAULT_TRAINING_TIME }] : []),
        { key: "checkin:evening", label: "Check-out serale", def: CHECKIN_TIMES.evening },
        // Ora in cui va a dormire (dalla scheda): i promemoria del check-out arrivano prima di questa.
        { key: "pref:dormire", label: "A dormire", sub: "Il promemoria del check-out arriva prima", def: "23:00" },
      ]);
      // Integratori presi tutto insieme: l'orario viene dal piano ("dopo cena"), ma si può spostare (Nave 7/12).
      // Quelli divisi in più momenti si regolano da Nutrizione › Integrazione; quelli dell'allenamento stanno nella seduta.
      const mealTimes = mealsAt(today?.meals, saved).map(m => ({ name: m.name, time: mealTime(m, saved) }));
      const seen = new Set();
      setSupps((plan?.content.supplements || []).filter(x => x?.name && !isWorkoutSupplement(x) && !seen.has(x.name) && seen.add(x.name))
        .map(x => ({ key: suppTimeKey(x.name), label: x.name, sub: x.moment || "", def: supplementTime(x, mealTimes, saved.training || DEFAULT_TRAINING_TIME), split: Boolean(splitTimes(saved, x.name)) })));
      setTimes(saved);
    }).catch(() => active && setState("load-error"));
    return () => { active = false; };
  }, [actor.id]);

  const save = async () => {
    setState("saving");
    // Restano anche le dosi divise ("split:<nome>", elenco di orari): prima si perdevano salvando questa pagina.
    const ok = v => /^\d{2}:\d{2}$/.test(v);
    // Restano anche gli orari spostati solo per un giorno ("day:<data>"), come si segnano gli integratori
    // e il giorno da cui riparte un integratore a giorni alterni ("alt:<prodotto>").
    // E le varianti (sabato, turni, periodi), che si salvano anche da sole, e i pasti di domani decisi prima ("ahead:", 19/12).
    const clean = Object.fromEntries(Object.entries(times).filter(([k, v]) => ok(v) || (Array.isArray(v) && v.every(ok)) || isVariantKey(k)
      || ((k.startsWith("day:") || k.startsWith("ahead:")) && v && typeof v === "object") || k === SUPP_MODE_KEY
      || (k.startsWith("alt:") && /^\d{4}-\d{2}-\d{2}$/.test(v))));
    try { await saveDayTimes(actor.id, clean); goBack(); } catch { setState("error"); }
  };

  // Le varianti si salvano subito, ripartendo dagli orari salvati: gli orari di sempre non ancora salvati restano qui.
  const today = todayIso();
  const variants = variantsOf(times);
  const shifts = variants.filter(v => v.kind === "shift");
  const rotation = shiftsOf(times);
  const writeVariants = async change => {
    const next = change(await loadDayTimes(actor.id));
    await saveDayTimes(actor.id, next);
    setTimes(t => {
      const out = { ...t };
      for (const k of ["varianti", "turni"]) { if (next[k] === undefined) delete out[k]; else out[k] = next[k]; }
      return out;
    });
  };
  const baseTimes = Object.fromEntries(Object.entries(times).filter(([k]) => !isVariantKey(k) && !k.startsWith("day:")));
  const variantRows = rows ? [...rows, ...supps.filter(r => !r.split)] : [];
  // Rotazione: settimana per settimana, con "questa settimana è la n".
  const cycle = rotation.cycle.length ? rotation.cycle : shifts.length ? [null] : [];
  const weekNow = rotation.start && cycle.length
    ? ((Math.round((Date.parse(mondayIso(today)) - Date.parse(mondayIso(rotation.start))) / (7 * 864e5)) % cycle.length) + cycle.length) % cycle.length : 0;
  const setRotation = (nextCycle, nowIndex = weekNow) => writeVariants(t => withRotation(t, { cycle: nextCycle, start: mondayIso(today, -nowIndex) }))
    .catch(() => setState("error"));
  const todayLabel = variantLabelFor(times, today);
  const todayShift = shifts.find(v => v.id === shiftIdFor(times, today));

  return (
    <section className="hf-page hf-flow">
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title="Orari della giornata"
        sub="Servono a mettere in ordine la tua giornata e a proporti la cosa giusta al momento giusto. Puoi sempre aprire qualunque attività quando vuoi." />
      {fromIntake && (
        <div className="notice" role="status">Scheda mandata. Controlla qui i tuoi orari di sempre e, se hai giorni diversi o lavori a turni, aggiungili sotto in «Orari diversi».</div>
      )}
      {!rows ? <p className="muted">Caricamento…</p> : (
        <ul className="lines">
          {rows.map(r => (
            <li key={r.key}>
              <label htmlFor={r.key} style={{ flex: 1, display: "grid", gap: 2 }}>{r.label}{r.sub && <small className="muted">{r.sub}</small>}</label>
              <input id={r.key} type="time" className="input num" style={{ width: "9.5rem" }} disabled={actor.assisting}
                value={times[r.key] || r.def} onChange={e => { setTimes({ ...times, [r.key]: e.target.value }); setState(""); }} />
            </li>
          ))}
        </ul>
      )}
      {rows && supps.length > 0 && (
        <>
          <h3 className="ios-header">Integratori</h3>
          <SupplementModePicker times={times} disabled={actor.assisting}
            onChange={auto => { const t = { ...times }; if (auto) t[SUPP_MODE_KEY] = "auto"; else delete t[SUPP_MODE_KEY]; setTimes(t); setState(""); }} />
          <ul className="lines">
            {supps.map(r => (
              <li key={r.key}>
                <label htmlFor={r.key} style={{ flex: 1, display: "grid", gap: 2 }}>{r.label}
                  {(r.split || r.sub) && <small className="muted">{r.split ? "Diviso in più momenti: gli orari sono in Nutrizione › Integrazione" : r.sub}</small>}</label>
                {!r.split && (
                  <input id={r.key} type="time" className="input num" style={{ width: "9.5rem" }} disabled={actor.assisting}
                    value={times[r.key] || r.def} onChange={e => { setTimes({ ...times, [r.key]: e.target.value }); setState(""); }} />
                )}
              </li>
            ))}
          </ul>
        </>
      )}
      {rows && (
        <>
          <h3 className="ios-header">Orari diversi</h3>
          <p className="muted hint" style={{ margin: 0 }}>
            Per i giorni con un altro ritmo: il sabato con l'allenamento al mattino, il weekend, i turni di lavoro, le ferie.
            Cambi solo gli orari che servono; si salvano subito.{todayLabel ? ` Oggi valgono «${todayLabel}».` : ""}
          </p>
          <ul className="ios-group variant-list">
            {variants.map(v => (
              <li key={v.id}>
                <button type="button" className="ios-row variant-row" onClick={() => setEditing(v)}>
                  <span className="ios-label"><strong>{v.name}</strong>
                    <small>{whenText(v)} · {Object.keys(v.times).length === 1 ? "1 orario diverso" : `${Object.keys(v.times).length} orari diversi`}</small></span>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </li>
            ))}
            {!actor.assisting && (
              <li>
                <button type="button" className="ios-row variant-row add" onClick={() => setEditing("new")}>
                  <Plus size={18} aria-hidden="true" /><span className="ios-label"><strong>Aggiungi orari diversi</strong></span>
                </button>
              </li>
            )}
            {actor.assisting && !variants.length && <li className="ios-row muted">Nessuna variante: ogni giorno valgono gli orari di sempre.</li>}
          </ul>

          {shifts.length > 0 && (
            <>
              <h3 className="ios-header">Rotazione dei turni</h3>
              <p className="muted hint" style={{ margin: 0 }}>
                Una settimana per riga, poi ricomincia. Se una settimana va diversamente, il turno del giorno si cambia da Home › Sposta gli orari di oggi.
                {todayShift ? ` Oggi: ${todayShift.name}.` : ""}
              </p>
              <ol className="ios-group rotation-list">
                {cycle.map((id, i) => (
                  <li key={i} className="ios-row move-row">
                    <span className="ios-label"><strong>Settimana {i + 1}</strong>{i === weekNow && <small>Questa settimana</small>}</span>
                    <select className="input rotation-pick" aria-label={`Turno della settimana ${i + 1}`} value={id || ""} disabled={actor.assisting}
                      onChange={e => setRotation(cycle.map((x, k) => (k === i ? e.target.value || null : x)))}>
                      <option value="">Nessun turno</option>
                      {shifts.map(v => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                    {!actor.assisting && i !== weekNow && (
                      <button type="button" className="btn link" onClick={() => setRotation(cycle, i)}>È questa</button>
                    )}
                  </li>
                ))}
              </ol>
              {!actor.assisting && (
                <div className="variant-quick">
                  {cycle.length < 6 && <button type="button" className="btn link" onClick={() => setRotation([...cycle, null])}>Aggiungi una settimana</button>}
                  {cycle.length > 1 && <button type="button" className="btn link" onClick={() => setRotation(cycle.slice(0, -1), Math.min(weekNow, cycle.length - 2))}>Togli l'ultima</button>}
                </div>
              )}
            </>
          )}
        </>
      )}
      <VariantSheet open={editing !== null} onClose={() => setEditing(null)} variant={editing === "new" ? null : editing}
        rows={variantRows} base={baseTimes} readOnly={actor.assisting}
        onSave={v => writeVariants(t => withVariant(t, v))} onDelete={id => writeVariants(t => withoutVariant(t, id))} />
      {state === "saved" && <div className="notice success" role="status">Orari salvati.</div>}
      {state === "error" && <div className="notice error" role="alert">Non sono riuscito a salvare. Riprova.</div>}
      {/* Salva sempre a portata di pollice, sopra la barra (Nave 11/12). */}
      {!actor.assisting && (
        <div className="sticky-actions">
          <button type="button" className="btn lg block" onClick={save} disabled={state === "saving"}>
            {state === "saving" ? "Salvo…" : "Salva gli orari"}
          </button>
        </div>
      )}
      {state === "load-error" && <div className="notice error" role="alert">Non riesco a leggere i tuoi orari. Controlla la connessione e riapri la pagina.</div>}
    </section>
  );
}
