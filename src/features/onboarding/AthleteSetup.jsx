import { BandSnow } from "../../ui/Winter.jsx";
import { Link } from "react-router-dom";
import { BellRing, Check, ChevronRight, Clock, Link2, MessageCircle, PencilLine, Sun } from "lucide-react";
import { setupSteps } from "../../lib/intake.js";
import CoachPinned from "../athlete/CoachPinned.jsx";

// Cosa vede l'atleta di ogni passo: tocca a lui, lo sta preparando il coach, oppure è pronto (e si apre).
const VIEW = {
  intake: { athlete: "Tocca a te: compilala", coach: "Il coach te la sta preparando", done: "Mandata al coach", to: "/avvio/questionario" },
  checkin: { coach: "Il coach sceglie cosa chiederti ogni giorno", done: "Pronte: le trovi nel Report", to: "/report" },
  diet: { coach: "Il coach la sta preparando", done: "Pronta: aprila", to: "/alimentazione" },
  training: { coach: "Il coach la sta preparando", done: "Pronta: aprila", to: "/allenamento" },
  appointment: { coach: "Te lo propone il coach", done: "Fissato: lo vedi qui sopra" },
};

// Home dell'atleta durante l'avvio (Nave 7/12): vede man mano i passi del coach, "2 di 5",
// finché il coach non chiude l'avvio e la Home diventa quella di tutti i giorni.
export default function AthleteSetup({ name, link, setup, athleteId }) {
  const coach = link.professional?.full_name || "Il tuo coach";
  const { steps, done, total } = setupSteps({ modules: link.modules, ...setup });
  const mine = steps.find(s => s.state === "athlete");
  const waiting = !mine && done < total;

  return (
    <section className="hf-page setup-home">
      <header className="hf-band">
        <span className="hf-date">Primo avvio · {done} di {total}</span>
        <h1>Benvenuto{name ? `, ${name}` : ""}</h1>
        <p className="hf-sub">{coach} sta preparando il tuo percorso. Qui vedi a che punto è: ogni parte si apre appena è pronta.</p>
        <div className="intake-progress on-band" role="progressbar" aria-valuemin={0} aria-valuemax={total} aria-valuenow={done}
          aria-label={`${done} passi su ${total}`}><i style={{ width: `${total ? Math.round((done / total) * 100) : 0}%` }} /></div>
        <BandSnow />
      </header>

      <div className="hf-cards">
        {athleteId && <CoachPinned athleteId={athleteId} />}
        {mine && (
          <Link to={VIEW[mine.key].to} className="hf-card setup-now">
            <span className="hf-head-icon" aria-hidden="true"><PencilLine size={18} strokeWidth={2} /></span>
            <span className="ios-label"><strong>Tocca a te: {mine.label.toLowerCase()}</strong><small>Ci vogliono una decina di minuti. Si salva da sola.</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </Link>
        )}
        {waiting && (
          <div className="hf-card setup-wait" role="status">
            <Clock size={18} strokeWidth={1.75} aria-hidden="true" />
            <p>Ora tocca a {coach}. Appena prepara qualcosa lo trovi qui, e nelle schede in basso.</p>
          </div>
        )}

        <h3 className="ios-header">Il tuo avvio</h3>
        <ul className="ios-group setup-steps">
          {steps.map((s, i) => {
            const v = VIEW[s.key];
            const open = s.state === "done" ? v.to : s.state === "athlete" ? v.to : null;
            const body = (
              <>
                <span className={`setup-dot is-${s.state}${s.optional && s.state !== "done" ? " is-optional" : ""}`} aria-hidden="true">
                  {s.state === "done" ? <Check size={14} strokeWidth={2.5} /> : s.optional ? "" : i + 1}
                </span>
                <span className="ios-label"><strong>{s.label}{s.optional ? " (facoltativo)" : ""}</strong><small>{v[s.state] || v.coach}</small></span>
                {open && <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />}
              </>
            );
            return <li key={s.key}>{open ? <Link to={open} className="ios-row">{body}</Link> : <div className="ios-row">{body}</div>}</li>;
          })}
        </ul>

        <h3 className="ios-header">Intanto puoi</h3>
        <ul className="ios-group">
          <li><Link to="/orari" className="ios-row"><Sun size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="ios-label">Dirci gli orari della tua giornata<small>Sveglia, pasti, allenamento, sonno</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" /></Link></li>
          <li><Link to="/messaggi" className="ios-row"><MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="ios-label">Scrivere a {coach}<small>Per qualunque dubbio</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" /></Link></li>
          <li><Link to="/notifiche/impostazioni" className="ios-row"><BellRing size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="ios-label">Attivare le notifiche<small>E mettere l'app sulla schermata Home</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" /></Link></li>
          <li><Link to="/collegamenti" className="ios-row"><Link2 size={18} strokeWidth={1.75} aria-hidden="true" />
            <span className="ios-label">Collegare calendario e Telegram<small>Facoltativo</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" /></Link></li>
        </ul>
      </div>
    </section>
  );
}
