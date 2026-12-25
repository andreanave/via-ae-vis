import { Link } from "react-router-dom";
import { CookingPot, Package, Scale } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { prepStatus } from "../../lib/kitchen/mealPrep.js";
import { useKitchen } from "./useKitchen.js";
import Band from "../../ui/Band.jsx";
import KitchenTabs, { KITCHEN_BACK, KITCHEN_TITLE } from "./KitchenTabs.jsx";
import { ownsModule } from "../../lib/soloState.js";

// "Spesa e meal prep" (Nave 8/12), sezione Meal prep: il meal prep in corso o uno nuovo, la scheda dedicata
// del crudo e cotto. "Stasera per domani" è passato nella Home, tra le cose da fare della sera (Nave 11/12). La spesa è l'altra sezione; le ricette hanno la loro voce.
export default function KitchenHome() {
  const actor = useActor();
  const k = useKitchen(actor.id);

  const head = <Band back={KITCHEN_BACK} eyebrow="Il tuo assistente" title={KITCHEN_TITLE}><KitchenTabs current="prep" /></Band>;
  if (k.loading) return <section className="hf-page hf-flow kitchen">{head}<p className="muted">Caricamento…</p></section>;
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
      {!k.content && <p className="muted">{ownsModule("nutrition") ? "Quando carichi e attivi il tuo piano alimentare" : "Quando il coach attiva il tuo piano alimentare"}, qui trovi anche il meal prep e la lista della spesa.</p>}
    </section>
  );
}

