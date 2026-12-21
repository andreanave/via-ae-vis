import { useState } from "react";
import { exerciseStats, since } from "../../lib/masterConsole.js";
import DataTable from "../../ui/desk/DataTable.jsx";
import FoodReview from "./FoodReview.jsx";
import { Panel, Tabs, nameMap } from "./parts.jsx";

const PARTS = [["alimenti", "Alimenti da verificare"], ["esercizi", "Esercizi"], ["ricette", "Ricette"], ["palestre", "Palestre"]];

// Contenuti della piattaforma: il catalogo alimenti da verificare e, per ogni coach, esercizi, ricette e palestre.
// Il super amministratore controlla; le modifiche le fa il coach dalle sue schermate.
export default function ContentPanel({ data, onOpen }) {
  const [part, setPart] = useState("alimenti");
  const x = data.x;
  const names = nameMap(data.people);
  const coaches = data.people.filter(p => p.role === "professional" && !p.is_master);
  const table = {
    esercizi: {
      rows: coaches.map(c => ({ id: c.id, to: c.id, name: names[c.id], ...exerciseStats(x.exercises, c.id) })),
      columns: [
        { key: "total", label: "Esercizi", align: "right", first: "desc", sort: r => r.total, render: r => r.total },
        { key: "noGroup", label: "Senza gruppo muscolare", align: "right", first: "desc", sort: r => r.noGroup, render: r => r.noGroup || "–" },
        { key: "dups", label: "Nomi doppi", sort: r => r.dups.length, first: "desc", render: r => r.dups.join(", ") || "–" },
      ],
      card: r => [`${r.total} esercizi`, r.noGroup && `${r.noGroup} senza gruppo muscolare`, r.dups.length && `doppi: ${r.dups.join(", ")}`],
      note: "Un nome è doppio quando cambia solo per maiuscole, accenti o spazi. Il coach li unisce dal suo catalogo esercizi.",
    },
    ricette: {
      rows: coaches.map(c => {
        const mine = x.recipes.filter(r => r.professional_id === c.id);
        return { id: c.id, to: c.id, name: names[c.id], total: mine.length, shared: mine.filter(r => r.shared).length, from: mine.filter(r => r.suggested_by || r.author_id !== c.id).length, last: mine.map(r => r.created_at).sort().pop() || null };
      }),
      columns: [
        { key: "total", label: "Ricette", align: "right", first: "desc", sort: r => r.total, render: r => r.total },
        { key: "shared", label: "Visibili agli atleti", align: "right", first: "desc", sort: r => r.shared, render: r => r.shared },
        { key: "from", label: "Dagli atleti", align: "right", first: "desc", sort: r => r.from, render: r => r.from || "–" },
        { key: "last", label: "Ultima", first: "desc", sort: r => r.last, render: r => (r.last ? since(r.last) : "–") },
      ],
      card: r => [`${r.total} ricette`, `${r.shared} visibili agli atleti`, r.last && `l'ultima ${since(r.last)}`],
    },
    palestre: {
      rows: x.gyms.map(g => ({ id: g.id, to: g.owner_id, name: [g.name, g.city].filter(Boolean).join(", "), coach: names[g.owner_id] || "", athletes: data.links.filter(l => l.status === "active" && l.gym_id === g.id).length, missing: x.gymMarks.filter(m => m.gym_id === g.id && m.available === false).length })),
      columns: [
        { key: "coach", label: "Coach", sort: r => r.coach },
        { key: "athletes", label: "Atleti", align: "right", first: "desc", sort: r => r.athletes, render: r => r.athletes },
        { key: "missing", label: "Esercizi che mancano", align: "right", first: "desc", sort: r => r.missing, render: r => r.missing || "–" },
      ],
      card: r => [`di ${r.coach}`, `${r.athletes} ${r.athletes === 1 ? "atleta" : "atleti"}`, r.missing && `${r.missing} esercizi mancanti`],
      note: "Ogni coach crea le sue palestre e le abbina agli atleti.",
    },
  }[part];

  return (
    <>
      <Tabs label="Contenuti" value={part} onChange={setPart} options={PARTS} />
      {part === "alimenti" && <Panel className="master-content"><FoodReview /></Panel>}
      {table && (
        <>
          <DataTable key={part} label={PARTS.find(([k]) => k === part)[1]} rows={table.rows} onOpen={r => onOpen(r.to)} defaultSort={{ key: "name", dir: "asc" }} empty="Ancora niente da mostrare."
            columns={[{ key: "name", label: part === "palestre" ? "Palestra" : "Coach", sort: r => r.name, render: r => <strong>{r.name}</strong> }, ...table.columns]}
            renderCard={r => <button type="button" className="gx-card" onClick={() => onOpen(r.to)}><span className="gx-cell"><strong>{r.name}</strong><small>{table.card(r).filter(Boolean).join(" · ")}</small></span></button>} />
          {table.note && <p className="muted gx-tight">{table.note}</p>}
        </>
      )}
    </>
  );
}
