import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useActor } from "../../lib/assist.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useSolo } from "../../lib/solo.jsx";
import { MODULE_LABELS, formatDay } from "../../lib/format.js";
import { rpcErrorMessage } from "../../lib/rpcErrors.js";
import ConsentForm, { Notice } from "../privacy/ConsentForm.jsx";
import { loadPrivacy } from "../privacy/privacyApi.js";
import { allowSupport, deleteMyAccount, goSolo, leaveCoach, loadCoaches } from "./soloApi.js";
import "../../styles/autonomi-2512.css";

const WORD = "ELIMINA";

// Chi mi segue, chi può vedere i miei dati, eliminazione dell'account. Per chi non è più seguito: continuare da solo.
export default function AutonomyPage() {
  const actor = useActor();
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const { solo, alone, canStart, canLeave, supportUntil, refresh } = useSolo();
  const [coaches, setCoaches] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [leaving, setLeaving] = useState(null);
  const [deleting, setDeleting] = useState(false);
  const [word, setWord] = useState("");
  const readOnly = actor.remote;
  const [platform, setPlatform] = useState(null); // titolare dei dati di chi è da solo
  useEffect(() => { if (!actor.remote) loadPrivacy().then(s => setPlatform(s?.platform || null), () => {}); }, [actor.remote]);
  useEffect(() => { loadCoaches(actor.id).then(setCoaches).catch(() => { setCoaches([]); setError("Non riesco a leggere chi ti segue. Riprova con la rete."); }); }, [actor.id]);

  const run = async fn => {
    setBusy(true); setError("");
    try { await fn(); return true; } catch (err) { setError(rpcErrorMessage(err)); return false; } finally { setBusy(false); }
  };
  const start = consent => run(async () => { await goSolo(consent); await refresh(); navigate("/", { replace: true }); });
  const leave = () => run(async () => {
    await leaveCoach(leaving.id);
    setCoaches(list => list.filter(c => c.id !== leaving.id));
    setLeaving(null);
    await refresh();
  });
  const support = days => run(async () => { await allowSupport(days); await refresh(); });
  const remove = () => run(async () => { await deleteMyAccount(word); await signOut(); });
  const allowed = supportUntil && new Date(supportUntil) > new Date();

  return (
    <section className="hf-page solo-page">
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title={canStart ? "Continua da solo" : "Chi mi segue"} />
      <div className="hf-cards">
        {error && !leaving && !deleting && <div className="notice error" role="alert">{error}</div>}

        {canStart && !readOnly && (
          <section className="hf-card" aria-labelledby="au-start">
            <h2 id="au-start" className="hf-card-title">Non hai più un coach</h2>
            <p>Puoi continuare a usare l'app da solo. Sedute, check-in, dieta e misure restano tuoi; la scheda e la dieta che hai continuano a funzionare e d'ora in poi le gestisci tu.</p>
            <ConsentForm solo platform={platform} busy={busy} onAccept={start} label="Continua da solo" />
          </section>
        )}

        {!canStart && (
          <section className="hf-card" aria-labelledby="au-who">
            <h2 id="au-who" className="hf-card-title">Il tuo coach</h2>
            {coaches === undefined && <p className="muted">Caricamento…</p>}
            {coaches?.length === 0 && <p>Nessuno ti segue: scheda, dieta e report li gestisci tu. Se un coach ti manda un invito, prima di accettarlo leggi cosa vedrà.</p>}
            {coaches?.length > 0 && (
              <ul className="ios-group">
                {coaches.map(c => (
                  <li key={c.id} className="ios-row">
                    <span className="ios-label">{c.professional?.full_name || "Coach"}<small>{(c.modules || []).map(m => MODULE_LABELS[m]).filter(Boolean).join(", ")}</small></span>
                    {canLeave && !readOnly && <button type="button" className="btn secondary sm" onClick={() => { setError(""); setLeaving(c); }}>Interrompi</button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {solo && (
          <section className="hf-card" aria-labelledby="au-data">
            <h2 id="au-data" className="hf-card-title">I tuoi dati</h2>
            {alone && (
              <>
                <p>{allowed ? `Chi gestisce l'app può aprire i tuoi dati fino al ${formatDay(supportUntil.slice(0, 10))}, per aiutarti.` : "Chi gestisce l'app non può aprire i tuoi dati. Se ti serve aiuto, puoi permetterlo per qualche giorno."}</p>
                {!readOnly && (allowed
                  ? <button type="button" className="btn secondary block" disabled={busy} onClick={() => support(0)}>Togli il permesso</button>
                  : <button type="button" className="btn secondary block" disabled={busy} onClick={() => support(7)}>Permetti per 7 giorni</button>)}
              </>
            )}
            <details className="solo-notice"><summary>Come trattiamo i tuoi dati</summary><Notice solo platform={platform} /></details>
            <Link to="/esporta" className="btn link">Esporta i tuoi dati</Link>
          </section>
        )}

        {solo && !readOnly && (
          <section className="hf-card" aria-labelledby="au-del">
            <h2 id="au-del" className="hf-card-title">Elimina il mio account</h2>
            <p>{alone ? "Cancella per sempre account, sedute, dieta, check-in e file. Non si può annullare: prima, se vuoi, esporta i dati." : "Per eliminare l'account prima interrompi il percorso con il coach."}</p>
            {alone && <button type="button" className="btn danger block" onClick={() => { setError(""); setWord(""); setDeleting(true); }}>Elimina il mio account</button>}
          </section>
        )}
      </div>

      <Sheet open={Boolean(leaving)} onClose={() => setLeaving(null)} title="Interrompi il percorso">
        <div className="stack">
          <p style={{ margin: 0 }}>{leaving?.professional?.full_name || "Il coach"} smette subito di vedere i tuoi dati. Il tuo storico resta tutto, e la scheda e la dieta che hai continuano a funzionare.</p>
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <div className="sheet-cta"><button type="button" className="btn danger lg block" disabled={busy} onClick={leave}>{busy ? "Attendi…" : "Interrompi"}</button></div>
        </div>
      </Sheet>

      <Sheet open={deleting} onClose={() => setDeleting(false)} title="Elimina il mio account">
        <form className="stack" onSubmit={e => { e.preventDefault(); if (word.trim().toUpperCase() === WORD) remove(); }}>
          <p style={{ margin: 0 }}>Si cancella tutto e non si può tornare indietro.</p>
          <label className="field"><span>Scrivi {WORD} per confermare</span>
            <input className="input" value={word} autoComplete="off" autoCapitalize="characters" onChange={e => setWord(e.target.value)} /></label>
          {error && <p className="error" role="alert" style={{ margin: 0 }}>{error}</p>}
          <div className="sheet-cta"><button type="submit" className="btn danger lg block" disabled={busy || word.trim().toUpperCase() !== WORD}>{busy ? "Elimino…" : "Elimina per sempre"}</button></div>
        </form>
      </Sheet>
    </section>
  );
}
