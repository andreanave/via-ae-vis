import { useState } from "react";
import { Check } from "lucide-react";
import { UNIT_CHOICES, toNumber, unitOf } from "../../lib/diet/dietFood.js";
import { dropFood, fixFood, listDoubts, placeLine, setWeek } from "../../lib/diet/dietPlan.js";
import { dayShortLabel } from "../../lib/fiber/planDay.js";

const WEEK = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const SHOWN = 5;
const FREE = "libero";
const dayName = d => dayShortLabel(d) || `Giorno ${d.key}`;

// Punti dubbi di una dieta letta da un file (Nave 24/12: «se qualcosa dubbio può chiedere conferma dei campi»).
// Ogni scheda mostra cosa c'era scritto e i campi letti: si conferma, si corregge o si toglie. onChange riceve il piano nuovo.
export default function DietDoubts({ content, onChange }) {
  const [all, setAll] = useState(false);
  const doubts = listDoubts(content);
  if (!doubts.length) return null;
  const many = content.dayTypes.length > 1;
  const shown = all ? doubts : doubts.slice(0, SHOWN);
  return (
    <section className="diet-doubts" aria-label="Punti da confermare">
      <header>
        <h3>{doubts.length === 1 ? "1 punto da confermare" : `${doubts.length} punti da confermare`}</h3>
        <p className="muted">Confronta con l'originale. Il piano si può attivare quando sono tutti a posto.</p>
      </header>
      <ul>
        {shown.map(d => (
          <li key={d.kind === "food" ? `${d.id}|${d.component.name}|${d.component.doubt.seen}` : d.id}>
            {d.kind === "food" ? <FoodDoubt doubt={d} many={many} onFix={v => onChange(fixFood(content, d.component, v))} onDrop={() => onChange(dropFood(content, d.component))} />
              : d.kind === "line" ? <LineDoubt line={d.line} days={content.dayTypes} onPlace={to => onChange(placeLine(content, d.line.id, to))} />
                : <WeekDoubt content={content} onSet={p => onChange(setWeek(content, p))} />}
          </li>
        ))}
      </ul>
      {doubts.length > SHOWN && !all && <button type="button" className="btn link" onClick={() => setAll(true)}>Mostra gli altri {doubts.length - SHOWN}</button>}
    </section>
  );
}

function FoodDoubt({ doubt, many, onFix, onDrop }) {
  const c = doubt.component;
  const [name, setName] = useState(c.name);
  const [qty, setQty] = useState(c.qty === null || c.qty === undefined ? "" : String(c.qty).replace(".", ","));
  const [unit, setUnit] = useState(c.free ? FREE : c.unit || "g");
  const n = toNumber(qty);
  const free = unit === FREE;
  const ok = name.trim().length > 1 && (free || n > 0);
  const units = unit && !free && !UNIT_CHOICES.includes(unit) ? [unitOf(unit) || unit, ...UNIT_CHOICES] : UNIT_CHOICES;
  const where = [many && dayName(doubt.day), doubt.meal, doubt.alternative && "alternativa"].filter(Boolean).join(" · ");
  return (
    <form className="diet-doubt" onSubmit={e => { e.preventDefault(); if (ok) onFix({ name, qty: free ? null : n, unit: free ? null : unit, free }); }}>
      <p className="diet-where">{where}{doubt.places.length > 1 ? ` e altri ${doubt.places.length - 1}` : ""}</p>
      <p className="diet-why">{c.doubt.why}</p>
      <p className="diet-seen">C'è scritto: <q>{c.doubt.seen}</q></p>
      <div className="diet-fields">
        <label className="field name"><span>Alimento</span><input className="input" value={name} maxLength={80} onChange={e => setName(e.target.value)} /></label>
        <label className="field"><span>Quantità</span><input className="input num" inputMode="decimal" value={free ? "" : qty} disabled={free} onChange={e => setQty(e.target.value)} /></label>
        <label className="field"><span>Unità</span><select className="input" value={unit} onChange={e => setUnit(e.target.value)}>
          {units.map(u => <option key={u} value={u}>{u}</option>)}<option value={FREE}>a piacere</option></select></label>
      </div>
      <div className="diet-actions">
        <button type="submit" className="btn" disabled={!ok}><Check size={18} strokeWidth={2} aria-hidden="true" />Conferma</button>
        <button type="button" className="btn ghost" onClick={onDrop}>Togli</button>
      </div>
    </form>
  );
}

function LineDoubt({ line, days, onPlace }) {
  const [to, setTo] = useState("");
  return (
    <form className="diet-doubt" onSubmit={e => { e.preventDefault(); if (to) onPlace(to); }}>
      <p className="diet-why">Dove va questa riga?</p>
      <p className="diet-seen">C'è scritto: <q>{line.text}</q></p>
      <label className="field"><span>Mettila in</span><select className="input" value={to} onChange={e => setTo(e.target.value)}>
        <option value="" disabled>Scegli</option>
        {days.map(d => (
          <optgroup key={d.key} label={days.length > 1 ? dayName(d) : "Pasti"}>{d.meals.map(m => <option key={m.key} value={m.key}>{m.name}</option>)}</optgroup>
        ))}
        <optgroup label="Altro"><option value="note">Note del piano</option><option value="drop">Da nessuna parte, non serve</option></optgroup>
      </select></label>
      <div className="diet-actions"><button type="submit" className="btn" disabled={!to}><Check size={18} strokeWidth={2} aria-hidden="true" />Conferma</button></div>
    </form>
  );
}

function WeekDoubt({ content, onSet }) {
  const [week, setWeekDays] = useState(() => WEEK.map((_, i) => content.weekGuess?.[i] || ""));
  return (
    <form className="diet-doubt" onSubmit={e => { e.preventDefault(); if (week.every(Boolean)) onSet(week); }}>
      <p className="diet-why">Quale giorno vale in settimana?</p>
      <p className="diet-seen">Nel file non è chiaro quando usare ogni tipo di giorno.</p>
      <div className="diet-week">
        {WEEK.map((w, i) => (
          <label className="field" key={w}><span>{w}</span><select className="input" value={week[i]} onChange={e => setWeekDays(week.map((v, k) => (k === i ? e.target.value : v)))}>
            <option value="" disabled>Scegli</option>
            {content.dayTypes.map(d => <option key={d.key} value={d.key}>{dayName(d)}</option>)}
          </select></label>
        ))}
      </div>
      <div className="diet-actions"><button type="submit" className="btn" disabled={!week.every(Boolean)}><Check size={18} strokeWidth={2} aria-hidden="true" />Conferma</button></div>
    </form>
  );
}
