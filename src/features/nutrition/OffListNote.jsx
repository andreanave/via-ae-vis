import { useState } from "react";
import { Check, Clock } from "lucide-react";
import { estimateGrams, noPortionReason, offList } from "../../lib/seasons.js";
import { isAlone } from "../../lib/soloState.js";

// Frutto fuori dalla frutta consigliata (Nave 23/12): si può mangiare e i grammi ci sono, ma si dice che sono una stima
// e si può chiedere al coach di aggiungerlo all'elenco.
export default function OffListNote({ names, fruits, planned = null }) {
  const [state, setState] = useState({}); // nome -> "busy" | "error"
  const out = names.filter(n => offList(fruits.table, n));
  if (!out.length) return null;
  const run = async (name, fn) => {
    setState(s => ({ ...s, [name]: "busy" }));
    try { await fn(); setState(s => ({ ...s, [name]: null })); } catch { setState(s => ({ ...s, [name]: "error" })); }
  };
  return (
    <div className="fv-off" role="note">
      {out.map(name => {
        const req = fruits.requestFor(name);
        const why = noPortionReason(name);
        const grams = estimateGrams(fruits.table, name);
        return (
          <div key={name} className="fv-off-item">
            <strong>{name}: non è tra la frutta consigliata</strong>
            <p>{why || (planned ? "I grammi sono quelli scritti nel piano per questo pasto." : "I grammi sono una stima dell'app: gli stessi carboidrati di una porzione del tuo elenco.")}</p>
            {req?.status === "pending" && (
              <p className="fv-off-state"><Clock size={16} strokeWidth={2} aria-hidden="true" /><span>Chiesto al coach, in attesa</span>
                {fruits.canAsk && <button type="button" className="btn link" disabled={state[name] === "busy"} onClick={() => run(name, () => fruits.cancel(req))}>Ritira</button>}</p>
            )}
            {req?.status === "declined" && <p className="fv-off-state">Il coach preferisce un frutto del tuo elenco.</p>}
            {!req && !why && fruits.canAsk && !isAlone() && (
              <button type="button" className="btn secondary" disabled={state[name] === "busy"} onClick={() => run(name, () => fruits.ask(name, grams))}>
                <Check size={16} strokeWidth={2} aria-hidden="true" />{state[name] === "busy" ? "Invio…" : "Chiedi se va bene al coach"}
              </button>
            )}
            {state[name] === "error" && <p role="alert">Non riesco a mandarla. Controlla la connessione e riprova.</p>}
          </div>
        );
      })}
    </div>
  );
}
