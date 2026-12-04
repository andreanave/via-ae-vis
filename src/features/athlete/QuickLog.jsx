import { useState } from "react";
import Sheet from "../../ui/Sheet.jsx";
import { Link } from "react-router-dom";
import { ClipboardCheck, Dumbbell, MessageCircle, Plus, Scale, Utensils } from "lucide-react";

// "Registra": un pulsante + sopra la barra in basso che apre un foglio corto con le cose da segnare.
// Ogni voce porta alla pagina che già esiste: niente doppioni di logica.
export default function QuickLog({ mealTo, morning = true, evening = true, training = true }) {
  const [open, setOpen] = useState(false);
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
      <Sheet open={open} onClose={() => setOpen(false)} title="Cosa vuoi registrare?">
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
      </Sheet>
    </>
  );
}
