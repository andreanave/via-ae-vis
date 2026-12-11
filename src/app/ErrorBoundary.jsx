import { Component } from "react";

// Se una schermata si rompe, al posto della pagina bianca compare un avviso con "Riprova" e "Ricarica l'app".
// Un errore di caricamento di un pezzo dell'app (versione vecchia dopo un aggiornamento) ricarica da solo, una volta.
const RELOAD_KEY = "vav-ricarica-chunk";

export const isChunkError = error =>
  /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i
    .test(String(error?.message || error || ""));

export function reloadOnceForChunk() {
  try {
    const last = Number(sessionStorage.getItem(RELOAD_KEY) || 0);
    if (Date.now() - last < 60_000) return false;
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
  } catch { /* sessionStorage non disponibile: ricarico lo stesso */ }
  window.location.reload();
  return true;
}

export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error) {
    // Nel log solo il messaggio: niente dati della schermata.
    console.error("schermata", String(error?.message || error).slice(0, 200));
    if (isChunkError(error)) reloadOnceForChunk();
  }

  componentDidUpdate(prev) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <main className="center" role="alert" style={{ padding: 24, textAlign: "center" }}>
        <h2>Qualcosa non ha funzionato</h2>
        <p className="muted">Quello che avevi già salvato è al sicuro. Riprova o ricarica l'app.</p>
        <p style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn secondary" onClick={() => this.setState({ error: null })}>Riprova</button>
          <button type="button" className="btn" onClick={() => window.location.reload()}>Ricarica l'app</button>
        </p>
      </main>
    );
  }
}
