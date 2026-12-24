import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { BRAND } from "../../config/brand.js";
import { authErrorMessage } from "./authErrors.js";
import CodeField from "./CodeField.jsx";

// «E-mail e password»: il codice dal telefono per chi vede i dati di altre persone (coach e super amministratore).
export default function MfaCard() {
  const [factors, setFactors] = useState(undefined);
  const [setup, setSetup] = useState(null); // { id, qr, secret }
  const [removing, setRemoving] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // { tone, text }

  const load = useCallback(() => supabase.auth.mfa.listFactors().then(({ data, error }) => setFactors(error ? null : data.all)), []);
  useEffect(() => { load(); }, [load]);
  const active = (factors || []).find(f => f.status === "verified" && f.factor_type === "totp");
  const fail = err => { setBusy(false); setNotice({ tone: "error", text: authErrorMessage(err) }); };

  const start = async () => {
    setBusy(true); setNotice(null);
    // Un'attivazione lasciata a metà occupa il nome: si toglie prima di ricominciare.
    for (const f of (factors || []).filter(x => x.status !== "verified")) await supabase.auth.mfa.unenroll({ factorId: f.id });
    const { data, error } = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Telefono", issuer: BRAND.name });
    if (error) return fail(error);
    setBusy(false); setCode("");
    return setSetup({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret, uri: data.totp.uri });
  };
  const cancel = async () => {
    const id = setup.id;
    setSetup(null); setCode(""); setNotice(null);
    await supabase.auth.mfa.unenroll({ factorId: id });
    load();
  };
  const confirm = async event => {
    event.preventDefault();
    setBusy(true); setNotice(null);
    const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: setup.id, code });
    setCode("");
    if (error) return fail(error);
    await load();
    setBusy(false); setSetup(null);
    return setNotice({ tone: "success", text: "Codice attivo. Da ora, dopo la password, l'app ti chiede anche le sei cifre. Gli altri dispositivi sono usciti." });
  };
  const remove = async event => {
    event.preventDefault();
    setBusy(true); setNotice(null);
    const check = await supabase.auth.mfa.challengeAndVerify({ factorId: active.id, code });
    setCode("");
    if (check.error) return fail(check.error);
    const { error } = await supabase.auth.mfa.unenroll({ factorId: active.id });
    if (error) return fail(error);
    await supabase.auth.refreshSession();
    await load();
    setBusy(false); setRemoving(false);
    return setNotice({ tone: "success", text: "Codice tolto: ora basta la password." });
  };

  return (
    <section className="hf-card stack" aria-labelledby="mfa-title">
      <h2 id="mfa-title">Codice dal telefono</h2>
      {notice && <div className={`notice ${notice.tone}`} role={notice.tone === "error" ? "alert" : "status"}>{notice.text}</div>}
      {factors === undefined && <p className="muted">Caricamento…</p>}
      {factors === null && <p className="muted">Non riesco a leggere lo stato. Riprova quando sei online.</p>}
      {factors && !active && !setup && (
        <>
          <p>Vedi i dati di altre persone: con il codice, chi scopre la tua password non può entrare. Ti basta un'app dei codici, come Password dell'iPhone o Google Authenticator.</p>
          <button type="button" className="btn lg block" disabled={busy} onClick={start}>{busy ? "Attendi…" : "Attiva il codice"}</button>
        </>
      )}
      {setup && (
        <form className="stack" onSubmit={confirm} noValidate>
          <p>Inquadra il disegno con l'app dei codici. Se sei già sul telefono, <a href={setup.uri}>aprilo da qui</a> oppure copia la chiave.</p>
          <img className="mfa-qr" src={setup.qr} alt="Codice da inquadrare con l'app dei codici" width="200" height="200" />
          <div className="field">
            <label htmlFor="mfa-key">Chiave da scrivere a mano</label>
            <input id="mfa-key" className="input num" readOnly value={setup.secret} onFocus={e => e.target.select()} />
          </div>
          <CodeField id="mfa-new" value={code} onChange={setCode} hint="Le sei cifre che vedi ora nell'app dei codici." />
          <button type="submit" className="btn lg block" disabled={busy || code.length !== 6}>{busy ? "Controllo…" : "Conferma"}</button>
          <button type="button" className="btn ghost block" disabled={busy} onClick={cancel}>Annulla</button>
        </form>
      )}
      {active && !setup && !removing && (
        <>
          {!notice && <p>Attivo: dopo la password l'app ti chiede le sei cifre.</p>}
          <button type="button" className="btn secondary block" onClick={() => { setNotice(null); setRemoving(true); }}>Togli il codice</button>
        </>
      )}
      {active && removing && (
        <form className="stack" onSubmit={remove} noValidate>
          <p>Senza codice basterà la password. Per toglierlo scrivi le sei cifre di adesso.</p>
          <CodeField id="mfa-off" value={code} onChange={setCode} autoFocus />
          <button type="submit" className="btn block" disabled={busy || code.length !== 6}>{busy ? "Controllo…" : "Togli il codice"}</button>
          <button type="button" className="btn ghost block" disabled={busy} onClick={() => { setRemoving(false); setCode(""); }}>Annulla</button>
        </form>
      )}
    </section>
  );
}
