import { useNavigate } from "react-router-dom";
import { Copy, RefreshCw, Trash2 } from "lucide-react";
import { inviteLink } from "../../lib/format.js";
import { daysUntil } from "../../lib/overview.js";
import { filterPeople, inviteAddress } from "../../lib/masterConsole.js";
import Menu from "../../ui/Menu.jsx";
import DataTable from "../../ui/desk/DataTable.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import InviteBuilder from "./InviteBuilder.jsx";
import ControllerForm from "../privacy/ControllerForm.jsx";
import SoloSwitch from "./SoloSwitch.jsx";
import { Notice, PeopleTabs, Pill, nameMap, useAction } from "./parts.jsx";
import { renewInvite, revokeInvite } from "./masterApi.js";

const expiry = i => { const d = daysUntil(i.expires_at); return d <= 0 ? ["bad", "Scaduto"] : d === 1 ? ["idle", "Scade domani"] : ["ok", `Ancora ${d} giorni`]; };

const KIND = { professional: "Coach", athlete: "Atleta", solo: "Atleta autonomo" };

// Inviti da accettare, come linguetta di Persone. /gestione/inviti/atleta e /coach aprono il modulo.
export default function InvitesPage({ data, flags, selfId, item, onGo, onChanged }) {
  const navigate = useNavigate();
  const { busy, notice, setNotice, run } = useAction(onChanged);
  const names = nameMap(data.people);
  const studio = id => { const s = data.studios.find(x => x.id === id); return s ? s.brand_name || s.name : ""; };

  const count = filter => filterPeople(data.people, { filter, links: data.links, selfId, flags }).length;
  const kind = item === "coach" ? "professional" : item === "atleta" ? "athlete" : item === "autonomo" ? "solo" : null;

  const copy = async i => {
    try { await navigator.clipboard.writeText(inviteLink(i.token, inviteAddress(i, data))); setNotice({ tone: "success", text: `Link per ${i.full_name || i.email || "Link aperto"} copiato.` }); }
    catch { setNotice({ tone: "error", text: "Non riesco a copiare il link da questo browser." }); }
  };
  const inviteMenu = i => (
    <Menu label={`Azioni per l'invito di ${i.full_name || i.email || "Link aperto"}`} items={[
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
      <PeopleTabs value="invites" onChange={v => v !== "invites" && navigate(`/gestione/persone${v === "all" ? "" : `?filtro=${v}`}`, { replace: true })}
        counts={{ all: count("all"), athlete: count("athlete"), professional: count("professional"), invites: data.invites.length }} />
      <Notice notice={notice} />
      <SoloSwitch />
      <details className="gx-more boxed">
        <summary><span>Titolare dei dati di chi usa l'app da solo</span></summary>
        <ControllerForm />
      </details>
      <DataTable label="Inviti da accettare" rows={data.invites} defaultSort={{ key: "expires", dir: "asc" }}
        empty="Nessun invito in attesa. Quando inviti qualcuno lo ritrovi qui finché non entra."
        columns={[
          { key: "name", label: "Persona", sort: i => i.full_name || i.email || "Link aperto", render: i => <span className="gx-cell"><strong>{i.full_name || i.email || "Link aperto"}</strong>{i.full_name && <small>{i.open ? "Link aperto" : i.email}</small>}</span> },
          { key: "kind", label: "Invito", sort: i => i.kind, render: i => <span className="gx-cell">{KIND[i.kind] || "Atleta"}<small>{forWhom(i)}</small></span> },
          { key: "expires", label: "Validità", sort: i => i.expires_at, render: i => <Pill tone={expiry(i)[0]}>{expiry(i)[1]}</Pill> },
          { key: "act", label: "", align: "right", render: i => <span className="gx-acts">{mainAction(i)}{inviteMenu(i)}</span> },
        ]}
        renderCard={i => (
          <div className="gx-card col">
            <div className="gx-card-top"><span className="gx-cell"><strong>{i.full_name || i.email || "Link aperto"}</strong><small>{KIND[i.kind] || "Atleta"}, {forWhom(i)}</small></span><Pill tone={expiry(i)[0]}>{expiry(i)[1]}</Pill></div>
            <span className="gx-acts">{mainAction(i)}{inviteMenu(i)}</span>
          </div>
        )} />
    </SplitView>
  );
}
