import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import { PLATFORM_PAGES } from "../../app/proNav.js";
import { CHECKS, attentionItems } from "../../lib/masterConsole.js";
import { Panel, Pill } from "./parts.jsx";

// Quello che serve di rado, in un elenco solo: si vede subito se qualcosa chiede attenzione.
export default function PlatformPage({ data, flags }) {
  const odd = (data.checks || []).filter(c => CHECKS[c.kind] && CHECKS[c.kind].level !== "low").length;
  const system = attentionItems({ ...data, checks: [], people: [], flags }).some(i => i.section === "sistema");
  const state = {
    "/gestione/controlli": !data.checks ? ["idle", "Non risponde"] : odd ? ["bad", `${odd} da vedere`] : ["ok", "Tutto torna"],
    "/gestione/sistema": system ? ["bad", "Da controllare"] : ["ok", "Tutto bene"],
  };
  return (
    <Panel>
      <ul className="gx-list">
        {PLATFORM_PAGES.map(({ to, label, text, icon: Icon }) => (
          <li key={to}>
            <Link className="gx-row gx-place" to={to}>
              <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
              <span><strong>{label}</strong><small>{text}</small></span>
              {state[to] && <Pill tone={state[to][0]}>{state[to][1]}</Pill>}
              <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
