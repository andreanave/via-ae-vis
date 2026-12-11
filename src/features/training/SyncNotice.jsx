import { useState } from "react";

// Stato dell'invio delle sedute salvate sul telefono.
export default function SyncNotice({ pending, offline, failed = false, onSync }) {
  const [busy, setBusy] = useState(false);
  if (!pending && !offline) return null;
  const send = async () => { setBusy(true); try { await onSync(); } finally { setBusy(false); } };
  if (pending && !offline) {
    return (
      <div className={`${failed ? "notice warning" : "muted"} sync-line`} role="status">
        <span>{busy ? "Invio…" : failed ? "Salvato sul telefono, ma l'invio non è riuscito. I dati sono al sicuro: riprovo da solo." : "Salvato sul telefono, invio in corso…"}</span>
        <button type="button" className="btn link" onClick={send} disabled={busy}>{failed ? "Riprova" : "Invia ora"}</button>
      </div>
    );
  }
  return (
    <div className="notice warning sync-line" role="status">
      <span>
        {pending
          ? `Sei offline. ${pending === 1 ? "Una seduta è salvata" : `${pending} sedute sono salvate`} sul telefono e partirà da sola appena torni online.`
          : "Sei offline: stai vedendo la copia della scheda salvata sul telefono."}
      </span>
      {pending > 0 && <button type="button" className="btn link" onClick={send} disabled={busy}>Riprova</button>}
    </div>
  );
}
