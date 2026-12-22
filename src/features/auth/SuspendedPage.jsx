import { useAuth } from "./AuthProvider.jsx";

// Account messo in pausa dal super amministratore: i dati restano, ma l'app non si usa finché non viene riattivato.
export default function SuspendedPage() {
  const { signOut } = useAuth();
  return (
    <main className="center">
      <div className="stack" style={{ maxWidth: 420, padding: "1.5rem", textAlign: "center" }}>
        <h1>Account sospeso</h1>
        <p className="muted">In questo momento non puoi usare l'app. I tuoi dati sono conservati: per riattivare l'account scrivi a chi ti ha invitato.</p>
        <button type="button" className="btn" onClick={signOut}>Esci</button>
      </div>
    </main>
  );
}
