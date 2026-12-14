import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarDays, UserPlus } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import InviteForm from "./InviteForm.jsx";
import CoachToday from "./CoachToday.jsx";
import AthleteList, { useCoachAthletes } from "./AthleteList.jsx";
import Band from "../../ui/Band.jsx";
import Sheet from "../../ui/Sheet.jsx";
import GroupsSheet from "./GroupsSheet.jsx";
import { loadGroups } from "./announcementsApi.js";

// All'apertura: l'elenco degli atleti, con il numero di cose che aspettano il coach.
// Su schermo largo è la colonna di sinistra della console (come nel design), la scheda si apre accanto.
export default function CoachConsole() {
  const actor = useActor();
  const { athletes, error } = useCoachAthletes(actor.id);
  const [inviting, setInviting] = useState(false);
  const canInvite = !actor.assisting && !inviting;
  // Gruppi di atleti (Nave 11/12): filtro dell'elenco, si creano e modificano da qui o dai Comunicati.
  const [groups, setGroups] = useState([]);
  const [editingGroups, setEditingGroups] = useState(false);
  const reloadGroups = useCallback(() => loadGroups(actor.id).then(setGroups).catch(() => {}), [actor.id]);
  useEffect(() => { reloadGroups(); }, [reloadGroups]);
  const groupProps = { professionalId: actor.id, groups, onGroups: actor.assisting ? undefined : () => setEditingGroups(true) };
  const links = (athletes || []).map(a => ({ linkId: a.linkId, id: a.id, full_name: a.full_name, nickname: a.nickname }))
    .sort((a, b) => (a.full_name || "").localeCompare(b.full_name || "", "it"));

  const empty = athletes?.length === 0 && !error;
  return (
    <section className="coach-split">
      <aside className="coach-aside" aria-label="Elenco atleti">
        <AthleteList athletes={athletes} onInvite={canInvite ? () => setInviting(true) : undefined} {...groupProps} />
      </aside>
      <div className="coach-main">
        <div className="coach-phone-head">
          <Band eyebrow={athletes ? `${athletes.length} ${athletes.length === 1 ? "atleta" : "atleti"}` : "Atleti"} title="I tuoi atleti"
            actions={<>
              {/* Agenda a un tocco anche da telefono, senza aprire il menu (revisione 5/12 sera). */}
              <Link className="btn sm on-band" to="/agenda"><CalendarDays strokeWidth={1.5} aria-hidden="true" />Agenda</Link>
              {canInvite && <button className="btn sm on-band" type="button" onClick={() => setInviting(true)}><UserPlus strokeWidth={1.5} aria-hidden="true" />Invita</button>}
            </>} />
        </div>
        <Sheet open={inviting} onClose={() => setInviting(false)} title="Invita un atleta">
          <InviteForm onDone={() => setInviting(false)} />
        </Sheet>
        <GroupsSheet open={editingGroups} onClose={() => setEditingGroups(false)} professionalId={actor.id} links={links} groups={groups}
          onChanged={reloadGroups} readOnly={actor.assisting} />
        {error && <div className="notice error">{error}</div>}
        {athletes === null && <p className="muted coach-phone-only">Caricamento…</p>}
        {empty && !actor.isMaster && <p className="muted">Nessun atleta collegato. Invita il primo atleta per iniziare.</p>}
        {empty && actor.isMaster && (
          <div className="card">
            <p style={{ marginTop: 0 }}>Come master non segui atleti in prima persona.</p>
            <p className="muted">Per vedere l'app come un coach o un atleta degli studi apri Gestione e scegli «Vedi come».</p>
            <Link className="btn" to="/gestione">Apri Gestione</Link>
          </div>
        )}
        {athletes?.length > 0 && (
          <>
            <div className="coach-phone-only"><AthleteList athletes={athletes} {...groupProps} /></div>
            <div className="coach-pick"><CoachToday professionalId={actor.id} athletes={athletes} /></div>
          </>
        )}
      </div>
    </section>
  );
}
