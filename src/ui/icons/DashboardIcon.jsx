// Icona della Dashboard nella barra in basso (Nave 8/12: "un po' bruttina, andrebbe rifatta").
// Due anelli di avanzamento, come la settimana in un colpo d'occhio: stesso tratto e stesse misure delle icone Lucide.
export default function DashboardIcon({ size = 24, strokeWidth = 2, className = "", ...rest }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={`lucide ${className}`.trim()} {...rest}>
      <path d="M12 3a9 9 0 1 1-9 9" />
      <path d="M12 7.5a4.5 4.5 0 1 1-4.5 4.5" />
      <path d="M12 12h.01" />
    </svg>
  );
}
