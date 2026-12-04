import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, ChefHat, ChevronLeft, ChevronRight, CookingPot, Droplets, Luggage, Package, Scale, ShoppingBasket, Snowflake, Wheat } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { addDays, shortDay } from "../../lib/kitchen/planDays.js";
import { prepStatus } from "../../lib/kitchen/mealPrep.js";
import { tomorrowTips } from "../../lib/kitchen/tomorrow.js";
import { loadLatestList } from "./kitchenApi.js";
import { useKitchen } from "./useKitchen.js";
import { awayKey, readAway, writeAway } from "./away.js";

const TIP_ICON = { thaw: Snowflake, soak: Droplets, prep: Package, cook: CookingPot, pack: Luggage, oats: Wheat };

export function TomorrowPanel({ content, habits, yields, preps, day, compact = false }) {
  const [away, setAway] = useState(() => readAway(day));
  useEffect(() => setAway(readAway(day)), [day]);
  const { tips, label, dayType } = useMemo(
    () => tomorrowTips({ content, day, habits, personal: yields, preps, away }), [content, day, habits, yields, preps, away]);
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

function Tile({ to, icon: Icon, title, detail }) {
  return (
    <Link to={to} className="kitchen-tile">
      <span className="row-icon" aria-hidden="true"><Icon size={18} strokeWidth={1.5} /></span>
      <span className="kitchen-tile-text"><strong>{title}</strong><small>{detail}</small></span>
      <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
    </Link>
  );
}

// Cucina dell'atleta: cosa fare stasera, meal prep in corso, lista della spesa, crudo e cotto.
export default function KitchenHome() {
  const actor = useActor();
  const k = useKitchen(actor.id);
  const [list, setList] = useState(undefined);
  useEffect(() => { loadLatestList(actor.id).then(setList).catch(() => setList(null)); }, [actor.id]);

  const head = (
    <div>
      <Link to="/alimentazione" className="back"><ChevronLeft strokeWidth={1.5} aria-hidden="true" />Alimentazione</Link>
      <div className="page-head" style={{ marginTop: "0.5rem" }}>
        <span className="eyebrow">Il tuo assistente</span>
        <h1>Cucina</h1>
      </div>
    </div>
  );
  if (k.loading) return <section className="stack kitchen">{head}<p className="muted">Caricamento…</p></section>;
  if (!k.content) return <section className="stack kitchen">{head}<p className="muted">Quando il coach attiva il tuo piano alimentare, qui trovi meal prep, lista della spesa e pesi da cotto.</p><Tile to="/cucina/crudo-cotto" icon={Scale} title="Crudo e cotto" detail="Converti un peso crudo in cotto e viceversa" /></section>;

  const tomorrow = addDays(k.today, 1);
  const prep = k.preps[0];
  const status = prep ? prepStatus(prep, k.logs, k.today) : null;
  const open = list?.items?.filter(i => !i.checked).length;

  return (
    <section className="stack kitchen">
      {head}
      <TomorrowPanel content={k.content} habits={k.habits} yields={k.yields} preps={k.preps} day={tomorrow} />

      <div className="kitchen-tiles">
        {prep ? (
          <Tile to={`/cucina/prep/${prep.id}`} icon={Package} title={prep.title || "Meal prep"}
            detail={`${status.left} ${status.left === 1 ? "porzione rimasta" : "porzioni rimaste"} su ${status.total} · fino a ${shortDay(status.last)}${status.freeze.length ? ` · ${status.freeze.length} da congelare` : ""}`} />
        ) : (
          <Tile to="/cucina/prep" icon={Package} title="Meal prep" detail="Cucina in una volta i pranzi e le cene dei prossimi giorni" />
        )}
        {prep && <Tile to="/cucina/prep" icon={CookingPot} title="Nuovo meal prep" detail="Prepara un altro blocco di giorni" />}
        <Tile to="/cucina/menu" icon={CalendarDays} title="Menu della settimana" detail="Le scelte del piano che ripetono gli stessi alimenti: spesa più corta" />
        <Tile to="/cucina/spesa" icon={ShoppingBasket} title="Lista della spesa"
          detail={list ? (open ? `${open} ${open === 1 ? "cosa" : "cose"} da prendere · dal ${shortDay(list.start_day)}` : "Tutto preso. Crea quella della prossima settimana") : "Tutto quello che serve per i prossimi giorni, per reparto"} />
        <Tile to="/cucina/crudo-cotto" icon={Scale} title="Crudo e cotto"
          detail={k.yields.length ? `${k.yields.length} ${k.yields.length === 1 ? "resa pesata" : "rese pesate"} da te` : "Quanto pesa da cotto, e quanto crudo ti serve"} />
      </div>
    </section>
  );
}

export { awayKey };
