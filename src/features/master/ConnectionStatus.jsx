import { connectionRows } from "../../lib/masterConsole.js";

const STATE_LABEL = { ok: "Attivo", idle: "Fermo", off: "No" };

// Stato dei collegamenti di una persona (push, Telegram, calendario, app salute): solo sì/no e date.
export default function ConnectionStatus({ connection }) {
  const rows = connectionRows(connection);
  if (!rows.length) return <p className="muted hint">Stato dei collegamenti non disponibile.</p>;
  return (
    <ul className="lines conn-status">
      {rows.map(r => (
        <li key={r.key} className="conn-status-row">
          <span className="convo-text">
            <span>{r.label}</span>
            <span className="muted hint">{r.detail}</span>
          </span>
          <span className={`state-pill ${r.state}`}>{STATE_LABEL[r.state]}</span>
        </li>
      ))}
    </ul>
  );
}
