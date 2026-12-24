import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { diffConfigs } from "../../lib/checkinEdit.js";

const when = iso => new Date(iso).toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

// Ogni salvataggio delle domande di un atleta (checkin_settings_versions, scritte dal database), dal più recente,
// con cosa è cambiato. Una versione si può rimettere: diventa una modifica da salvare, non tocca le risposte.
export default function CheckinVersions({ athleteId, readOnly, onRestore }) {
  const [versions, setVersions] = useState(undefined);
  useEffect(() => {
    let active = true;
    supabase.from("checkin_settings_versions")
      .select("id, config, saved_at, author:profiles!checkin_settings_versions_saved_by_fkey(full_name)")
      .eq("athlete_id", athleteId).order("saved_at", { ascending: false }).limit(100)
      .then(({ data, error }) => active && setVersions(error ? null : data || []));
    return () => { active = false; };
  }, [athleteId]);

  if (versions === undefined) return <p className="muted">Caricamento…</p>;
  if (versions === null) return <div className="notice error">Non riesco a leggere lo storico. Riprova.</div>;
  if (!versions.length) return <p className="muted">Lo storico parte dal prossimo salvataggio.</p>;
  return (
    <ol className="cv-list">
      {versions.map((v, i) => {
        const before = versions[i + 1];
        const changes = before ? diffConfigs(before.config, v.config) : [];
        return (
          <li key={v.id}>
            <div className="cv-when"><strong>{when(v.saved_at)}</strong>{v.author?.full_name && <span className="muted hint">{v.author.full_name}</span>}</div>
            {!before ? <p className="muted" style={{ margin: 0 }}>{versions.length < 100 ? "Prima versione conservata" : "Versioni più vecchie non mostrate"}</p>
              : changes.length ? <ul>{changes.map((c, j) => <li key={j}>{c}</li>)}</ul>
                : <p className="muted" style={{ margin: 0 }}>Salvata senza differenze</p>}
            {i > 0 && !readOnly && <button type="button" className="btn ghost sm" onClick={() => onRestore(v)}>Rimetti queste domande</button>}
            {i === 0 && <span className="muted hint">In uso adesso</span>}
          </li>
        );
      })}
    </ol>
  );
}
