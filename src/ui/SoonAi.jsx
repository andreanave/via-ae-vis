import { Sparkles } from "lucide-react";

// Funzioni con l'IA previste ma non ancora attive (Nave 13/12): solo un promemoria visibile, non fanno nulla.
export const SOON_AI = "Prossimamente con l'IA";
export function SoonAiBadge() {
  return <span className="book-badge warn soon-ai"><Sparkles size={11} strokeWidth={2} aria-hidden="true" />{SOON_AI}</span>;
}
// Riga disattivata in un ios-group.
export function SoonAiRow({ icon: Icon = Sparkles, title, hint = "" }) {
  return (
    <div className="ios-row soon" aria-disabled="true">
      <Icon size={18} strokeWidth={2} aria-hidden="true" />
      <span className="ios-label">{title}{hint && <small className="muted">{hint}</small>}</span>
      <SoonAiBadge />
    </div>
  );
}
// Pulsante disattivato con l'etichetta accanto.
export function SoonAiButton({ icon: Icon = Sparkles, children, className = "btn secondary" }) {
  return (
    <span className="soon-ai-btn">
      <button type="button" className={className} disabled aria-describedby={undefined} title={SOON_AI}>
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />{children}
      </button>
      <SoonAiBadge />
    </span>
  );
}
