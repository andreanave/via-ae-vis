import { Link } from "react-router-dom";
import { Dumbbell, LayoutDashboard, LineChart, NotebookPen, Salad } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import AthleteAside from "./AthleteAside.jsx";

const PLACES = [
  { key: "", label: "Panoramica", icon: LayoutDashboard },
  { key: "report", label: "Report", icon: LineChart },
  { key: "allenamento", label: "Allenamento", icon: Dumbbell, module: "training" },
  { key: "nutrizione", label: "Nutrizione", icon: Salad, module: "nutrition" },
  { key: "note", label: "Note private", icon: NotebookPen },
];

// Toccando il nome nella chat del coach (telefono e tablet): i dati utili per rispondere e le sezioni della scheda,
// senza lasciare la conversazione (Nave 24/12). Sul computer gli stessi dati stanno già accanto.
export default function AthleteSheet({ open, onClose, link, linkId, name, readOnly }) {
  const modules = link.modules;
  return (
    <Sheet open={open} onClose={onClose} title={name || "Atleta"}>
      <nav className="as-places" aria-label="Scheda dell'atleta">
        {PLACES.filter(p => !p.module || !modules || modules.includes(p.module)).map(({ key, label, icon: Icon }) => (
          <Link key={label} to={`/atleti/${link.athlete_id}${key ? `?sezione=${key}` : ""}`}><Icon size={20} strokeWidth={1.75} aria-hidden="true" /><span>{label}</span></Link>
        ))}
      </nav>
      {open && <AthleteAside linkId={linkId} professionalId={link.professional_id} readOnly={readOnly} inCard />}
    </Sheet>
  );
}
