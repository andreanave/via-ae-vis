import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ClipboardCheck, Dumbbell, MessageCircle, Plus, Scale, Utensils, X } from "lucide-react";

// "Registra": un pulsante + sopra la barra in basso che apre un foglio corto con le cose da segnare.
// Ogni voce porta alla pagina che già esiste: niente doppioni di logica.
export default function QuickLog({ mealTo, morning = true, evening = true, training = true }) {
  const [open, setOpen] = useState(false);
  const sheet = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = e => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    sheet.current?.querySelector("a, button")?.focus();
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const items = [
    mealTo && { to: mealTo, icon: Utensils, label: "Pasto", hint: "Segna il pasto o cambia un alimento" },
    morning && { to: "/checkin/morning", icon: Scale, label: "Peso e sonno", hint: "Check-in del mattino" },
    training && { to: "/allenamento", icon: Dumbbell, label: "Allenamento", hint: "Inizia o riprendi la seduta" },
    evening && { to: "/checkin/evening", icon: ClipboardCheck, label: "Fine giornata", hint: "Passi, stress, fame" },
    { to: "/messaggi", icon: MessageCircle, label: "Scrivi al coach", hint: "Una domanda o una nota" },
  ].filter(Boolean);

  return (
    <>
      <button type="button" className="quick-fab" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)}>
        <Plus size={22} strokeWidth={1.75} aria-hidden="true" /><span>Registra</span>
      </button>
      {open && (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="quick-title" ref={sheet} onClick={e => e.stopPropagation()}>
            <div className="sheet-head">
              <h2 id="quick-title">Cosa vuoi registrare?</h2>
              <button type="button" className="icon-btn" aria-label="Chiudi" onClick={() => setOpen(false)}><X size={20} strokeWidth={1.5} /></button>
            </div>
            <ul className="quick-grid">
              {items.map(({ to, icon: Icon, label, hint }) => (
                <li key={label}>
                  <Link to={to} onClick={() => setOpen(false)}>
                    <span className="row-icon" aria-hidden="true"><Icon size={20} strokeWidth={1.5} /></span>
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
