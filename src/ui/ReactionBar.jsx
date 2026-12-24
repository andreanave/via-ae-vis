import { useEffect, useRef, useState } from "react";
import { SmilePlus } from "lucide-react";
import { REACTIONS } from "../lib/chatTools.js";

// Reazioni sotto un post: quelle già messe (un tocco aggiunge o toglie la mia) e la faccina per sceglierne un'altra.
// first: la reazione sempre a portata di dito, anche quando nessuno l'ha ancora usata.
export default function ReactionBar({ summary, first = "💪", disabled, onReact }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = e => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = e => { if (e.key === "Escape") { e.stopPropagation(); setOpen(false); box.current?.querySelector(".rb-add")?.focus(); } };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    box.current?.querySelector(".rb-pop button")?.focus();
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", key, true); };
  }, [open]);
  const label = e => REACTIONS.find(r => r.emoji === e)?.label || e;
  const list = summary.some(s => s.emoji === first) ? summary : [{ emoji: first, count: 0, mine: false }, ...summary];
  const pick = e => { setOpen(false); onReact(e); };
  return (
    <span className="rb" ref={box}>
      {list.map(s => (
        <button key={s.emoji} type="button" className={`rb-chip${s.mine ? " mine" : ""}`} aria-pressed={s.mine} disabled={disabled} onClick={() => pick(s.emoji)}
          aria-label={`${label(s.emoji)}${s.count ? `, ${s.count}` : ""}`}>
          <span aria-hidden="true">{s.emoji}</span>{s.count > 0 && <span className="num">{s.count}</span>}
        </button>
      ))}
      {!disabled && <button type="button" className="rb-add" aria-expanded={open} aria-label="Scegli una reazione" onClick={() => setOpen(o => !o)}><SmilePlus size={19} strokeWidth={1.75} aria-hidden="true" /></button>}
      {open && (
        <span className="rb-pop" role="group" aria-label="Reazioni">
          {REACTIONS.map(r => <button key={r.emoji} type="button" aria-label={r.label} aria-pressed={summary.some(s => s.emoji === r.emoji && s.mine)} onClick={() => pick(r.emoji)}>{r.emoji}</button>)}
        </span>
      )}
    </span>
  );
}
