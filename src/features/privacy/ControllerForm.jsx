import { useEffect, useState } from "react";
import { cleanEmail, isEmail } from "../../lib/address.js";
import { controllerIncomplete } from "../../lib/privacyNotice.js";
import { loadController, saveController } from "./privacyApi.js";

const EMPTY = { name: "", address: "", tax_id: "", email: "" };
const FIELDS = [["name", "Nome o ragione sociale", "organization", 120], ["address", "Indirizzo della sede", "street-address", 200], ["tax_id", "Partita IVA o codice fiscale", "off", 40], ["email", "E-mail per le richieste sui dati", "email", 120]];

// Chi risponde dei dati degli atleti: compare nell'informativa. studioId null = NaveLab, per chi usa l'app da solo.
export default function ControllerForm({ studioId = null, readOnly = false, onSaved }) {
  const [row, setRow] = useState(undefined); // undefined = lettura, null = mai scritto
  const [form, setForm] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  useEffect(() => {
    let active = true;
    setRow(undefined); setMsg(null);
    loadController(studioId).then(r => { if (active) { setRow(r); setForm({ ...EMPTY, ...r }); } }, () => active && setMsg({ text: "Non riesco a leggere questi dati. Riprova tra poco." }));
    return () => { active = false; };
  }, [studioId]);
  if (row === undefined) return <p className={msg ? "error" : "muted"}>{msg?.text || "Caricamento…"}</p>;
  const submit = async e => {
    e.preventDefault();
    const next = { name: form.name.trim(), address: form.address.trim(), tax_id: form.tax_id.trim(), email: cleanEmail(form.email) };
    if (next.email && !isEmail(next.email)) { setMsg({ text: "Controlla l'indirizzo e-mail." }); return; }
    setBusy(true); setMsg(null);
    try { const saved = await saveController(studioId, next, row?.id); setRow(saved); setForm({ ...EMPTY, ...saved }); setMsg({ ok: true, text: "Salvato: compare subito nell'informativa." }); onSaved?.(saved); }
    catch { setMsg({ text: "Non riesco a salvare. Riprova." }); }
    setBusy(false);
  };
  return (
    <form className="stack" onSubmit={submit} noValidate>
      {controllerIncomplete(row, !studioId) && <div className="notice">{studioId ? "Servono ragione sociale, indirizzo ed e-mail" : "Servono nome ed e-mail"}: finché mancano, l'informativa è incompleta.</div>}
      {FIELDS.map(([key, label, auto, max]) => (
        <label key={key} className="field"><span>{key === "tax_id" || (!studioId && key === "address") ? `${label} (facoltativo)` : label}</span>
          <input className="input" type={key === "email" ? "email" : "text"} autoComplete={auto} maxLength={max} value={form[key]} readOnly={readOnly} onChange={e => { setForm(f => ({ ...f, [key]: e.target.value })); setMsg(null); }} /></label>
      ))}
      {msg && <div className={`notice ${msg.ok ? "success" : "error"}`} role="status">{msg.text}</div>}
      {!readOnly && <button className="btn" disabled={busy}>{busy ? "Salvo…" : "Salva"}</button>}
    </form>
  );
}
