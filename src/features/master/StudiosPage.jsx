import { ChevronRight } from "lucide-react";
import { studioCommunity, studioPeople } from "../../lib/masterConsole.js";
import DataTable from "../../ui/desk/DataTable.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import StudioDetail, { StudioForm } from "./StudioDetail.jsx";
import { Pill, nameMap } from "./parts.jsx";

function Mark({ studio }) {
  return studio.icon_url || studio.logo_light_url
    ? <img className="gx-mark" src={studio.icon_url || studio.logo_light_url} alt="" />
    : <span className="gx-mark" style={studio.accent ? { background: studio.accent, color: "#fff" } : undefined} aria-hidden="true">{(studio.brand_name || studio.name || "?")[0]}</span>;
}

// Studi e palestre: elenco e, accanto, la scheda di quello scelto (/gestione/studi/:id, /nuovo).
export default function StudiosPage(props) {
  const { data, item, onGo, onChanged } = props;
  const names = nameMap(data.people);
  const rows = data.studios.map(s => {
    const { coaches, athletes } = studioPeople(s.id, data);
    const owner = coaches.find(m => m.role === "owner")?.profile_id;
    return { id: s.id, s, name: s.brand_name || s.name, owner: owner ? names[owner] : "", coaches: coaches.length, athletes: athletes.length, community: studioCommunity(s.id, data, data.x.posts) };
  });
  const studio = data.studios.find(s => s.id === item) || null;
  const close = () => onGo("studi");
  const open = id => onGo("studi", { item: id });

  return (
    <SplitView open={Boolean(studio) || item === "nuovo"} width={500} wide title={studio ? studio.brand_name || studio.name : "Nuovo studio"} onClose={close}
      detail={studio
        ? <StudioDetail key={studio.id} {...props} studio={studio} onClose={close} />
        : item === "nuovo" && <div className="gx-detail"><StudioForm data={data} onChanged={onChanged} onSaved={open} onCancel={close} /></div>}>
      <DataTable label="Studi" rows={rows} activeKey={studio?.id} onOpen={r => open(r.id)} defaultSort={{ key: "name", dir: "asc" }}
        empty="Ancora nessuno studio. Creane uno per dare a un coach il suo nome, il logo e i colori."
        columns={[
          { key: "name", label: "Studio", sort: r => r.name, render: r => <span className="dt-person"><Mark studio={r.s} /><span><strong>{r.name}</strong>{r.s.tagline && <small>{r.s.tagline}</small>}</span>{r.s.suspended_at && <Pill tone="bad">Sospeso</Pill>}</span> },
          { key: "owner", label: "Titolare", sort: r => r.owner, render: r => r.owner || <span className="muted">Nessuno</span> },
          { key: "coaches", label: "Coach", align: "right", first: "desc", sort: r => r.coaches, render: r => r.coaches },
          { key: "athletes", label: "Atleti", align: "right", first: "desc", sort: r => r.athletes, render: r => r.athletes },
          ...(item ? [] : [{ key: "community", label: "Nella community", align: "right", from: "desk", first: "desc", sort: r => r.community.athletes, render: r => r.community.athletes }]),
        ]}
        renderCard={r => (
          <button type="button" className="gx-card" onClick={() => open(r.id)}>
            <span className="dt-person"><Mark studio={r.s} /><span><strong>{r.name}</strong><small>{r.owner ? `${r.owner}, ` : ""}{r.coaches} coach, {r.athletes} {r.athletes === 1 ? "atleta" : "atleti"}</small></span></span>
            {r.s.suspended_at && <Pill tone="bad">Sospeso</Pill>}
            <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
          </button>
        )} />
    </SplitView>
  );
}
