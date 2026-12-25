import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronRight, Eye, EyeOff, SlidersHorizontal, UserRound } from "lucide-react";
import FilterMenu from "../../ui/FilterMenu.jsx";
import Menu from "../../ui/Menu.jsx";
import Sheet from "../../ui/Sheet.jsx";
import Stepper from "../../ui/Stepper.jsx";
import { useCoachPrefs } from "../../lib/coachPrefs.js";
import Band from "../../ui/Band.jsx";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, nameWithNickname, todayIso } from "../../lib/format.js";
import { DIGEST_DEFAULTS, athleteDigest } from "../../lib/coachDigest.js";
import { useCoachAthletes } from "./AthleteList.jsx";
import ReminderCard from "../reminders/ReminderCard.jsx";

const KIND_LABEL = { meal: "Alimentazione", workout: "Allenamento", move: "Giorni", weight: "Peso" };

// Riepilogo delle variazioni degli ultimi 7 giorni (Nave 10/12). Lo apre la notifica del giorno scelto dal coach,
// ma si può guardare quando si vuole.
export default function DigestPage() {
  const actor = useActor();
  const { athletes } = useCoachAthletes(actor.id);
  const [days, setDays] = useState(7);
  const [data, setData] = useState(undefined);
  // Su misura (Nave 13/12): un atleta alla volta, variazioni segnate come viste, regole di cosa conta.
  const [prefs, updatePrefs] = useCoachPrefs(actor.id);
  const rules = { ...DIGEST_DEFAULTS, ...(prefs.digestRules || {}) };
  const seen = prefs.digestSeen || {};
  const [who, setWho] = useState("");
  const [showSeen, setShowSeen] = useState(false);
  const [editRules, setEditRules] = useState(false);
  const today = todayIso();
  const since = addDays(today, -days);

  useEffect(() => {
    if (!athletes) return;
    const ids = athletes.map(a => a.id);
    if (!ids.length) { setData({}); return; }
    let active = true;
    setData(undefined);
    Promise.all([
      supabase.from("meal_logs").select("athlete_id, day, kind, item_key, item_name, status, choices, note").in("athlete_id", ids).gte("day", since),
      supabase.from("workout_logs").select("athlete_id, performed_on, status, session_name").in("athlete_id", ids).gte("performed_on", since).eq("status", "skipped"),
      supabase.from("schedule_overrides").select("athlete_id, day, kind").in("athlete_id", ids).gte("day", since),
      supabase.from("daily_entries").select("athlete_id, day, values").in("athlete_id", ids).gte("day", addDays(since, -21)),
    ]).then(([m, w, o, e]) => {
      if (!active) return;
      const by = (rows, id) => (rows.data || []).filter(r => r.athlete_id === id);
      setData(Object.fromEntries(ids.map(id => [id, athleteDigest({ meals: by(m, id), workouts: by(w, id), overrides: by(o, id), entries: by(e, id), since, rules })])));
    }).catch(() => active && setData({}));
    return () => { active = false; };
  }, [athletes, since, JSON.stringify(rules)]); // eslint-disable-line react-hooks/exhaustive-deps

  // Visto fino al giorno X: le variazioni di quei giorni spariscono (si rivedono con «Mostra anche le viste»).
  const unseen = a => (data?.[a.id] || []).filter(it => showSeen || !seen[a.id] || it.day > seen[a.id]);
  const pool = (athletes || []).filter(a => !who || a.id === who);
  const withItems = pool.filter(a => unseen(a).length);
  const quiet = pool.filter(a => data && !unseen(a).length);
  const markSeen = (a, on) => {
    const next = { ...seen };
    if (on) next[a.id] = today; else delete next[a.id];
    // Restano solo gli atleti ancora seguiti, così la preferenza non cresce.
    updatePrefs({ digestSeen: Object.fromEntries(Object.entries(next).filter(([id]) => (athletes || []).some(x => x.id === id))) });
  };
  const markAll = () => updatePrefs({ digestSeen: { ...seen, ...Object.fromEntries(withItems.map(a => [a.id, today])) } });
  const setRule = patch => updatePrefs({ digestRules: { ...rules, ...patch } });

  return (
    <section className="hf-page hf-flow digest">
      <Band eyebrow={`Dal ${formatDay(since)}`} title="Riepilogo variazioni"
        sub={`Solo quello che si discosta dal piano: ${[rules.meal && "pasti fuori piano o saltati", rules.workout && "sedute saltate", rules.move && "giorni spostati", rules.weight && `peso cambiato di almeno ${String(rules.weightKg).replace(".", ",")} kg`].filter(Boolean).join(", ") || "niente, hai spento tutte le voci"}.`} />
      <div className="digest-tools">
        <div className="seg" role="radiogroup" aria-label="Periodo">
          {[[7, "7 giorni"], [14, "14 giorni"], [30, "30 giorni"]].map(([d, label]) => (
            <button key={d} type="button" role="radio" className="seg-btn" aria-checked={days === d} aria-selected={days === d} onClick={() => setDays(d)}>{label}</button>
          ))}
        </div>
        <FilterMenu label="Atleta" icon={UserRound} anyLabel="Tutti gli atleti" value={who} onChange={setWho}
          options={(athletes || []).map(a => ({ value: a.id, label: nameWithNickname(a.full_name, a.nickname) || "Atleta", count: data?.[a.id]?.length || 0 }))} />
        {!actor.assisting && !showSeen && withItems.length > 1 && <button type="button" className="fm-btn" onClick={markAll}><Check size={16} strokeWidth={2} aria-hidden="true" />Segna tutto come visto</button>}
        <Menu label="Altre azioni del riepilogo" items={[
          { label: showSeen ? "Nascondi le viste" : "Mostra anche le viste", icon: showSeen ? EyeOff : Eye, onSelect: () => setShowSeen(v => !v) },
          { label: "Cosa conta", hint: "Quali variazioni entrano nel riepilogo", icon: SlidersHorizontal, onSelect: () => setEditRules(true) },
        ]} />
      </div>
      {data === undefined && <p className="muted">Caricamento…</p>}
      {data && withItems.length === 0 && <div className="notice">Nessuna variazione in questo periodo.</div>}
      <div className="digest-cards">
      {withItems.map(a => (
        <section key={a.id} className="hf-card digest-card" aria-labelledby={`dg-${a.id}`}>
          <div className="digest-head-row">
            <Link to={`/atleti/${a.id}`} className="digest-head">
              <h2 id={`dg-${a.id}`} className="hf-card-title">{nameWithNickname(a.full_name, a.nickname) || "Atleta"}</h2>
              <span className="muted num">{unseen(a).length}</span>
              <ChevronRight size={18} strokeWidth={1.75} aria-hidden="true" />
            </Link>
            {!actor.assisting && (seen[a.id] && seen[a.id] >= today
              ? <button type="button" className="btn ghost sm" onClick={() => markSeen(a, false)}>Togli «visto»</button>
              : <button type="button" className="btn ghost sm" aria-label={`Segna come viste le variazioni di ${nameWithNickname(a.full_name, a.nickname) || "questo atleta"}`} title="Segna come viste" onClick={() => markSeen(a, true)}><Check size={16} strokeWidth={2} aria-hidden="true" />Visto</button>)}
          </div>
          <ul className="digest-list">
            {unseen(a).map((it, i) => (
              <li key={i} className={seen[a.id] && it.day <= seen[a.id] ? "seen" : undefined}><span className={`digest-kind ${it.kind}`}>{KIND_LABEL[it.kind]}</span><span>{it.text}</span><span className="muted num">{formatDay(it.day)}</span></li>
            ))}
          </ul>
        </section>
      ))}
      </div>
      {data && quiet.length > 0 && withItems.length > 0 && (
        <p className="muted hint">Senza variazioni: {quiet.map(a => nameWithNickname(a.full_name, a.nickname)).join(", ")}.</p>
      )}
      <ReminderCard userId={actor.id} professional readOnly={actor.assisting} />

      <Sheet open={editRules} onClose={() => setEditRules(false)} title="Cosa conta nel riepilogo">
        <div className="ios-form">
          <p className="muted hint" style={{ margin: "0 0.5rem" }}>Valgono per questa pagina e per la notifica del riepilogo.</p>
          <ul className="ios-group">
            {[["meal", "Pasti fuori piano o saltati"], ["workout", "Sedute saltate"], ["move", "Giorni di allenamento spostati"], ["weight", "Peso cambiato"]].map(([k, label]) => (
              <li key={k}><label className="ios-row"><span className="ios-label">{label}</span>
                <input type="checkbox" role="switch" className="ios-switch" disabled={actor.assisting} checked={rules[k] !== false} onChange={e => setRule({ [k]: e.target.checked })} />
              </label></li>
            ))}
            {rules.weight !== false && (
              <li className="ios-row">
                <span className="ios-label">Da quanti kg in più o in meno</span>
                <Stepper label="Chili di differenza" min={0.5} max={10} step={0.5} value={rules.weightKg} disabled={actor.assisting} onChange={v => setRule({ weightKg: v === "" ? 1 : v })} />
              </li>
            )}
          </ul>
        </div>
      </Sheet>
    </section>
  );
}
