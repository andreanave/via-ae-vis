import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { BookOpen, LayoutDashboard, Link2, Building2, Sparkles, UserPlus, Users } from "lucide-react";
import { SectionNavContext } from "../../app/sectionNav.jsx";
import { tabOf } from "../../app/sections.js";
import { useAssist } from "../../lib/assist.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import InviteForm from "../coach/InviteForm.jsx";
import ContentPanel from "./ContentPanel.jsx";
import StudioManager from "./StudioManager.jsx";
import MasterOverview from "./MasterOverview.jsx";
import PeoplePanel from "./PeoplePanel.jsx";
import PersonSheet from "./PersonSheet.jsx";
import ConnectionsPanel from "./ConnectionsPanel.jsx";
import AiPanel from "./AiPanel.jsx";
import { useMasterData } from "./masterApi.js";
import { personFlags } from "../../lib/masterConsole.js";

const SECTIONS = [
  ["panoramica", "Panoramica", LayoutDashboard],
  ["persone", "Persone", Users],
  ["studi", "Studi", Building2],
  ["contenuti", "Contenuti", BookOpen],
  ["collegamenti", "Collegamenti", Link2],
  ["ia", "IA", Sparkles],
];
const OLD = { catalogo: "contenuti" }; // vecchi link a ?sez=catalogo

// Console del master: il gestore della piattaforma. Studi, coach, atleti, rapporti, collegamenti e catalogo.
// Niente coaching quotidiano: per aiutare qualcuno si apre l'app come la vede lui ("Vedi come", sola lettura).
export default function MasterConsole() {
  const { user } = useAuth();
  const { start } = useAssist();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = OLD[params.get("sez")] || params.get("sez");
  const section = SECTIONS.some(([k]) => k === asked) ? asked : "panoramica";
  const [filter, setFilter] = useState("all");
  const [personId, setPersonId] = useState(null);
  const [inviting, setInviting] = useState(false);
  const { data, error, reload } = useMasterData();

  const go = (sez, opts = {}) => {
    if (opts.filter) setFilter(opts.filter);
    setParams(sez === "panoramica" ? {} : { sez }, { replace: true });
  };
  const assist = (person, to = "/") => {
    start({ id: person.id, full_name: person.full_name, role: person.role });
    navigate(to);
  };
  const person = data?.people.find(p => p.id === personId) || null;
  const accounts = data ? data.people.filter(p => p.id !== user.id).length : null;
  const flags = data ? personFlags({ links: data.links, programs: data.x.programs, plans: data.x.plans }) : {};
  // Il titolo grande è un menu con le sezioni (come i titoli delle schede dell'atleta): su telefono
  // sostituisce le linguette, che non ci stanno. Su computer restano le linguette.
  const titleNav = {
    sections: [{ tab: tabOf("/gestione"), label: "Gestione", pages: SECTIONS.map(([k, text, icon]) => ({ to: k === "panoramica" ? "/gestione" : `/gestione?sez=${k}`, label: text, icon })) }],
  };
  const label = SECTIONS.find(([k]) => k === section)[1];

  return (
    <section className="hf-page hf-flow wide master">
      <SectionNavContext.Provider value={titleNav}>
      <Band eyebrow="Gestione della piattaforma" title={label}
        sub={accounts !== null ? `${accounts} account · ${data.studios.length} ${data.studios.length === 1 ? "studio" : "studi"}` : undefined}
        actions={(
          <button className="btn sm on-band" type="button" onClick={() => setInviting(true)}>
            <UserPlus size={18} strokeWidth={1.5} aria-hidden="true" />Invita un coach
          </button>
        )}>
        <div className="seg master-tabs" role="tablist" aria-label="Sezioni della gestione">
          {SECTIONS.map(([key, text]) => (
            <button key={key} type="button" role="tab" className="seg-btn" aria-selected={section === key} onClick={() => go(key)}>{text}</button>
          ))}
        </div>
      </Band>
      </SectionNavContext.Provider>

      <div className="hf-cards master-body">
      {error && <div className="notice warning" role="status">{error}</div>}
      {!data && <p className="muted">Caricamento…</p>}

      {data && section === "panoramica" && <MasterOverview data={data} flags={flags} selfId={user.id} onGo={go} />}
      {data && section === "persone" && (
        <PeoplePanel data={data} flags={flags} selfId={user.id} filter={filter} onFilter={setFilter} onOpen={setPersonId} onChanged={reload} />
      )}
      {data && section === "studi" && <StudioManager data={data} onChanged={reload} onOpen={setPersonId} onAssist={assist} />}
      {data && section === "collegamenti" && <ConnectionsPanel data={data} selfId={user.id} onOpen={setPersonId} onRefresh={reload} />}
      {data && section === "contenuti" && <ContentPanel data={data} onOpen={setPersonId} />}
      {data && section === "ia" && <AiPanel data={data} />}
      </div>

      <PersonSheet person={person} data={data} onClose={() => setPersonId(null)} onAssist={assist} onChanged={reload} onOpen={setPersonId} />

      <Sheet open={inviting} onClose={() => setInviting(false)} title="Invita un coach">
        <InviteForm kind="professional" onDone={() => { setInviting(false); reload(); }} />
      </Sheet>
    </section>
  );
}
