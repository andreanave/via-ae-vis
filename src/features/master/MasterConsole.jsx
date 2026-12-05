import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { UserPlus } from "lucide-react";
import { useAssist } from "../../lib/assist.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import InviteForm from "../coach/InviteForm.jsx";
import FoodReview from "./FoodReview.jsx";
import StudioManager from "./StudioManager.jsx";
import MasterOverview from "./MasterOverview.jsx";
import PeoplePanel from "./PeoplePanel.jsx";
import PersonSheet from "./PersonSheet.jsx";
import ConnectionsPanel from "./ConnectionsPanel.jsx";
import { useMasterData } from "./masterApi.js";

const SECTIONS = [
  ["panoramica", "Panoramica"],
  ["persone", "Persone"],
  ["studi", "Studi"],
  ["collegamenti", "Collegamenti"],
  ["catalogo", "Catalogo"],
];

// Console del master: il gestore della piattaforma. Studi, coach, atleti, rapporti, collegamenti e catalogo.
// Niente coaching quotidiano: per aiutare qualcuno si apre l'app come la vede lui ("Vedi come", sola lettura).
export default function MasterConsole() {
  const { user } = useAuth();
  const { start } = useAssist();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const section = SECTIONS.some(([k]) => k === params.get("sez")) ? params.get("sez") : "panoramica";
  const [filter, setFilter] = useState("all");
  const [personId, setPersonId] = useState(null);
  const [inviting, setInviting] = useState(false);
  const { data, error, reload } = useMasterData();

  const go = (sez, opts = {}) => {
    if (opts.filter) setFilter(opts.filter);
    setParams(sez === "panoramica" ? {} : { sez }, { replace: true });
  };
  const assist = person => {
    start({ id: person.id, full_name: person.full_name, role: person.role });
    navigate("/");
  };
  const person = data?.people.find(p => p.id === personId) || null;
  const accounts = data ? data.people.filter(p => p.id !== user.id).length : null;

  return (
    <section className="hf-page hf-flow wide master">
      <Band eyebrow="Gestione della piattaforma" title="Gestione"
        sub={accounts !== null ? `${accounts} account · ${data.studios.length} ${data.studios.length === 1 ? "studio" : "studi"}` : undefined}
        actions={(
          <button className="btn sm on-band" type="button" onClick={() => setInviting(true)}>
            <UserPlus size={18} strokeWidth={1.5} aria-hidden="true" />Invita un coach
          </button>
        )}>
        <div className="seg master-tabs" role="tablist" aria-label="Sezioni della gestione">
          {SECTIONS.map(([key, label]) => (
            <button key={key} type="button" role="tab" className="seg-btn" aria-selected={section === key} onClick={() => go(key)}>{label}</button>
          ))}
        </div>
      </Band>

      <div className="hf-cards master-body">
      {error && <div className="notice warning" role="status">{error}</div>}
      {!data && <p className="muted">Caricamento…</p>}

      {data && section === "panoramica" && <MasterOverview data={data} selfId={user.id} onGo={go} />}
      {data && section === "persone" && (
        <PeoplePanel data={data} selfId={user.id} filter={filter} onFilter={setFilter} onOpen={setPersonId} onChanged={reload} />
      )}
      {data && section === "studi" && <StudioManager data={data} onChanged={reload} onOpen={setPersonId} />}
      {data && section === "collegamenti" && <ConnectionsPanel data={data} selfId={user.id} onOpen={setPersonId} onRefresh={reload} />}
      {section === "catalogo" && <FoodReview />}
      </div>

      <PersonSheet person={person} data={data} onClose={() => setPersonId(null)} onAssist={assist} onChanged={reload} onOpen={setPersonId} />

      <Sheet open={inviting} onClose={() => setInviting(false)} title="Invita un coach">
        <InviteForm kind="professional" onDone={() => { setInviting(false); reload(); }} />
      </Sheet>
    </section>
  );
}
