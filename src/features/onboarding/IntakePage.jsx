import { scrollToY } from "../../lib/scroller.js";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Check } from "lucide-react";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { answeredCount, missingRequired, questionsOf, shownQuestions } from "../../lib/intake.js";
import { todayIso } from "../../lib/format.js";
import { loadMyIntakes, saveAnswers, submitIntake } from "./setupApi.js";
import IntakeField from "./IntakeField.jsx";

// L'atleta compila la scheda anamnestica una sezione alla volta. Le risposte si salvano da sole
// (si può smettere e riprendere); l'invio le rende definitive e le manda al coach.
export default function IntakePage() {
  const actor = useActor();
  const navigate = useNavigate();
  const readOnly = actor.assisting;
  const [intake, setIntake] = useState(undefined);
  const [answers, setAnswers] = useState({});
  const [section, setSection] = useState(0);
  const [state, setState] = useState("idle"); // idle | saving | saved | error | sending
  const [missing, setMissing] = useState([]);
  const timer = useRef(null);
  // Bozza da scrivere e scrittura in corso (revisione 12/12): uscendo prima dei 700 ms la bozza parte subito,
  // e le scritture vanno una dopo l'altra, così l'ultima risposta non viene superata da una più vecchia.
  const pending = useRef(null);   // { id, answers } non ancora scritti
  const chain = useRef(Promise.resolve());
  const [reload, setReload] = useState(0);

  const writeNow = () => {
    clearTimeout(timer.current);
    const p = pending.current;
    if (!p) return chain.current;
    pending.current = null;
    chain.current = chain.current.catch(() => {}).then(() => saveAnswers(p.id, p.answers));
    return chain.current;
  };
  useEffect(() => () => { writeNow().catch(() => {}); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    setIntake(undefined);
    loadMyIntakes(actor.id).then(list => {
      if (!active) return;
      const first = list[0] || null;
      setIntake(first);
      // Domande con la data di oggi già scritta (la "Data" della scheda di Nave).
      const given = first?.answers || {};
      const auto = first && first.status !== "done" && !actor.assisting
        ? Object.fromEntries(questionsOf(first.form).filter(x => x.auto === "today" && !given[x.key]).map(x => [x.key, todayIso()])) : {};
      setAnswers({ ...given, ...auto });
    }).catch(() => active && setIntake("error"));
    return () => { active = false; };
  }, [actor.id, reload]);

  if (intake === undefined) return <p className="muted center">Caricamento…</p>;
  // Un errore di rete non è "il coach non te l'ha mandata".
  if (intake === "error") {
    return (
      <>
        <Band back={{ to: "/", label: "Oggi" }} title="Scheda anamnestica" sub="Non riesco a caricare la scheda. Controlla la connessione." />
        <div className="hf-cards"><button type="button" className="btn" onClick={() => setReload(n => n + 1)}>Riprova</button></div>
      </>
    );
  }
  if (!intake) {
    return (
      <>
        <Band back={{ to: "/", label: "Oggi" }} title="Scheda anamnestica" sub="Il tuo coach non te l'ha ancora mandata: la trovi qui appena arriva." />
      </>
    );
  }

  const done = intake.status === "done";
  const locked = done || readOnly;
  const sections = intake.form.sections || [];
  const current = sections[section] || { title: "", questions: [] };
  const coach = intake.professional?.full_name || "il tuo coach";
  const { answered, total } = answeredCount(intake.form, answers);

  // Solo le risposte delle domande visibili, anche nella bozza: se cambia idea ("fumi? no") quelle di prima non restano.
  const visibleOnly = all => {
    const visible = new Set(shownQuestions(questionsOf(intake.form), all).map(x => x.key));
    return Object.fromEntries(Object.entries(all).filter(([k]) => visible.has(k)));
  };
  const persist = next => {
    clearTimeout(timer.current);
    pending.current = { id: intake.id, answers: visibleOnly(next) };
    setState("editing");
    timer.current = setTimeout(async () => {
      setState("saving");
      try { await writeNow(); setState(pending.current ? "editing" : "saved"); } catch { setState("error"); }
    }, 700);
  };
  const change = (key, value) => {
    const next = { ...answers, [key]: value };
    setAnswers(next); setMissing(m => m.filter(k => k !== key));
    if (!locked) persist(next);
  };
  const go = i => { setSection(i); scrollToY(0); };

  const send = async () => {
    const left = missingRequired(intake.form, answers);
    if (left.length) {
      setMissing(left.map(x => x.key));
      const at = sections.findIndex(s => (s.questions || []).some(x => x.key === left[0].key));
      if (at >= 0) go(at);
      return;
    }
    setState("sending");
    try {
      // Prima la bozza in corso, poi l'invio definitivo con le sole risposte visibili.
      pending.current = null;
      clearTimeout(timer.current);
      await chain.current.catch(() => {});
      await submitIntake(intake, actor.id, visibleOnly(answers));
      // Poi gli orari della giornata, con quelli appena indicati, da controllare e completare (turni, giorni diversi).
      const asksTimes = questionsOf(intake.form).some(x => String(x.maps_to || "").startsWith("time_"));
      navigate(asksTimes ? "/orari?da=scheda" : "/", { replace: true });
    } catch { setState("error"); }
  };

  return (
    <>
      <Band back={{ to: "/", label: "Oggi" }} eyebrow={done ? "Inviata" : `Sezione ${section + 1} di ${sections.length}`}
        title="Scheda anamnestica"
        sub={done ? `L'hai mandata a ${coach}. Se devi cambiare qualcosa, chiedigli di riaprirla.` : `Serve a ${coach} per prepararti dieta e allenamento. Si salva da sola: puoi riprendere quando vuoi.`}>
        <div className="intake-progress on-band" aria-hidden="true"><i style={{ width: `${total ? Math.round((answered / total) * 100) : 0}%` }} /></div>
        <nav className="intake-tabs" aria-label="Sezioni">
          {sections.map((s, i) => (
            <button key={s.title || i} type="button" aria-current={i === section ? "step" : undefined} onClick={() => go(i)}>{s.title || `Sezione ${i + 1}`}</button>
          ))}
        </nav>
      </Band>
      <div className="hf-cards">
        <section className="hf-card intake-card" aria-labelledby="intake-sec">
          <h2 id="intake-sec" className="eyebrow-title">{current.title}</h2>
          {current.intro && <p className="intake-intro">{current.intro}</p>}
          {shownQuestions(current.questions || [], answers).map(qn => (
            <div key={qn.key} className={missing.includes(qn.key) ? "intake-missing" : undefined}>
              <IntakeField question={qn} value={answers[qn.key]} readOnly={locked} onChange={v => change(qn.key, v)} />
              {missing.includes(qn.key) && <span className="error">Manca questa risposta</span>}
            </div>
          ))}
        </section>
        <div className="intake-nav">
          {section > 0 && <button type="button" className="btn secondary" onClick={() => go(section - 1)}>Indietro</button>}
          {section < sections.length - 1 && <button type="button" className="btn" onClick={() => go(section + 1)}>Avanti</button>}
          {section === sections.length - 1 && !locked && (
            <button type="button" className="btn" disabled={state === "sending"} onClick={send}>
              <Check size={18} strokeWidth={2} aria-hidden="true" />{state === "sending" ? "Invio…" : "Manda la scheda"}
            </button>
          )}
          {done && <Link to="/" className="btn secondary">Torna a Oggi</Link>}
        </div>
        <p className="muted hint intake-state" role="status">
          {missing.length ? `Mancano ${missing.length} risposte obbligatorie (segnate con *).`
            : state === "editing" ? "Modifiche in salvataggio tra un attimo…" : state === "saving" ? "Salvataggio…" : state === "saved" ? `Salvata · ${answered} risposte su ${total}` : state === "error" ? "Non salvata: controlla la connessione e riprova." : `${answered} risposte su ${total}`}
        </p>
      </div>
    </>
  );
}
