import { Suspense, lazy, useState } from "react";

// Regole di allenamento e alimentazione di uno studio o di un coach: il pannello arriva con «Il mio metodo» (PR 252).
// Finché quel file non c'è, la voce non compare e il resto della Gestione funziona lo stesso.
const load = Object.values(import.meta.glob("../practice/PracticeEditor.jsx"))[0];
const PracticeEditor = load ? lazy(load) : null;

export default function PracticeBlock({ studioId, coachId = null }) {
  const [open, setOpen] = useState(false);
  if (!PracticeEditor) return null;
  return (
    <details className="gx-more" onToggle={e => setOpen(e.currentTarget.open)}>
      <summary>Metodo di lavoro</summary>
      {open && <Suspense fallback={<p className="muted">Caricamento…</p>}><PracticeEditor studioId={studioId} coachId={coachId} /></Suspense>}
    </details>
  );
}
