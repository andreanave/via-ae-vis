import { useEffect, useState } from "react";

// Testo che sopravvive alla chiusura della finestra o dell'app: resta sul telefono finché non lo invii o lo cancelli.
const PREFIX = "app.draft.";

export function readDraft(key) {
  try { return key ? localStorage.getItem(PREFIX + key) || "" : ""; } catch { return ""; }
}

export function writeDraft(key, value) {
  if (!key) return;
  try {
    if (value && value.trim()) localStorage.setItem(PREFIX + key, value);
    else localStorage.removeItem(PREFIX + key);
  } catch { /* spazio pieno o modalità privata: pazienza */ }
}

export function useDraft(key) {
  const [value, setValue] = useState(() => readDraft(key));
  // Cambia conversazione: riprende la bozza di quella.
  useEffect(() => { setValue(readDraft(key)); }, [key]);
  const set = v => { setValue(prev => { const next = typeof v === "function" ? v(prev) : v; writeDraft(key, next); return next; }); };
  return [value, set];
}
