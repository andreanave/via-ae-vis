import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronRight, Rocket } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { setupSteps } from "../../lib/intake.js";
import { callName } from "../../lib/format.js";
import { finishSetup, loadDefaultForm, loadSetup, sendIntake } from "./setupApi.js";
import IntakeFormEditor from "./IntakeFormEditor.jsx";
import IntakeAnswers from "./IntakeAnswers.jsx";

// Riquadro "Avvio" in cima alla scheda dell'atleta finché il coach non lo chiude (Nave 7/12).
// Ogni riga apre l'editor che c'è già; le spunte si mettono da sole guardando i dati.
export default function CoachSetup({ athleteId, athleteName, athleteNickname, link, actorId, readOnly, refreshKey, onOpenSection, onOpenAsk, onFinished }) {
  const [setup, setSetup] = useState(null);
  const [sheet, setSheet] = useState(null); // null | "send" | "edit" | "answers"
  const [version, setVersion] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    loadSetup(athleteId, actorId).then(s => active && setSetup(s)).catch(() => active && setError("Non riesco a leggere l'avvio."));
    return () => { active = false; };
  }, [athleteId, actorId, refreshKey, version]);

  if (!setup) return error ? <p className="error">{error}</p> : null;
  const { steps, done, total } = setupSteps({ modules: link.modules, ...setup });
  const first = callName(athleteName, athleteNickname) || "l'atleta";
  const left = total - done;

  const ACTION = {
    intake: () => setSheet(setup.intake ? "answers" : "send"),
    checkin: onOpenAsk,
    diet: () => onOpenSection("nutrizione"),
    training: () => onOpenSection("allenamento"),
  };
  const coachLabel = s => (s.key === "intake" && s.state === "athlete" ? `In attesa di ${first}` : s.detail);

  const send = async () => {
    setBusy(true); setError("");
    try { const form = await loadDefaultForm(actorId); await sendIntake(athleteId, actorId, form); setSheet(null); setVersion(v => v + 1); }
    catch { setError("Non riesco a mandare la scheda. Riprova."); }
    finally { setBusy(false); }
  };
  const finish = async () => {
    setBusy(true); setError("");
    try { await finishSetup(link.id); onFinished?.(); } catch { setError("Non riesco a chiudere l'avvio. Riprova."); setBusy(false); }
  };

  return (
    <section className="panel coach-setup" aria-labelledby="cs-title">
      <div className="section-head">
        <h2 id="cs-title" className="panel-title"><Rocket size={18} strokeWidth={1.75} aria-hidden="true" /> Avvio di {first}</h2>
        <span className="num muted">{done} di {total}</span>
      </div>
      <div className="intake-progress" aria-hidden="true"><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
      <p className="muted hint" style={{ margin: "0 0 0.5rem" }}>{first} vede questi passi sulla sua Home e ogni parte appena è pronta.</p>
      <ul className="ios-group setup-steps">
        {steps.map((s, i) => {
          const body = (
            <>
              <span className={`setup-dot is-${s.state}${s.optional && s.state !== "done" ? " is-optional" : ""}`} aria-hidden="true">{s.state === "done" ? <Check size={14} strokeWidth={2.5} /> : s.optional ? "" : i + 1}</span>
              <span className="ios-label"><strong>{s.label}{s.optional ? " (facoltativo)" : ""}</strong><small>{coachLabel(s)}</small></span>
              <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
            </>
          );
          return (
            <li key={s.key}>
              {s.key === "appointment"
                ? <Link to="/agenda" className="ios-row">{body}</Link>
                : <button type="button" className="ios-row" disabled={readOnly && s.key !== "intake"} onClick={ACTION[s.key]}>{body}</button>}
            </li>
          );
        })}
      </ul>
      {!readOnly && (
        <div className="actions" style={{ marginTop: "0.75rem" }}>
          {!confirm && <button type="button" className="btn" disabled={busy} onClick={() => (left > 0 ? setConfirm(true) : finish())}>Concludi l'avvio</button>}
          {confirm && (
            <>
              <span className="muted">Mancano {left} {left === 1 ? "passo" : "passi"}: concludo lo stesso?</span>
              <button type="button" className="btn" disabled={busy} onClick={finish}>Sì, concludi</button>
              <button type="button" className="btn ghost" onClick={() => setConfirm(false)}>Annulla</button>
            </>
          )}
        </div>
      )}
      {!readOnly && <p className="muted hint" style={{ margin: "0.5rem 0 0" }}>Quando concludi, {first} trova la sua Home di tutti i giorni.</p>}
      {error && <p className="error" role="alert">{error}</p>}

      <Sheet open={sheet === "send"} onClose={() => setSheet(null)} title="Scheda anamnestica" wide>
        <div className="stack" style={{ gap: "1rem" }}>
          <p style={{ margin: 0 }}>Mandi a {first} il tuo questionario base. Lo compila dal telefono, anche in più volte, e le risposte arrivano qui.</p>
          {!readOnly && (
            <div className="actions">
              <button type="button" className="btn" disabled={busy} onClick={send}>{busy ? "Attendi…" : `Manda a ${first}`}</button>
              <button type="button" className="btn ghost" onClick={() => setSheet("edit")}>Rivedi il questionario</button>
            </div>
          )}
        </div>
      </Sheet>
      <Sheet open={sheet === "edit"} onClose={() => setSheet(setup.intake ? null : "send")} title="Il tuo questionario base" wide>
        <IntakeFormEditor professionalId={actorId} readOnly={readOnly} />
      </Sheet>
      {setup.intake && (
        <Sheet open={sheet === "answers"} onClose={() => setSheet(null)} title={`Scheda anamnestica di ${first}`} wide>
          <IntakeAnswers intake={setup.intake} athleteId={athleteId} actorId={actorId} readOnly={readOnly}
            canNutrition={link.modules.includes("nutrition")} onChanged={() => { setSheet(null); setVersion(v => v + 1); }} />
        </Sheet>
      )}
    </section>
  );
}
