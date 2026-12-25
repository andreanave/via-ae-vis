import { useCallback, useMemo } from "react";
import { Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Building2, Plus, RefreshCw, UserPlus } from "lucide-react";
import { useAssist } from "../../lib/assist.jsx";
import { useAuth } from "../auth/AuthProvider.jsx";
import { personFlags } from "../../lib/masterConsole.js";
import Band from "../../ui/Band.jsx";
import OverviewPage from "./OverviewPage.jsx";
import PeoplePage from "./PeoplePage.jsx";
import InvitesPage from "./InvitesPage.jsx";
import FeesSection from "./FeesSection.jsx";
import StudiosPage from "./StudiosPage.jsx";
import ContentPanel from "./ContentPanel.jsx";
import AiPanel from "./AiPanel.jsx";
import NoticesPage from "./NoticesPage.jsx";
import ChecksPage from "./ChecksPage.jsx";
import SystemPage from "./SystemPage.jsx";
import LogPage from "./LogPage.jsx";
import { logViewAs, useMasterData } from "./masterApi.js";

// Ogni sezione ha il suo indirizzo (/gestione/persone/…), così il menu, «Indietro» e i link funzionano da soli.
const SECTIONS = {
  "": ["Panoramica", "Come va la piattaforma e cosa c'è da sistemare."],
  persone: ["Persone", "Atleti e coach: con chi lavorano, quando usano l'app e le azioni sull'account."],
  inviti: ["Inviti e avvio", "Chi è stato invitato e a che punto è l'avvio di ogni atleta."],
  quote: ["Quote", "Scadenze segnate a mano da te o dai coach. L'app non incassa e gli atleti non le vedono."],
  studi: ["Studi", "Nome, logo, colori e coach di ogni studio. Chi non ha uno studio vede il marchio della piattaforma."],
  contenuti: ["Contenuti", "Alimenti da verificare e, per ogni coach, esercizi, ricette e palestre."],
  ia: ["IA", "Chi può usarla, i limiti e i consumi."],
  avvisi: ["Avvisi", "Una comunicazione della piattaforma, per esempio una novità o una manutenzione."],
  controlli: ["Controlli", "Cose che non tornano tra accessi, coach, studi e registrazioni."],
  sistema: ["Stato del sistema", "Notifiche, collegamenti, spazio usato e lavori automatici."],
  registro: ["Registro", "Tutte le operazioni fatte da qui, con data e ora."],
};
const OLD = { catalogo: "contenuti", collegamenti: "sistema", panoramica: "" }; // vecchi link con ?sez=

// Gestione della piattaforma, per il super amministratore: persone, inviti, quote, studi, contenuti e sistema.
// Niente coaching: per aiutare qualcuno si apre l'app come la vede lui («Vedi come», sola lettura).
export default function MasterConsole() {
  const { user } = useAuth();
  const { start } = useAssist();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [section = "", item = null] = (useParams()["*"] || "").split("/").filter(Boolean);
  const { data, error, reload } = useMasterData();
  const flags = useMemo(() => (data ? personFlags({ links: data.links, programs: data.x.programs, plans: data.x.plans }) : {}), [data]);

  const go = useCallback((sez = "", { filter, item: id } = {}) =>
    navigate(`/gestione${sez ? `/${sez}` : ""}${id ? `/${id}` : ""}${filter && filter !== "all" ? `?filtro=${filter}` : ""}`), [navigate]);
  const openPerson = useCallback(id => navigate(`/gestione/persone/${id}`), [navigate]);
  const assist = (person, to = "/") => {
    // La riga nel registro si scrive prima: dentro «Vedi come» tutte le scritture sono bloccate.
    logViewAs(person.id).catch(() => {});
    start({ id: person.id, full_name: person.full_name, nickname: person.nickname, role: person.role });
    navigate(to);
  };

  const old = params.get("sez");
  if (old !== null) return <Navigate to={`/gestione/${OLD[old] ?? old}`.replace(/\/$/, "")} replace />;
  if (!SECTIONS[section]) return <Navigate to="/gestione" replace />;
  const [title, sub] = SECTIONS[section];
  const invite = kind => go("inviti", { item: kind });

  const actions = {
    "": <InviteButtons onInvite={invite} />,
    persone: <InviteButtons onInvite={invite} />,
    inviti: <InviteButtons onInvite={invite} />,
    quote: <button type="button" className="btn sm on-band primary" onClick={() => go("quote", { item: "nuova" })}><Plus size={18} strokeWidth={1.75} aria-hidden="true" />Nuova quota</button>,
    studi: <button type="button" className="btn sm on-band primary" onClick={() => go("studi", { item: "nuovo" })}><Building2 size={18} strokeWidth={1.5} aria-hidden="true" />Nuovo studio</button>,
    controlli: <button type="button" className="btn sm on-band" onClick={reload}><RefreshCw size={18} strokeWidth={1.5} aria-hidden="true" />Ricontrolla</button>,
    sistema: <button type="button" className="btn sm on-band" onClick={reload}><RefreshCw size={18} strokeWidth={1.5} aria-hidden="true" />Aggiorna</button>,
  }[section];
  const props = { data, flags, selfId: user.id, item, onGo: go, onOpen: openPerson, onAssist: assist, onChanged: reload };

  return (
    <section className={`hf-page hf-flow wide master gx gx-${section || "panoramica"}`}>
      <Band title={title} sub={sub} actions={actions} />
      <div className="hf-cards gx-body">
        {error && <div className="notice warning" role="status">{error}</div>}
        {!data && <p className="muted">Caricamento…</p>}
        {data && section === "" && <OverviewPage {...props} />}
        {data && section === "persone" && <PeoplePage {...props} />}
        {data && section === "inviti" && <InvitesPage {...props} />}
        {data && section === "quote" && <FeesSection {...props} />}
        {data && section === "studi" && <StudiosPage {...props} />}
        {data && section === "contenuti" && <ContentPanel {...props} />}
        {data && section === "ia" && <AiPanel data={data} />}
        {data && section === "avvisi" && <NoticesPage {...props} />}
        {data && section === "controlli" && <ChecksPage {...props} />}
        {data && section === "sistema" && <SystemPage {...props} />}
        {data && section === "registro" && <LogPage {...props} />}
      </div>
    </section>
  );
}

const InviteButtons = ({ onInvite }) => (
  <>
    <button type="button" className="btn sm on-band" onClick={() => onInvite("coach")}><UserPlus size={18} strokeWidth={1.5} aria-hidden="true" />Invita un coach</button>
    <button type="button" className="btn sm on-band" onClick={() => onInvite("autonomo")}><UserPlus size={18} strokeWidth={1.5} aria-hidden="true" />Atleta autonomo</button>
    <button type="button" className="btn sm on-band primary" onClick={() => onInvite("atleta")}><UserPlus size={18} strokeWidth={1.5} aria-hidden="true" />Invita un atleta</button>
  </>
);
