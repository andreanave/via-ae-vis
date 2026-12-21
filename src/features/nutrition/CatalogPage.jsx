import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import FoodSearch from "./FoodSearch.jsx";
import AddFoodForm from "./AddFoodForm.jsx";
import FoodDetail from "./FoodDetail.jsx";
import FoodUse from "./FoodUse.jsx";
import Band from "../../ui/Band.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import Sheet from "../../ui/Sheet.jsx";
import { useActor } from "../../lib/assist.jsx";
import { loadActivePlanCached } from "./nutritionApi.js";

// Catalogo alimentare comune. Per il coach: cercare un prodotto, vederne i valori e la fonte, aggiungerne uno nuovo.
// Per l'atleta (Nave 8/12) è "Alimenti": cerchi o scansioni, tocchi e vedi in quali pasti del tuo piano puoi usarlo;
// valori e fonte restano a un tocco, sotto.
export default function CatalogPage() {
  const actor = useActor();
  const athlete = actor.role === "athlete";
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(null);
  const [title, setTitle] = useState("");
  const [adding, setAdding] = useState(null);
  const [prefill, setPrefill] = useState(null);
  const [added, setAdded] = useState(false);
  const [plan, setPlan] = useState(null);
  useEffect(() => {
    if (!athlete) return undefined;
    let active = true;
    loadActivePlanCached(actor.id).then(p => active && setPlan(p)).catch(() => {});
    return () => { active = false; };
  }, [athlete, actor.id]);

  const search = (
    <FoodSearch hints={athlete} plan={plan} startScanning={params.get("scan") === "1"} selectedId={selected} onPick={f => { setSelected(f.id); setTitle([f.name, f.brand].filter(Boolean).join(" · ")); setAdded(false); }}
      onAdd={(name, data) => { setAdding(name); setPrefill(data || null); setAdded(false); }} />
  );
  const form = (
    <div className="editor-card narrow-card">
      <h2>Nuovo prodotto</h2>
      <AddFoodForm initialName={adding} prefill={prefill}
        onPick={f => { setAdding(null); setSelected(f.id); setTitle(f.name || ""); }}
        onDone={id => { setAdding(null); if (id) { setSelected(id); setTitle(""); setAdded(true); } }} />
    </div>
  );

  if (athlete) return (
    <section className="hf-page hf-flow food-finder">
      <Band back={{ to: "/alimentazione", label: "Il tuo piano" }} eyebrow="Alimenti" title="Dove lo uso?"
        sub="Cerca o scansiona un alimento: sotto ogni risultato vedi che macro porta e dove entra nel tuo piano. Funziona anche offline." />
      {added && <div className="notice success" role="status">Prodotto aggiunto: puoi già usarlo.</div>}
      {adding !== null ? form : search}
      <Sheet open={Boolean(selected) && adding === null} onClose={() => setSelected(null)} title={title || "Dove lo uso?"}>
        {selected && (
          <div className="stack food-use-sheet">
            <FoodUse foodId={selected} />
            <details className="food-values">
              <summary>Valori per 100 g e fonte</summary>
              <FoodDetail id={selected} />
            </details>
          </div>
        )}
      </Sheet>
    </section>
  );

  return (
    <section className="hf-page hf-flow wide">
      <Band eyebrow="Tabelle CREA e prodotti di marca" title="Catalogo alimenti"
        sub="Alimenti generici dalle tabelle CREA e prodotti di marca inseriti da atleti e coach."
        actions={adding === null && <button type="button" className="btn sm on-band primary" onClick={() => { setSelected(null); setAdding(""); setPrefill(null); setAdded(false); }}><Plus size={16} strokeWidth={2} aria-hidden="true" />Nuovo prodotto</button>} />
      {added && <div className="notice success" role="status">Prodotto aggiunto: puoi già usarlo.</div>}
      {adding !== null ? form : (
        <SplitView open={Boolean(selected)} onClose={() => setSelected(null)} title="Valori per 100 g" width={460}
          placeholder="Cerca un alimento e scegline uno: qui vedi valori, etichetta e fonte." detail={selected && <FoodDetail key={selected} id={selected} />}>
          <div className="hf-card food-box">{search}</div>
        </SplitView>
      )}
    </section>
  );
}
