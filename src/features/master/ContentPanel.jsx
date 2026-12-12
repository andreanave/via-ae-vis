import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { exerciseStats, since } from "../../lib/masterConsole.js";
import FoodReview from "./FoodReview.jsx";

const PARTS = [["alimenti", "Alimenti"], ["esercizi", "Esercizi"], ["ricette", "Ricette"], ["palestre", "Palestre"]];

// Contenuti della piattaforma (11/12): il catalogo alimenti da verificare, e per ogni coach il suo catalogo esercizi,
// le ricette e le palestre. Il master controlla e indirizza; le modifiche le fa il coach dalle sue schermate.
export default function ContentPanel({ data, onOpen }) {
  const [part, setPart] = useState("alimenti");
  const x = data.x || {};
  const coaches = data.people.filter(p => p.role === "professional" && !p.is_master);
  const name = id => data.people.find(p => p.id === id)?.full_name || "—";

  return (
    <section className="stack master-content">
      <div className="seg master-subtabs" role="tablist" aria-label="Contenuti">
        {PARTS.map(([k, label]) => (
          <button key={k} type="button" role="tab" className="seg-btn" aria-selected={part === k} onClick={() => setPart(k)}>{label}</button>
        ))}
      </div>

      {part === "alimenti" && <FoodReview />}

      {part === "esercizi" && (
        <div className="stack">
          <div className="section-head"><h2 className="eyebrow">Catalogo esercizi di ogni coach</h2></div>
          <ul className="ios-group">
            {coaches.map(c => {
              const st = exerciseStats(x.exercises, c.id);
              return (
                <li key={c.id}>
                  <button type="button" className="ios-row" onClick={() => onOpen(c.id)}>
                    <span className="ios-label">
                      <span>{c.full_name || "Senza nome"}</span>
                      <small>{st.total} esercizi{st.noGroup ? ` · ${st.noGroup} senza gruppo muscolare` : ""}{st.dups.length ? ` · doppioni: ${st.dups.join(", ")}` : ""}</small>
                    </span>
                    {st.dups.length > 0 && <span className="state-pill idle">{st.dups.length} {st.dups.length === 1 ? "doppione" : "doppioni"}</span>}
                    <ChevronRight className="ios-chevron" size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="muted hint">Doppione = stesso nome a meno di maiuscole, accenti e spazi. Il coach li unisce dal suo catalogo esercizi.</p>
        </div>
      )}

      {part === "ricette" && (
        <div className="stack">
          <div className="section-head"><h2 className="eyebrow">Ricettario di ogni coach</h2></div>
          <ul className="ios-group">
            {coaches.map(c => {
              const mine = (x.recipes || []).filter(r => r.professional_id === c.id);
              const fromAthletes = mine.filter(r => r.suggested_by || r.author_id !== c.id).length;
              const last = mine.map(r => r.created_at).sort().pop();
              return (
                <li key={c.id}>
                  <button type="button" className="ios-row" onClick={() => onOpen(c.id)}>
                    <span className="ios-label">
                      <span>{c.full_name || "Senza nome"}</span>
                      <small>{mine.length} ricette · {mine.filter(r => r.shared).length} visibili ai suoi atleti{fromAthletes ? ` · ${fromAthletes} dagli atleti` : ""}{last ? ` · l'ultima ${since(last)}` : ""}</small>
                    </span>
                    <ChevronRight className="ios-chevron" size={18} strokeWidth={2} aria-hidden="true" />
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {part === "palestre" && (
        <div className="stack">
          <div className="section-head"><h2 className="eyebrow">Palestre</h2></div>
          {(x.gyms || []).length === 0 ? <p className="muted hint">Nessuna palestra ancora.</p> : (
            <ul className="ios-group">
              {x.gyms.map(g => {
                const athletes = data.links.filter(l => l.status === "active" && l.gym_id === g.id).length;
                const no = (x.gymMarks || []).filter(m => m.gym_id === g.id && m.available === false).length;
                return (
                  <li key={g.id}>
                    <button type="button" className="ios-row" onClick={() => onOpen(g.owner_id)}>
                      <span className="ios-label">
                        <span>{[g.name, g.city].filter(Boolean).join(" · ")}</span>
                        <small>di {name(g.owner_id)} · {athletes} {athletes === 1 ? "atleta" : "atleti"}{no ? ` · ${no} esercizi segnati come mancanti` : ""}</small>
                      </span>
                      <ChevronRight className="ios-chevron" size={18} strokeWidth={2} aria-hidden="true" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <p className="muted hint">Ogni coach crea le sue palestre e le abbina agli atleti; il master le legge soltanto.</p>
        </div>
      )}
    </section>
  );
}
