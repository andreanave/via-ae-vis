// Fascia colorata in cima alle schermate principali dell'atleta (stile HubFit, 4/12):
// data o contesto in piccolo, titolo grande, e sotto quello che serve (giorni, tipo di giorno...).
export default function Band({ eyebrow, title, children }) {
  return (
    <header className="hf-band">
      {eyebrow && <span className="hf-date">{eyebrow}</span>}
      <h1>{title}</h1>
      {children}
    </header>
  );
}
