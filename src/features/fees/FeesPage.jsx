import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { Plus } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import Band from "../../ui/Band.jsx";
import FeesBoard, { feeLinks } from "./FeesBoard.jsx";
import { loadFees } from "./feesApi.js";

// Quote del coach: solo i suoi atleti (/quote). L'app non incassa e gli atleti non le vedono.
export default function FeesPage() {
  const actor = useActor();
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(() => loadFees().then(d => { setData(d); setError(""); }).catch(() => setError("Non riesco a caricare le quote. Riprova tra poco.")), []);
  useEffect(() => { reload(); }, [reload]);
  const links = useMemo(() => feeLinks((data?.links || []).filter(l => l.professional_id === actor.id), (id, l) => (id === l.athlete_id ? l.athlete : l.coach)), [data, actor.id]);
  const setItem = id => setParams(id ? { quota: id } : {}, { replace: true });

  return (
    <section className="hf-page hf-flow wide gx">
      <Band title="Quote" sub="Scadenze segnate a mano. L'app non incassa e gli atleti non le vedono."
        actions={!actor.assisting && <button type="button" className="btn sm on-band primary" onClick={() => setItem("nuova")}><Plus size={18} strokeWidth={1.75} aria-hidden="true" />Nuova quota</button>} />
      <div className="hf-cards gx-body">
        {error && <div className="notice error" role="alert">{error}</div>}
        {!data && !error && <p className="muted">Caricamento…</p>}
        {data && <FeesBoard fees={data.fees} links={links} item={params.get("quota")} onItem={setItem} onChanged={reload} readOnly={actor.assisting} />}
      </div>
    </section>
  );
}
