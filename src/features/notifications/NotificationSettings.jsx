import { Link } from "react-router-dom";
import { BellDot, ChevronRight, Moon, Send, SlidersHorizontal } from "lucide-react";
import { useState } from "react";
import Band from "../../ui/Band.jsx";
import { useActor } from "../../lib/assist.jsx";
import { badgeEnabled, setBadgeEnabled } from "../../lib/appBadge.js";
import ReminderCard from "../reminders/ReminderCard.jsx";
import PushCard from "./PushCard.jsx";
import { CategoryList, QuietHours, SaveState } from "./PrefsCards.jsx";
import { useAthleteModules } from "../../lib/useAthleteModules.js";
import { usePrefs } from "./usePrefs.js";

// Impostazioni delle notifiche: dove arrivano, quali, quando.
export default function NotificationSettings() {
  const actor = useActor();
  const isPro = actor.role === "professional" || actor.isMaster;
  const readOnly = actor.assisting;
  const { prefs, state, change } = usePrefs(actor.id);
  const modules = useAthleteModules(actor.id, !isPro);
  const canBadge = "setAppBadge" in navigator;
  const [badgeOn, setBadgeOn] = useState(badgeEnabled);
  return (
    <section className="hf-page hf-flow conn-page">
      <Band back={{ to: "/notifiche", label: "Notifiche", fromAnywhere: true }} eyebrow="Impostazioni" title="Le tue notifiche"
        sub="Scegli dove arrivano, quali e quando. Nella campanella dell'app le trovi sempre tutte." />
      <div className="hf-cards">
        {!readOnly && <PushCard userId={actor.id} />}
        {!actor.isMaster && (
          <section className="hf-card conn-card" aria-labelledby="nt-what">
            <div className="conn-head"><SlidersHorizontal strokeWidth={1.6} aria-hidden="true" /><h2 id="nt-what" className="hf-card-title">Cosa ti avvisa</h2></div>
            {prefs && <CategoryList professional={isPro} modules={modules} prefs={prefs} change={change} readOnly={readOnly} />}
            <SaveState state={state} />
          </section>
        )}
        <section className="hf-card conn-card" aria-labelledby="nt-when">
          <div className="conn-head"><Moon strokeWidth={1.6} aria-hidden="true" /><h2 id="nt-when" className="hf-card-title">Quando</h2></div>
          {prefs && <QuietHours prefs={prefs} change={change} readOnly={readOnly} professional={isPro} />}
          {actor.isMaster && <SaveState state={state} />}
        </section>
        {!actor.isMaster && <ReminderCard userId={actor.id} professional={isPro} readOnly={readOnly} />}
        <ul className="ios-group">
          {canBadge && !readOnly && (
            <li><label className="ios-row nt-row">
              <BellDot size={20} strokeWidth={1.6} aria-hidden="true" />
              <span className="nt-label">Numero sull'icona<small>Quanti avvisi restano da leggere</small></span>
              <input type="checkbox" role="switch" className="ios-switch" checked={badgeOn} onChange={e => { setBadgeOn(e.target.checked); setBadgeEnabled(e.target.checked); }} />
            </label></li>
          )}
          <li><Link to="/collegamenti" className="ios-row nt-row">
            <Send size={20} strokeWidth={1.6} aria-hidden="true" />
            <span className="nt-label">Riceverle anche su Telegram<small>Valgono le stesse scelte</small></span>
            <ChevronRight size={18} strokeWidth={2} className="ios-chevron" aria-hidden="true" />
          </Link></li>
        </ul>
      </div>
    </section>
  );
}
