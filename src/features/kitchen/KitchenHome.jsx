import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChefHat, CookingPot, Droplets, Luggage, Package, Scale, Snowflake, Wheat } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays } from "../../lib/kitchen/planDays.js";
import { prepStatus } from "../../lib/kitchen/mealPrep.js";
import { tomorrowTips } from "../../lib/kitchen/tomorrow.js";
import { useKitchen } from "./useKitchen.js";
import { awayKey, readAway, writeAway } from "./away.js";
import Band from "../../ui/Band.jsx";
import KitchenTabs, { KITCHEN_BACK, KITCHEN_TITLE } from "./KitchenTabs.jsx";

const TIP_ICON = { thaw: Snowflake, soak: Droplets, prep: Package, cook: CookingPot, pack: Luggage, oats: Wheat };

export function TomorrowPanel({ content, habits, yields, preps, day, avoid = null, compact = false }) {
  const [away, setAway] = useState(() => readAway(day));
  useEffect(() => setAway(readAway(day)), [day]);
  const { tips, label, dayType } = useMemo(
    () => tomorrowTips({ content, day, habits, personal: yields, preps, away, avoid }), [content, day, habits, yields, preps, away, avoid]);
  if (!dayType) return null;
  const meals = [...new Set(dayType.meals.map(m => m.name))];
  const toggle = name => {
    const k = name.trim().toLowerCase();
    const next = new Set(away);
    next.has(k) ? next.delete(k) : next.add(k);
    writeAway(day, next);
    setAway(next);
  };
  const shown = compact ? tips.slice(0, 3) : tips;
  return (
    <section className="panel kitchen-tomorrow" aria-label="Stasera per domani">
      <div className="section-head">
        <h2 className="panel-title">Stasera per domani</h2>
        <span className="eyebrow">{label} · giorno {dayType.key}</span>
      </div>
      {shown.length === 0 && <p className="muted">Domani non c'è niente da preparare in anticipo.</p>}
      <ul className="kitchen-tips">
        {shown.map(t => {
          const Icon = TIP_ICON[t.kind] || ChefHat;
          return (
            <li key={t.id}>
              <span className="row-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.5} /></span>
              <div><strong>{t.title}</strong><small>{t.detail}</small></div>
            </li>
          );
        })}
      </ul>
      {compact && tips.length > shown.length && <Link to="/cucina" className="btn link">Vedi tutto ({tips.length})</Link>}
      {!compact && (
        <div className="kitchen-away">
          <span className="muted">Domani mangi fuori casa?</span>
          <div className="chips">
            {meals.map(m => (
              <button key={m} type="button" className={`chip${away.has(m.trim().toLowerCase()) ? " on" : ""}`}
                aria-pressed={away.has(m.trim().toLowerCase())} onClick={() => toggle(m)}>{m}</button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

// "Spesa e meal prep" (Nave 8/12), sezione Meal prep: il meal prep in corso o uno nuovo, la scheda dedicata
// del crudo e cotto e cosa preparare stasera per domani. La spesa è l'altra sezione; le ricette hanno la loro voce.
export default function KitchenHome() {
  const actor = useActor();
  const k = useKitchen(actor.id);

  const head = <Band back={KITCHEN_BACK} eyebrow="Il tuo assistente" title={KITCHEN_TITLE}><KitchenTabs current="prep" /></Band>;
  if (k.loading) return <section className="hf-page hf-flow kitchen">{head}<p className="muted">Caricamento…</p></section>;
  const tomorrow = addDays(k.today, 1);
  const prep = k.preps?.[0];
  const status = prep ? prepStatus(prep, k.logs, k.today) : null;
  const tiles = [
    k.content && { to: prep ? `/cucina/prep/${prep.id}` : "/cucina/prep", icon: Package, title: prep ? "Meal prep in corso" : "Meal prep",
      detail: prep ? `${status.left} su ${status.total} porzioni${status.freeze.length ? ` · ${status.freeze.length} da congelare` : ""}` : "Scegli pasti e alimenti, cucina in una volta" },
    k.content && prep && { to: "/cucina/prep", icon: CookingPot, alt: true, title: "Nuovo meal prep", detail: "Un altro blocco di giorni" },
    { to: "/cucina/crudo-cotto", icon: Scale, title: "Crudo e cotto", detail: "Pesi da crudo e da cotto, per le tue porzioni" },
  ].filter(Boolean);

  return (
    <section className="hf-page hf-flow kitchen">
      {head}
      <div className="kitchen-grid">
        {tiles.map((t, i) => (
          <Link key={t.title} to={t.to} className={`hf-tile${i > 0 && i === tiles.length - 1 && (tiles.length - 1) % 2 ? " wide" : ""}`}>
            <span className={`hf-head-icon${t.alt ? " alt" : ""}`} aria-hidden="true"><t.icon size={16} strokeWidth={2} /></span>
            <strong>{t.title}</strong><small>{t.detail}</small>
          </Link>
        ))}
      </div>
      {!k.content && <p className="muted">Quando il coach attiva il tuo piano alimentare, qui trovi anche il meal prep e la lista della spesa.</p>}
      {k.content && <TomorrowPanel content={k.content} habits={k.habits} yields={k.yields} preps={k.preps} day={tomorrow} avoid={k.avoid} />}
    </section>
  );
}

export { awayKey };
