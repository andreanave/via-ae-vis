import "../../styles/frutta-2412.css";

const NOTE = { new: "Oggi non c'è", dose: "Dose diversa da oggi", time: "Orario diverso da oggi" };

// «Guarda domani»: l'integrazione di domani, con in evidenza quello che cambia rispetto a oggi (Nave 23/12).
export default function TomorrowSupplements({ data }) {
  const { rows, dropped, same } = data;
  if (!rows.length && !dropped.length) return null;
  const list = (
    <ul className="ts-list">
      {rows.map(r => (
        <li key={r.key} className={r.change ? "diff" : ""}>
          <span className="ts-time num">{r.workout ? "Seduta" : r.time}</span>
          <span className="ts-name"><strong>{r.name}</strong>{r.change && <small>{NOTE[r.change]}</small>}</span>
          <span className="num">{r.dose}</span>
        </li>
      ))}
    </ul>
  );
  if (same) {
    return (
      <details className="hf-card ts-card">
        <summary><strong>Integrazione di domani</strong><span>Come oggi</span></summary>
        {list}
      </details>
    );
  }
  return (
    <section className="hf-card ts-card" aria-label="Integrazione di domani">
      <h2 className="ts-title">Integrazione di domani</h2>
      {rows.length > 0 && list}
      {dropped.length > 0 && <p className="ts-drop">{rows.length ? "Domani non serve: " : "Domani nessun integratore. Oggi: "}<strong>{dropped.join(", ")}</strong></p>}
    </section>
  );
}
