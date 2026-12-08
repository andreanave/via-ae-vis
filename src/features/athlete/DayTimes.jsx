import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useActor } from "../../lib/assist.jsx";
import { CHECKIN_TIMES, DEFAULT_TRAINING_TIME, isWorkoutSupplement, mealTime, mealTimeKey, splitTimes, supplementTime, suppTimeKey, SUPP_MODE_KEY } from "../../lib/dayPlan.js";
import SupplementModePicker from "./SupplementModePicker.jsx";
import { dayTypeFor } from "../../lib/fiber/planDay.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { loadDayTimes, saveDayTimes } from "../nutrition/mealLogApi.js";
import { supabase } from "../../lib/supabase.js";
import Band from "../../ui/Band.jsx";

// Fasce orarie dell'atleta: decidono l'ordine della giornata e cosa compare in "Adesso".
export default function DayTimes() {
  const navigate = useNavigate();
  const actor = useActor();
  const [rows, setRows] = useState(null);
  const [supps, setSupps] = useState([]);
  const [times, setTimes] = useState({});
  const [state, setState] = useState("");

  useEffect(() => {
    let active = true;
    const links = supabase.from("care_links").select("modules").eq("athlete_id", actor.id).eq("status", "active")
      .then(({ data }) => data || [], () => []);
    Promise.all([loadActivePlan(actor.id).catch(() => null), loadDayTimes(actor.id), links]).then(([plan, saved, cares]) => {
      // Senza il modulo allenamento (es. solo alimentazione) la fascia dell'allenamento non serve.
      const training = !cares.length || cares.some(c => (c.modules || []).includes("training"));
      if (!active) return;
      const meals = new Map();
      // Un orario per nome di pasto, nell'ordine della giornata di oggi e poi degli altri tipi di giorno.
      const today = plan ? dayTypeFor(plan.content) : null;
      const all = [...(today?.meals || []), ...(plan?.content.dayTypes || []).flatMap(d => d.meals)];
      for (const m of all) if (!/intra/i.test(m.name) && !meals.has(mealTimeKey(m))) meals.set(mealTimeKey(m), m);
      setRows([
        { key: "checkin:morning", label: "Check-in del mattino", def: CHECKIN_TIMES.morning },
        ...[...meals.values()].sort((a, b) => mealTime(a, {}).localeCompare(mealTime(b, {})))
          .map(m => ({ key: mealTimeKey(m), label: m.name, def: mealTime(m, {}) })),
        ...(training ? [{ key: "training", label: "Allenamento", sub: "Di solito. Per un giorno solo: Home › Sposta gli orari di oggi", def: DEFAULT_TRAINING_TIME }] : []),
        { key: "checkin:evening", label: "Check-out serale", def: CHECKIN_TIMES.evening },
      ]);
      // Integratori presi tutto insieme: l'orario viene dal piano ("dopo cena"), ma si può spostare (Nave 7/12).
      // Quelli divisi in più momenti si regolano da Nutrizione › Integrazione; quelli dell'allenamento stanno nella seduta.
      const mealTimes = (today?.meals || []).map(m => ({ name: m.name, time: mealTime(m, saved) }));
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
    const clean = Object.fromEntries(Object.entries(times).filter(([k, v]) => ok(v) || (Array.isArray(v) && v.every(ok))
      || (k.startsWith("day:") && v && typeof v === "object") || k === SUPP_MODE_KEY
      || (k.startsWith("alt:") && /^\d{4}-\d{2}-\d{2}$/.test(v))));
    try { await saveDayTimes(actor.id, clean); navigate("/"); } catch { setState("error"); }
  };

  return (
    <section className="hf-page hf-flow">
      <Band back={{ to: "/", label: "Report" }} eyebrow="Impostazioni" title="Orari della giornata"
        sub="Servono a mettere in ordine la tua giornata e a proporti la cosa giusta al momento giusto. Puoi sempre aprire qualunque attività quando vuoi." />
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
      {!actor.assisting && (
        <button type="button" className="btn lg block" onClick={save} disabled={state === "saving"}>
          {state === "saving" ? "Salvo…" : "Salva gli orari"}
        </button>
      )}
      {state === "saved" && <div className="notice success" role="status">Orari salvati.</div>}
      {state === "error" && <div className="notice error" role="alert">Non sono riuscito a salvare. Riprova.</div>}
      {state === "load-error" && <div className="notice error" role="alert">Non riesco a leggere i tuoi orari. Controlla la connessione e riapri la pagina.</div>}
    </section>
  );
}
