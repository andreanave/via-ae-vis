import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { inviteLink } from "../../lib/format.js";
import { daysUntil } from "../../lib/overview.js";
import { seenAt, setupProgress, since } from "../../lib/masterConsole.js";
import Menu from "../../ui/Menu.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import InviteBuilder from "./InviteBuilder.jsx";
import SoloSwitch from "./SoloSwitch.jsx";
import SetupSteps from "./SetupSteps.jsx";
import { Notice, PersonCell, Pill, Tabs, nameMap, useAction } from "./parts.jsx";
import { renewInvite, revokeInvite } from "./masterApi.js";

const expiry = i => { const d = daysUntil(i.expires_at); return d <= 0 ? ["bad", "Scaduto"] : d === 1 ? ["idle", "Scade domani"] : ["ok", `Ancora ${d} giorni`]; };

const KIND = { professional: "Coach", athlete: "Atleta", solo: "Atleta autonomo" };

// Inviti e avvio: dal link mandato alla prima attività nell'app. /gestione/inviti/atleta e /coach aprono il modulo.
export default function InvitesPage({ data, item, onGo, onOpen, onChanged }) {
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const setup = params.get("filtro") === "setup";
  const { busy, notice, setNotice, run } = useAction(onChanged);
  const [all, setAll] = useState(false);
  const names = nameMap(data.people);
  const byId = Object.fromEntries(data.people.map(p => [p.id, p]));
  const studio = id => { const s = data.studios.find(x => x.id === id); return s ? s.brand_name || s.name : ""; };

  const starts = data.links.filter(l => l.status === "active" && !l.pause_state && byId[l.athlete_id] && !byId[l.athlete_id].is_demo && !byId[l.athlete_id].suspended_at)
    .map(l => ({ id: l.id, link: l, person: byId[l.athlete_id], progress: setupProgress(l, byId[l.athlete_id], data.x) }));
  const open = starts.filter(s => s.progress.next);
  const shown = all ? starts : open;
  const kind = item === "coach" ? "professional" : item === "atleta" ? "athlete" : item === "autonomo" ? "solo" : null;

  const copy = async i => {
    try { await navigator.clipboard.writeText(inviteLink(i.token)); setNotice({ tone: "success", text: `Link per ${i.full_name || i.email} copiato.` }); }
    catch { setNotice({ tone: "error", text: "Non riesco a copiare il link da questo browser." }); }
  };
  const inviteMenu = i => (
    <Menu label={`Azioni per l'invito di ${i.full_name || i.email}`} items={[
      { label: "Rinnova per 7 giorni", icon: RefreshCw, onSelect: () => run(() => renewInvite(i.id), "Rinnovato: lo stesso link vale altri 7 giorni.") },
      "-",
      { label: "Togli l'invito", icon: Trash2, danger: true, onSelect: () => run(() => revokeInvite(i.id), "Invito tolto: il link non funziona più.") },
    ]} />
  );
  const forWhom = i => (i.kind === "solo" ? "senza coach né studio" : i.kind === "professional"
    ? [studio(i.studio_id) ? `${i.studio_role === "owner" ? "titolare di " : ""}${studio(i.studio_id)}` : "Senza studio", i.with_demo && "con atleta di prova"].filter(Boolean).join(", ")
    : `con ${names[i.invited_by] || "un coach"}`);
  const mainAction = i => (expiry(i)[0] === "bad"
    ? <button type="button" className="btn secondary sm" disabled={busy} onClick={() => run(() => renewInvite(i.id), "Rinnovato: lo stesso link vale altri 7 giorni.")}><RefreshCw size={16} strokeWidth={1.75} aria-hidden="true" />Rinnova</button>
    : <button type="button" className="btn secondary sm" onClick={() => copy(i)}><Copy size={16} strokeWidth={1.75} aria-hidden="true" />Copia il link</button>);

  return (
    <SplitView open={Boolean(kind)} width={440} title={kind === "professional" ? "Invita un coach" : kind === "solo" ? "Invita un atleta autonomo" : "Invita un atleta"} onClose={() => onGo("inviti")}
      detail={kind && <InviteBuilder key={kind} kind={kind} data={data} onChanged={onChanged} onClose={() => onGo("inviti")} />}>
      <Tabs label="Cosa mostrare" value={setup ? "setup" : "open"} onChange={v => navigate(`/gestione/inviti${v === "setup" ? "?filtro=setup" : ""}`, { replace: true })}
        options={[["open", "Inviti da accettare", data.invites.length], ["setup", "Avvio degli atleti", open.length]]} />
      <Notice notice={notice} />
      {!setup && <SoloSwitch />}
      {!setup && (
        <DataTable label="Inviti da accettare" rows={data.invites} defaultSort={{ key: "expires", dir: "asc" }}
          empty="Nessun invito in attesa. Quando inviti qualcuno lo ritrovi qui finché non entra."
          columns={[
            { key: "name", label: "Persona", sort: i => i.full_name || i.email, render: i => <span className="gx-cell"><strong>{i.full_name || i.email}</strong>{i.full_name && <small>{i.email}</small>}</span> },
            { key: "kind", label: "Invito", sort: i => i.kind, render: i => <span className="gx-cell">{KIND[i.kind] || "Atleta"}<small>{forWhom(i)}</small></span> },
            { key: "expires", label: "Validità", sort: i => i.expires_at, render: i => <Pill tone={expiry(i)[0]}>{expiry(i)[1]}</Pill> },
            { key: "act", label: "", align: "right", render: i => <span className="gx-acts">{mainAction(i)}{inviteMenu(i)}</span> },
          ]}
          renderCard={i => (
            <div className="gx-card col">
              <div className="gx-card-top"><span className="gx-cell"><strong>{i.full_name || i.email}</strong><small>{KIND[i.kind] || "Atleta"}, {forWhom(i)}</small></span><Pill tone={expiry(i)[0]}>{expiry(i)[1]}</Pill></div>
              <span className="gx-acts">{mainAction(i)}{inviteMenu(i)}</span>
            </div>
          )} />
      )}
      {setup && (
        <>
          <DataTable label="Avvio degli atleti" rows={shown} onOpen={s => onOpen(s.person.id)} defaultSort={{ key: "since", dir: "asc" }}
            empty="Nessun avvio in corso: tutti gli atleti stanno già usando l'app."
            columns={[
              { key: "name", label: "Atleta", sort: s => s.person.full_name, render: s => <PersonCell person={s.person} sub={`con ${names[s.link.professional_id]}`} /> },
              { key: "steps", label: "Passi", first: "desc", sort: s => s.progress.count, render: s => <SetupSteps progress={s.progress} compact /> },
              { key: "wait", label: "Adesso", sort: s => s.progress.waiting, render: s => s.progress.waiting },
              { key: "since", label: "Seguito da", from: "desk", sort: s => s.link.started_at, render: s => since(s.link.started_at) },
              { key: "seen", label: "Nell'app", from: "desk", first: "desc", sort: s => seenAt(s.person), render: s => since(seenAt(s.person)) },
            ]}
            renderCard={s => (
              <button type="button" className="gx-card col" onClick={() => onOpen(s.person.id)}>
                <PersonCell person={s.person} sub={`con ${names[s.link.professional_id]}`} />
                <SetupSteps progress={s.progress} compact /><span>{s.progress.waiting}</span>
              </button>
            )} />
          <label className="gx-check"><input type="checkbox" className="check" checked={all} onChange={e => setAll(e.target.checked)} />Mostra anche chi ha finito l'avvio</label>
        </>
      )}
    </SplitView>
  );
}
