import { useState } from "react";
import { Check, Copy, Download, EllipsisVertical, MonitorDown, Share, TextAlignStart, SquarePlus } from "lucide-react";
import { promptInstall, safariHasLines, useInstall } from "../../lib/install.js";

const APP_URL = () => `${window.location.origin}${import.meta.env.BASE_URL}`;

function Steps({ children }) { return <ol className="nt-steps">{children}</ol>; }

// Dalla schermata Home l'app è un'altra finestra: su iPhone ha una memoria sua e chiede di entrare di nuovo.
const IosEnd = () => <li>Apri l'app dalla nuova icona ed entra con la stessa e-mail e password.</li>;

// Come mettere l'app sulla schermata Home, con le parole giuste per il telefono e il browser in uso.
export default function InstallHelp({ onInstalled }) {
  const { standalone, installed, canPrompt, place } = useInstall();
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const copy = async () => { try { await navigator.clipboard.writeText(APP_URL()); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { /* */ } };
  const install = async () => {
    setBusy(true);
    try { if (await promptInstall() === "accepted") onInstalled?.(); } catch { /* restano le istruzioni */ }
    setBusy(false);
  };
  if (standalone || installed) {
    return <p className="nt-ok"><Check size={18} strokeWidth={2.25} aria-hidden="true" />{standalone ? "L'app è già installata su questo dispositivo." : "Installata: d'ora in poi aprila dalla sua icona."}</p>;
  }
  if (canPrompt) {
    return (
      <button type="button" className="btn lg block" disabled={busy} onClick={install}>
        <Download size={20} strokeWidth={1.75} aria-hidden="true" />{busy ? "Aspetto la conferma…" : "Installa l'app"}
      </button>
    );
  }
  if (place === "inapp") {
    return (
      <>
        <p>Hai aperto il link dentro un'altra app, e da qui non si può installare. Copia l'indirizzo e aprilo con {/iPhone|iPad/.test(navigator.userAgent) ? "Safari" : "Chrome"}.</p>
        <button type="button" className="btn secondary block" onClick={copy}>{copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}{copied ? "Indirizzo copiato" : "Copia l'indirizzo"}</button>
      </>
    );
  }
  return <PlaceSteps place={place} />;
}

// I passaggi di un browser. `lines`: Safari ha le tre righe al posto dei puntini (null = un altro telefono, non lo sappiamo).
function PlaceSteps({ place, lines = safariHasLines() }) {
  if (place === "ios-safari") {
    return (
      <Steps>
        {lines === null
          ? <li>Tocca <Share size={17} aria-hidden="true" /> <strong>Condividi</strong>. Se non lo vedi, è dietro alle tre righe o ai tre puntini accanto all'indirizzo.</li>
          : lines ? <li>Tocca le tre righe <TextAlignStart size={17} aria-hidden="true" /> a sinistra dell'indirizzo, poi <Share size={17} aria-hidden="true" /> <strong>Condividi</strong>. Se non le vedi, tocca prima l'indirizzo.</li>
          : <li>Tocca <Share size={17} aria-hidden="true" /> <strong>Condividi</strong>. Se non lo vedi, è dietro ai tre puntini accanto all'indirizzo.</li>}
        <li>Scorri, o tocca la freccia in giù, e scegli <SquarePlus size={17} aria-hidden="true" /> <strong>Aggiungi alla schermata Home</strong>, poi <strong>Aggiungi</strong>. Se c'è «Apri come app web», lascialo acceso.</li>
        <IosEnd />
      </Steps>
    );
  }
  if (place === "ios-altro") {
    return (
      <Steps>
        <li>Tocca <Share size={17} aria-hidden="true" /> <strong>Condividi</strong>, accanto all'indirizzo.</li>
        <li>Scorri e scegli <SquarePlus size={17} aria-hidden="true" /> <strong>Aggiungi alla schermata Home</strong>. Se non c'è, apri questa pagina con Safari.</li>
        <IosEnd />
      </Steps>
    );
  }
  if (place === "android" || place === "samsung") {
    return (
      <Steps>
        <li>Apri il menu del browser, {place === "samsung" ? "le tre linee in basso" : <><EllipsisVertical size={17} aria-hidden="true" /> in alto a destra</>}.</li>
        <li>Scegli <strong>{place === "samsung" ? "Aggiungi pagina a, poi Schermata Home" : "Installa app"}</strong>{place === "samsung" ? "" : " oppure Aggiungi a schermata Home"}.</li>
        <li>Apri l'app dalla nuova icona.</li>
      </Steps>
    );
  }
  if (place === "mac-safari") {
    return <Steps><li>Nella barra dei menu apri <strong>File</strong>.</li><li>Scegli <strong>Aggiungi al Dock</strong> e conferma.</li></Steps>;
  }
  return (
    <p className="muted"><MonitorDown size={17} aria-hidden="true" /> {place === "computer"
      ? "Nella barra dell'indirizzo cerca il simbolo «Installa». Se non c'è, l'app è forse già installata."
      : "Con questo browser l'app si usa dalla scheda. Per averla come programma aprila con Chrome o Edge."}</p>
  );
}

const PLACES = [["ios-safari", "iPhone con Safari"], ["ios-altro", "iPhone con Chrome o altri"], ["android", "Android con Chrome"], ["samsung", "Samsung Internet"], ["mac-safari", "Mac con Safari"], ["computer", "Computer con Chrome o Edge"]];

// Tutti gli altri casi, per chi legge la guida su un dispositivo e installa l'app su un altro.
export function OtherPlaces() {
  const { place, standalone } = useInstall();
  if (standalone) return null;
  return (
    <details className="nt-other">
      <summary>Uso un altro telefono o browser</summary>
      <p>Su quel dispositivo apri <strong>{window.location.host}</strong>, poi:</p>
      {PLACES.filter(([key]) => key !== place).map(([key, label]) => <section key={key}><h3>{label}</h3><PlaceSteps place={key} lines={null} /></section>)}
    </details>
  );
}
