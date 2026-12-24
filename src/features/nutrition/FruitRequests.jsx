import { useEffect, useState } from "react";
import "../../styles/frutta-2412.css";
import { practiceDiff, resolvePractice } from "../../lib/practice.js";
import { useRefreshPractice } from "../../lib/practiceProvider.jsx";
import { findProduce, sameProduce } from "../../lib/seasons.js";
import { loadMyStudio, loadPracticeRows, savePracticeRow } from "../practice/practiceApi.js";
import { answerFruitRequest, loadFruitRequests } from "./useFruits.js";

const comma = v => String(v).replace(".", ",");

// Un frutto in più nell'elenco di tutti gli atleti del coach. Le regole si rileggono adesso, per non perdere
// modifiche fatte da un'altra scheda. studioLocked: comanda lo studio, qui non si può.
async function addForEveryone(coachId, name, grams) {
  const studio = await loadMyStudio(coachId);
  const rows = await loadPracticeRows({ studioId: studio?.id, coachId });
  if (rows.studio?.locked) throw new Error("locked");
  const parent = resolvePractice(rows.studio);
  const own = resolvePractice(parent, rows.coach);
  const extraFruits = [...own.nutrition.extraFruits.filter(x => !sameProduce(x.name, name)), { name, grams }];
  await savePracticeRow({ coachId }, practiceDiff({ ...own, nutrition: { ...own.nutrition, extraFruits } }, parent));
}

function Pending({ request, onAnswer, busy }) {
  const [grams, setGrams] = useState(request.grams ? String(request.grams) : "");
  const n = Math.round(Number(grams));
  const ok = n >= 1 && n <= 1500;
  const carbs = findProduce("fruit", request.name)?.carbs;
  return (
    <div className="fr-item">
      <strong>{request.name}</strong>
      <p>Non è nella tabella del piano.{request.grams ? ` L'app stima ${request.grams} g a porzione, con gli stessi carboidrati degli altri frutti.` : ""}{carbs ? ` ${comma(carbs)} g di carboidrati per 100 g (CREA).` : ""}</p>
      <label className="fr-grams">Una porzione
        <span><input className="input num" inputMode="numeric" value={grams} onChange={e => setGrams(e.target.value.replace(/\D/g, "").slice(0, 4))} /> g</span></label>
      <div className="fr-acts">
        <button type="button" className="btn" disabled={busy || !ok} onClick={() => onAnswer(request, "one", n)}>Sì, per questo atleta</button>
        <button type="button" className="btn secondary" disabled={busy || !ok} onClick={() => onAnswer(request, "all", n)}>Sì, per tutti i miei</button>
        <button type="button" className="btn ghost" disabled={busy} onClick={() => onAnswer(request, "no")}>No</button>
      </div>
    </div>
  );
}

// Frutta chiesta dall'atleta, nella scheda Nutrizione del coach (Nave 23/12).
export default function FruitRequests({ athleteId, actorId, readOnly }) {
  const refresh = useRefreshPractice();
  const [list, setList] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    setList([]); setError("");
    loadFruitRequests(athleteId).then(r => active && setList(r)).catch(() => {});
    return () => { active = false; };
  }, [athleteId]);
  const answer = async (request, how, grams) => {
    setBusy(true); setError("");
    try {
      if (how === "all") { await addForEveryone(actorId, request.name, grams); refresh(); }
      const row = await answerFruitRequest(request.id, how === "no" ? { status: "declined" } : { status: "approved", grams });
      setList(l => l.map(r => (r.id === row.id ? row : r)));
    } catch (e) {
      setError(e.message === "locked" ? "Le regole sono uguali per tutto lo studio: per tutti lo aggiunge il titolare. Puoi accettarlo per questo atleta."
        : "Non riesco a salvare la risposta. Riprova.");
    } finally { setBusy(false); }
  };
  if (!list.length) return null;
  const pending = list.filter(r => r.status === "pending");
  const closed = list.filter(r => r.status !== "pending");
  return (
    <section className="fr-box" aria-label="Frutta chiesta dall'atleta">
      <h3>{pending.length ? "Frutta da aggiungere all'elenco?" : "Frutta fuori elenco"}</h3>
      {pending.map(r => (readOnly ? <div key={r.id} className="fr-item"><strong>{r.name}</strong><p>In attesa del coach</p></div>
        : <Pending key={r.id} request={r} busy={busy} onAnswer={answer} />))}
      {closed.length > 0 && (
        <ul className="fr-done">
          {closed.map(r => (
            <li key={r.id}><span>{r.name} · <span className="num">{r.status === "approved" ? `aggiunta, ${r.grams} g` : "non aggiunta"}</span></span>
              {!readOnly && <button type="button" className="btn link" disabled={busy || (r.status === "declined" && !r.grams)}
                onClick={() => answer(r, r.status === "approved" ? "no" : "one", r.grams)}>{r.status === "approved" ? "Togli" : "Aggiungi"}</button>}</li>
          ))}
        </ul>
      )}
      {error && <p className="notice error" role="alert">{error}</p>}
    </section>
  );
}
