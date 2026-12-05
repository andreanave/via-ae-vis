import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ChefHat, ChevronRight, CookingPot, Droplets, Luggage, Package, Scale, ShoppingBasket, Snowflake, Wheat } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, shortDay } from "../../lib/kitchen/planDays.js";
import { prepStatus } from "../../lib/kitchen/mealPrep.js";
import { tomorrowTips } from "../../lib/kitchen/tomorrow.js";
import { loadLatestList } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";
import { awayKey, readAway, writeAway } from "./away.js";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";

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

// Cucina dell'atleta: tre strade grandi (meal prep, spesa, crudo e cotto) e cosa preparare stasera.
export default function KitchenHome() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const [list, setList] = useState(undefined);
  const [tomorrowOpen, setTomorrowOpen] = useState(false);
  useEffect(() => { loadLatestList(actor.id).then(setList).catch(() => setList(null)); }, [actor.id]);

  const head = <Band back={{ to: "/alimentazione", label: "Alimentazione" }} eyebrow="Il tuo assistente" title="Cucina" />;
  if (k.loading) return <section className="hf-page hf-flow kitchen">{head}<p className="muted">Caricamento…</p></section>;
  const tomorrow = addDays(k.today, 1);
  const prep = k.preps?.[0];
  const status = prep ? prepStatus(prep, k.logs, k.today) : null;
  const open = list?.items?.filter(i => !i.checked).length;
  const tiles = [
    k.content && { to: prep ? `/cucina/prep/${prep.id}` : "/cucina/prep", icon: Package, title: prep ? "Meal prep in corso" : "Meal prep",
      detail: prep ? `${status.left} su ${status.total} porzioni${status.freeze.length ? ` · ${status.freeze.length} da congelare` : ""}` : "Scegli pasti e alimenti, cucina in una volta" },
    k.content && { to: "/cucina/spesa", icon: ShoppingBasket, title: "Spesa",
      detail: list ? (open ? `${open} da prendere` : "Tutto preso") : "Dai pasti che scegli, per reparto" },
    { to: "/cucina/crudo-cotto", icon: Scale, title: "Crudo e cotto", detail: "Registra le tue pesate" },
  ].filter(Boolean);

  return (
    <section className="hf-page hf-flow kitchen">
      {head}
      <div className="kitchen-grid">
        {tiles.map(t => (
          <Link key={t.to} to={t.to} className="hf-tile">
            <span className="hf-head-icon" aria-hidden="true"><t.icon size={16} strokeWidth={2} /></span>
            <strong>{t.title}</strong><small>{t.detail}</small>
          </Link>
        ))}
        {prep && (
          <Link to="/cucina/prep" className="hf-tile">
            <span className="hf-head-icon alt" aria-hidden="true"><CookingPot size={16} strokeWidth={2} /></span>
            <strong>Nuovo meal prep</strong><small>Un altro blocco di giorni</small>
          </Link>
        )}
      </div>
      {!k.content && <p className="muted">Quando il coach attiva il tuo piano alimentare, qui trovi anche meal prep e lista della spesa.</p>}
      {k.content && (
        <button type="button" className="hf-card tomorrow-card" onClick={() => setTomorrowOpen(true)}>
          <span className="hf-head-icon" aria-hidden="true"><ChefHat size={16} strokeWidth={2} /></span>
          <span className="ios-label"><strong>Stasera per domani</strong><small>Cosa scongelare, mettere in ammollo o preparare · {shortDay(tomorrow)}</small></span>
          <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
        </button>
      )}
      <Sheet open={tomorrowOpen} onClose={() => setTomorrowOpen(false)} title="Stasera per domani">
        {tomorrowOpen && <TomorrowPanel content={k.content} habits={k.habits} yields={k.yields} preps={k.preps} day={tomorrow} avoid={k.avoid} />}
      </Sheet>
    </section>
  );
}

export { awayKey };
