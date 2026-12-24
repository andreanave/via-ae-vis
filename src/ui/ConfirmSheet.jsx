import { useState } from "react";
import Sheet from "./Sheet.jsx";

// Conferma di un'azione che non si annulla. onConfirm torna false se non è riuscita: il foglio resta aperto.
export default function ConfirmSheet({ open, title, text, action = "Elimina", onConfirm, onClose }) {
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const ok = await onConfirm();
    setBusy(false);
    if (ok !== false) onClose();
  };
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="confirm-sheet">
        <p>{text}</p>
        <button type="button" className="btn danger" disabled={busy} onClick={go}>{busy ? "Un attimo…" : action}</button>
        <button type="button" className="btn ghost" onClick={onClose}>Annulla</button>
      </div>
    </Sheet>
  );
}
