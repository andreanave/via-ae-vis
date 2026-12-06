import { useState } from "react";
import { useSearchParams } from "react-router-dom";
import FoodSearch from "./FoodSearch.jsx";
import AddFoodForm from "./AddFoodForm.jsx";
import FoodDetail from "./FoodDetail.jsx";
import LinkToPlan from "./LinkToPlan.jsx";
import Band from "../../ui/Band.jsx";

// Catalogo alimentare comune: cercare un prodotto, vederne i valori e la fonte, aggiungerne uno nuovo.
export default function CatalogPage() {
  const [params] = useSearchParams();
  const [selected, setSelected] = useState(null);
  const [adding, setAdding] = useState(null);
  const [prefill, setPrefill] = useState(null);
  const [added, setAdded] = useState(false);

  return (
    <section className="hf-page hf-flow wide">
      <Band eyebrow="Tabelle CREA e prodotti di marca" title="Catalogo alimenti"
        sub="Alimenti generici dalle tabelle CREA e prodotti di marca inseriti da atleti e coach." />
      {added && <div className="notice success" role="status">Prodotto aggiunto: puoi già usarlo.</div>}
      {adding !== null ? (
        <div className="editor-card narrow-card">
          <h2>Nuovo prodotto</h2>
          <AddFoodForm initialName={adding} prefill={prefill}
            onPick={f => { setAdding(null); setSelected(f.id); }}
            onDone={id => { setAdding(null); if (id) { setSelected(id); setAdded(true); } }} />
        </div>
      ) : (
        <div className="split">
          <FoodSearch startScanning={params.get("scan") === "1"} selectedId={selected} onPick={f => { setSelected(f.id); setAdded(false); }} onAdd={(name, data) => { setAdding(name); setPrefill(data || null); setAdded(false); }} />
          {selected && <div className="editor-card split-detail"><FoodDetail id={selected}><LinkToPlan foodId={selected} /></FoodDetail></div>}
        </div>
      )}
    </section>
  );
}
