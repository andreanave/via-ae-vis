import { useState } from "react";
import { appUrl, claimLink } from "../../lib/format.js";
import { cleanEmail, isEmail, isTestEmail } from "../../lib/address.js";
import { CopyButton } from "./parts.jsx";

export const claimMessage = (name, email, link, home) => `Ciao${name ? ` ${name}` : ""}, da oggi nell'app entri con la tua e-mail (${email}).
Apri questo link e scegli la tua password: ${link}
Ritrovi tutto quello che hai già registrato. Il link vale 7 giorni ed è solo tuo: non girarlo ad altri.

Dopo l'attivazione l'app è sempre qui: ${home}
Salva questo indirizzo. Al primo accesso una guida ti mostra come togliere la vecchia icona e mettere quella nuova sulla schermata Home.`;

// Link con cui chi usa già l'app passa alla sua e-mail vera senza creare un secondo account. Il link si vede solo adesso.
export default function ClaimLink({ call, name, email, address, busy, onCreate, onClose }) {
  const testAddress = isTestEmail(email);
  const [mail, setMail] = useState(testAddress ? "" : email || "");
  const [made, setMade] = useState(null); // { email, link }
  const next = cleanEmail(mail);
  const ok = isEmail(next);
  const create = async event => {
    event.preventDefault();
    if (!ok) return;
    const token = await onCreate(next);
    if (typeof token === "string") setMade({ email: next, link: claimLink(token, address) });
  };
  if (made) {
    return (
      <div className="gx-box">
        <p>Link pronto per {call}. Mandalo solo a {made.email} o in una chat privata: chi lo apre entra nell'account. Lo vedi solo adesso.</p>
        <label className="field"><span>Link di attivazione</span>
          <input className="input num" readOnly value={made.link} onFocus={e => e.target.select()} />
        </label>
        <div className="actions">
          <CopyButton text={claimMessage(name, made.email, made.link, appUrl({}, address))} className="btn sm">Copia il messaggio</CopyButton>
          <CopyButton text={made.link} className="btn secondary sm">Copia solo il link</CopyButton>
          <button type="button" className="btn ghost sm" onClick={onClose}>Chiudi</button>
        </div>
      </div>
    );
  }
  return (
    <form className="gx-box" noValidate onSubmit={create}>
      <p>{call} riceve un link, sceglie la sua password e da lì entra con la sua e-mail. L'account è lo stesso: allenamenti, diete, check-in e chat restano. Finché non lo usa non cambia nulla.</p>
      <label className="field"><span>E-mail vera di {call}</span>
        <input className="input" type="email" inputMode="email" autoComplete="off" value={mail} onChange={e => setMail(e.target.value)} autoFocus />
      </label>
      <p className="muted">Un link nuovo annulla quello di prima.</p>
      <div className="actions"><button className="btn sm" disabled={busy || !ok}>{busy ? "Attendi…" : "Crea il link"}</button><button type="button" className="btn ghost sm" onClick={onClose}>Annulla</button></div>
    </form>
  );
}
