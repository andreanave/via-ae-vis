import { useEffect, useMemo, useState } from "react";
import { Plus, Scale } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { componentGrams } from "../../lib/substitution.js";
import { foodKey, yieldInfo } from "../../lib/kitchen/yields.js";
import { shortDay } from "../../lib/kitchen/planDays.js";
import { deleteCookingLog, loadCookingLogs, saveCookingLog } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";
import CookingLogSheet from "./CookingLogSheet.jsx";
import Band from "../../ui/Band.jsx";
import SwipeRow from "../../ui/SwipeRow.jsx";

const fmt = v => Number(v).toLocaleString("it-IT", { maximumFractionDigits: 1 });

// Alimenti del piano che si cuociono, con la grammatura cruda più usata.
function planFoods(content) {
  const out = new Map();
  for (const d of content?.dayTypes || []) for (const m of d.meals) for (const g of m.groups) for (const o of g.options) for (const c of o.components) {
    const grams = componentGrams(c);
    if (grams && yieldInfo(c.name) && !out.has(foodKey(c.name))) out.set(foodKey(c.name), { name: c.name, grams });
  }
  return [...out.values()].sort((a, b) => a.name.localeCompare(b.name, "it"));
}

// Crudo e cotto: il diario delle pesate dell'atleta. Nessuna stima: l'atleta scrive quanto pesava da crudo
// e da cotto, quando l'ha cucinato, quante porzioni ha fatto e le note.
export default function RawCookedPage() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const foods = useMemo(() => planFoods(k.content), [k.content]);
  const [logs, setLogs] = useState(undefined);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { loadCookingLogs(actor.id).then(setLogs).catch(() => setLogs([])); }, [actor.id]);
  const readOnly = actor.assisting;

  const save = async values => {
    setBusy(true); setError("");
    try {
      const row = await saveCookingLog(actor.id, values);
      setLogs([row, ...(logs || []).filter(l => l.id !== row.id)].sort((a, b) => b.cooked_on.localeCompare(a.cooked_on)));
      setEditing(null);
    } catch { setError("Non sono riuscito a salvare. Controlla la connessione e riprova."); }
    setBusy(false);
  };
  const remove = async log => {
    setBusy(true);
    try { await deleteCookingLog(log.id); setLogs(logs.filter(l => l.id !== log.id)); setEditing(null); } catch { setError("Non sono riuscito a eliminarla."); }
    setBusy(false);
  };

  return (
    <section className="hf-page hf-flow kitchen">
      <Band back={{ to: "/cucina", label: "Cucina" }} eyebrow="Le tue pesate" title="Crudo e cotto"
        actions={!readOnly && <button type="button" className="icon-btn on-band" aria-label="Registra una cottura" onClick={() => setEditing({})}><Plus size={22} strokeWidth={2} /></button>} />

      {!readOnly && foods.length > 0 && (
        <section className="hf-card" aria-labelledby="rc-quick">
          <h2 id="rc-quick" className="hf-card-title">Hai cucinato?</h2>
          <p className="muted" style={{ margin: 0 }}>Tocca l'alimento, scrivi il peso da crudo e da cotto e salva.</p>
          <div className="chip-row rc-chips">
            {foods.map(f => <button key={f.name} type="button" className="chip" onClick={() => setEditing({ food_name: f.name })}>{f.name}</button>)}
            <button type="button" className="chip" onClick={() => setEditing({})}><Plus size={14} strokeWidth={2} aria-hidden="true" />Altro</button>
          </div>
        </section>
      )}

      {logs === undefined ? <p className="muted">Caricamento…</p> : logs.length === 0 ? (
        <div className="empty-state">
          <Scale size={28} strokeWidth={1.5} aria-hidden="true" />
          <strong>Nessuna pesata ancora</strong>
          <span className="muted">Qui ritrovi le tue cotture: crudo, cotto, porzioni e note.</span>
        </div>
      ) : (
        <>
          <h3 className="ios-header">Le tue cotture</h3>
          <ul className="ios-group swipe-list" aria-label="Le tue cotture">
            {logs.map(l => (
              <li key={l.id} className="swipe-li">
                <SwipeRow disabled={readOnly} actions={[{ label: "Elimina", tone: "danger", onSelect: () => remove(l) }]}>
                  <button type="button" className="ios-row cook-row" disabled={readOnly} onClick={() => setEditing(l)}>
                    <span className="ios-label">
                      <strong>{l.food_name}</strong>
                      <small className="num">{fmt(l.raw_g)} g crudo → {fmt(l.cooked_g)} g cotto{l.method ? ` · ${l.method}` : ""}</small>
                      {l.notes && <small className="cook-note">{l.notes}</small>}
                    </span>
                    <span className="cook-side">
                      <span className="num">{fmt(Math.round(l.cooked_g / l.portions))} g</span>
                      <small>{l.portions > 1 ? `a porzione · ${l.portions}` : "1 porzione"}</small>
                      <small>{shortDay(l.cooked_on)}</small>
                    </span>
                  </button>
                </SwipeRow>
              </li>
            ))}
          </ul>
        </>
      )}

      <CookingLogSheet open={editing !== null} initial={editing} onClose={() => setEditing(null)} onSave={save} onDelete={remove} busy={busy} error={error} />
    </section>
  );
}
