// Anello di avanzamento (24/12): quanto è fatto su quanto c'è da fare. Il testo va dentro come children;
// l'anello è solo un disegno, quindi il valore va sempre scritto anche accanto.
export default function Ring({ value = 0, total = 1, size = 48, stroke = 5, className = "", children }) {
  const r = (size - stroke) / 2, len = 2 * Math.PI * r;
  const part = total > 0 ? Math.max(0, Math.min(1, value / total)) : 0;
  return (
    <span className={`ring${part >= 1 ? " full" : ""}${className ? ` ${className}` : ""}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox={`0 0 ${size} ${size}`} width={size} height={size}>
        <circle className="ring-track" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke} />
        {part > 0 && <circle className="ring-value" cx={size / 2} cy={size / 2} r={r} strokeWidth={stroke}
          strokeDasharray={`${(len * part).toFixed(1)} ${len.toFixed(1)}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />}
      </svg>
      {children && <span className="ring-in">{children}</span>}
    </span>
  );
}
