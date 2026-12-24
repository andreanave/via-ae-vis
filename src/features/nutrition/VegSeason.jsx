import { useState } from "react";
import { MONTHS, arriving, findProduce, freshNow, searchProduce, seasonLabel, toMonth } from "../../lib/seasons.js";
import { VEGETABLES } from "../../lib/produceData.js";

const comma = v => String(v).replace(".", ",");
const INITIAL = MONTHS.map(m => m[0].toUpperCase());

// Un ortaggio come un campione di colore: il suo colore vero, il nome, fino a quando si trova e i mesi dell'anno.
// Un tocco apre come cucinarlo e i valori per 100 g.
function VegCard({ veg, month, open, onToggle }) {
  return (
    <li className={`vs-card${open ? " open" : ""}`} style={{ "--vs": veg.color }}>
      <button type="button" className="vs-main" aria-expanded={open} onClick={onToggle}>
        <span className="vs-swatch" aria-hidden="true" />
        <span className="vs-text"><strong>{veg.name}</strong><small>{seasonLabel("veg", veg, month)}</small></span>
        {veg.months.length > 0 && (
          <span className="vs-year" aria-hidden="true">
            {INITIAL.map((l, i) => <i key={MONTHS[i]} className={`${veg.months.includes(i + 1) ? "vs-on" : ""}${i + 1 === month ? " vs-now" : ""}`} />)}
          </span>
        )}
      </button>
      {open && (
        <div className="vs-more">
          <p>{veg.ways.join(" · ")}</p>
          {veg.kcal !== null && <p className="num">{veg.kcal} kcal e {comma(veg.fiber)} g di fibre per 100 g, da cruda</p>}
          {veg.legume && <p>È un legume: porta più carboidrati e proteine delle altre verdure.</p>}
          <p className="num">Porzione standard: {veg.leaf ? "80" : veg.legume ? "150" : "200"} g da cruda</p>
        </div>
      )}
    </li>
  );
}

// Verdura di stagione (rifatta il 24/12): il piano di solito dice solo «1 porzione» o i grammi del pasto, quindi qui
// si sceglie cosa comprare. Le porzioni standard sono quelle CREA e si dice che non vengono dal piano.
export default function VegSeason({ month, now, query, plan }) {
  const [open, setOpen] = useState(null);
  const grid = list => (
    <ul className="vs-grid">
      {list.map(v => <VegCard key={v.name} veg={v} month={month} open={open === v.name} onToggle={() => setOpen(open === v.name ? null : v.name)} />)}
    </ul>
  );
  const fresh = freshNow("veg", month);
  const soon = arriving("veg", month);
  const hits = query ? searchProduce("veg", query).map(n => findProduce("veg", n)) : null;
  return (
    <>
      {plan.length > 0 && (
        <section className="vs-plan" aria-label="Verdura nel tuo piano">
          <h3>Nel tuo piano</h3>
          <ul>{plan.map(p => <li key={p.meal}><span>{p.meal}</span><strong className="num">{p.qty}</strong></li>)}</ul>
          <small>{plan.some(p => /porzion/i.test(p.qty)) ? "Se il piano dice solo «porzione», come riferimento: 200 g di verdura o 80 g di insalata a foglia, pesate da crude. È la porzione standard italiana, non un'indicazione del tuo coach." : "I grammi sono quelli del tuo piano, pesati da cruda se non c'è scritto altro."}</small>
        </section>
      )}
      {hits ? (hits.length ? grid(hits) : <p className="muted" style={{ margin: 0 }}>Nessuna verdura con questo nome.</p>) : (
        <>
          <h3 className="ios-header">{month === now ? "Di stagione adesso" : `Di stagione ${toMonth(month)}`}</h3>
          {grid(fresh)}
          {soon.length > 0 && <><h3 className="ios-header">In arrivo {toMonth((month % 12) + 1)}</h3>{grid(soon)}</>}
          <h3 className="ios-header">Tutto l'anno</h3>
          {grid(VEGETABLES.filter(v => !v.months.length))}
          <small className="muted">Calendario generale italiano: cambia un po' con la zona. Valori CREA 2019.</small>
        </>
      )}
    </>
  );
}
