import { useEffect } from "react";
import { PLATFORM } from "../../config/brand.js";
import TwoLines from "./TwoLines.jsx";
import "./showcase.css";

// Vetrina di PhysioGraph: cosa fa, qualche schermata (dati inventati) e l'accesso. Niente clienti, numeri o promesse.
const MAIL = "info@navelab.it";
const asset = path => `${import.meta.env.BASE_URL}${path}`;

// Una versione per tema: quella nascosta è `lazy` e il browser non la scarica.
function Shot({ name, alt, kind, eager }) {
  const size = kind === "pc" ? { width: 1800, height: 1125 } : { width: 640, height: 1313 };
  return (
    <div className={`vt-shot vt-${kind}`}>
      {["chiaro", "scuro"].map(t => (
        <img key={t} className={`vt-${t}`} src={asset(`brand/physiograph/vetrina/${name}-${t}.webp`)} alt={alt} {...size} loading={eager ? undefined : "lazy"} decoding="async" />
      ))}
    </div>
  );
}

// `who`: di chi è il passaggio. Decide quale delle due linee si avvicina (TwoLines.jsx).
const STEPS = [
  { who: "coach", title: "Il coach scrive la scheda", text: "Esercizi, serie, ripetizioni e recuperi in una tabella sola. Il piano alimentare si importa dal file del nutrizionista, senza ricopiarlo.",
    shot: "coach-scheda", kind: "pc", alt: "Scheda di allenamento sul computer del coach, con gli esercizi della seduta in tabella" },
  { who: "atleta", title: "L’atleta sa cosa mangiare oggi", text: "Il pasto dell’ora per primo, con le quantità e le alternative già previste dal piano.",
    shot: "atleta-pasti", kind: "tel", alt: "Piano alimentare di oggi sul telefono dell’atleta" },
  { who: "atleta", title: "In palestra segna le serie", text: "Carichi, ripetizioni e recupero, un esercizio alla volta. Funziona anche dove il telefono non prende: i dati partono appena torna la rete.",
    shot: "atleta-seduta", kind: "tel", alt: "Seduta di allenamento sul telefono, con il carico proposto per l’esercizio" },
  { who: "coach", title: "Il coach legge com’è andata", text: "Peso, sonno, passi, aderenza e note dell’atleta, una settimana accanto all’altra. Senza fogli da compilare né messaggi da rincorrere.",
    shot: "coach-report", kind: "pc", alt: "Report del coach, con i valori delle ultime settimane affiancati" },
  { who: "insieme", title: "E ne parlano", text: "La chat sta accanto ai dati di cui si discute. Quello che si decide diventa la settimana dopo.",
    shot: "chat", kind: "tel", alt: "Chat tra coach e atleta" },
];

const STUDIO = [
  ["Il suo indirizzo e il suo marchio", "Ogni studio ha un indirizzo proprio, con il suo logo e i suoi colori. Gli atleti vedono lo studio, non PhysioGraph."],
  ["Il suo metodo", "Domande dei check-in, campi del diario e regole alimentari li decide lo studio, e può cambiarli senza perdere lo storico."],
  ["I suoi atleti", "Si entra solo su invito. Nessuno studio vede gli atleti di un altro."],
];

export default function ShowcasePage({ entered = false }) {
  const enter = { href: entered ? "#/" : "#/accedi", label: entered ? "Apri l’app" : "Accedi" };
  useEffect(() => { window.scrollTo(0, 0); }, []);
  return (
    <div className="vt">
      <header className="vt-head">
        <span className="vt-logo">
          <img className="vt-chiaro" src={asset(PLATFORM.logoWide.onLight)} alt={PLATFORM.name} width="587" height="100" />
          <img className="vt-scuro" src={asset(PLATFORM.logoWide.onDark)} alt={PLATFORM.name} width="587" height="100" />
        </span>
        <a className="vt-btn" href={enter.href}>{enter.label}</a>
      </header>

      <main>
        <section className="vt-hero">
          <h1>I dati al coach, <br />la strada all’atleta.</h1>
          <p>PhysioGraph unisce il lavoro di coach e nutrizionisti alla giornata delle persone che seguono: allenamento, alimentazione, check-in e messaggi nello stesso posto.</p>
          <div className="vt-devices">
            <Shot name="coach-panoramica" kind="pc" eager alt="Panoramica di un atleta sul computer del coach: peso, sedute, costanza e note della settimana" />
            <Shot name="atleta-oggi" kind="tel" eager alt="La giornata di oggi sul telefono dell’atleta" />
          </div>
        </section>

        <section className="vt-story" aria-labelledby="vt-story-title">
          <h2 id="vt-story-title">Una settimana, due punti di vista</h2>
          <ul className="vt-key">
            <li className="vt-coach">Il professionista</li>
            <li className="vt-atleta">L’atleta</li>
          </ul>
          <div className="vt-steps">
            <TwoLines steps={STEPS.map(s => s.who)} />
            {STEPS.map(s => (
              <article key={s.shot} className={`vt-step vt-${s.who}`}>
                <div className="vt-text" data-node><h3>{s.title}</h3><p>{s.text}</p></div>
                <Shot name={s.shot} kind={s.kind} alt={s.alt} />
              </article>
            ))}
          </div>
        </section>

        <section className="vt-studio" aria-labelledby="vt-studio-title">
          <h2 id="vt-studio-title">Assiste il professionista, non lo sostituisce.</h2>
          <p className="vt-lead">Schede, piani e decisioni restano di chi segue l’atleta. PhysioGraph raccoglie i dati, li mette in ordine e si adatta a come lo studio lavora già.</p>
          <dl>{STUDIO.map(([t, d]) => <div key={t}><dt>{t}</dt><dd>{d}</dd></div>)}</dl>
        </section>

        <section className="vt-end" aria-labelledby="vt-end-title">
          <div>
            <h2 id="vt-end-title">Hai uno studio?</h2>
            <p>Scrivici come lavori. Se PhysioGraph fa per te, prepariamo il tuo spazio e ti mandiamo l’invito.</p>
            <a className="vt-btn big" href={`mailto:${MAIL}?subject=${encodeURIComponent("PhysioGraph per il mio studio")}`}>Scrivi a {MAIL}</a>
          </div>
          <div>
            <h2>Hai già un account?</h2>
            <p>Se ti segue uno studio, entra dall’indirizzo che ti ha dato il tuo coach. Altrimenti entra da qui.</p>
            <a className="vt-btn line big" href={enter.href}>{enter.label}</a>
          </div>
        </section>
      </main>

      <footer className="vt-foot">
        <p>PhysioGraph è un progetto NaveLab.</p>
        <p>Nomi e dati nelle schermate sono inventati.</p>
      </footer>
    </div>
  );
}
