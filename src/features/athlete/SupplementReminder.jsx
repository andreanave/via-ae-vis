import { useEffect, useState } from "react";
import { Check, Pill } from "lucide-react";
import { supplementReminders, toMinutes } from "../../lib/dayPlan.js";
import { askNotificationPermission, notificationPermission, showLocalNotification } from "../../lib/gymSignals.js";
import { todayIso } from "../../lib/format.js";
import { deleteMealLog, saveMealLog } from "../nutrition/mealLogApi.js";

const lateText = m => (m < 5 ? "adesso" : m < 60 ? `da ${m} min` : `da ${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}`);

// Promemoria degli integratori in cima alla home: quelli dell'ora restano lì finché l'atleta tocca "Preso".
export default function SupplementReminder({ items, actor, plan, logs, reload }) {
  const [busy, setBusy] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [, setTick] = useState(0);
  const [perm, setPerm] = useState(notificationPermission);
  const { due, later, taken, total } = supplementReminders(items);
  // Quando arriva l'orario del prossimo integratore: la scheda si aggiorna e, con l'app in secondo piano, parte una notifica.
  const nextTime = later[0]?.time;
  useEffect(() => {
    if (!nextTime) return undefined;
    const d = new Date();
    const wait = (toMinutes(nextTime) - 30) * 60000 - (d.getHours() * 60 + d.getMinutes()) * 60000 - d.getSeconds() * 1000;
    const t = setTimeout(() => {
      setTick(n => n + 1);
      const list = later.filter(s => s.time === nextTime).map(s => s.title).join(", ");
      showLocalNotification("Integratori da prendere", { body: `${nextTime} · ${list}`, tag: `supp-${nextTime}`, url: "#/" });
    }, Math.max(1000, wait));
    return () => clearTimeout(t);
  }, [nextTime]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!total) return null;

  const mark = async (list, done = true) => {
    if (actor.assisting) return;
    setBusy(list.map(s => s.id).join());
    try {
      for (const s of list) {
        if (done) await saveMealLog({ athleteId: actor.id, day: todayIso(), kind: "supplement", key: s.supplementKey, name: s.title, planId: plan?.id });
        else { const log = logs.find(l => l.kind === "supplement" && l.item_key === (s.logKey || s.supplementKey)); if (log) await deleteMealLog(log.id); }
      }
      reload();
    } finally { setBusy(null); }
  };

  const row = (s, kind) => (
    <li key={s.id} className={`supp-row ${kind}`}>
      <span className="supp-time num">{s.time}</span>
      <span className="supp-text"><strong>{s.name || s.title}</strong><small>{[s.dose, s.moment].filter(Boolean).join(" · ")}</small></span>
      {kind === "due" ? (
        <button type="button" className="btn sm" disabled={Boolean(busy) || actor.assisting} onClick={() => mark([s])}>
          <Check size={16} strokeWidth={2.25} aria-hidden="true" />Preso
        </button>
      ) : kind === "taken" ? (
        <button type="button" className="supp-done" disabled={Boolean(busy) || actor.assisting} onClick={() => mark([s], false)} aria-label={`${s.title} preso: tocca per annullare`}>
          <Check size={14} strokeWidth={3} aria-hidden="true" />
        </button>
      ) : <span className="supp-later">più tardi</span>}
    </li>
  );

  return (
    <section className={`hf-card supp-card${due.length ? " alert" : ""}`} aria-labelledby="supp-title">
      <div className="hf-head">
        <span className="hf-head-icon" aria-hidden="true"><Pill size={16} strokeWidth={2} /></span>
        <h2 id="supp-title">{due.length ? "Integratori da prendere" : "Integratori"}</h2>
        <span className="hf-meta"><span className="num">{taken.length}/{total}</span> presi</span>
      </div>
      {due.length > 0 && (
        <>
          <p className="supp-lead">{due.length === 1 ? `È ora: ${lateText(due[0].late)}.` : `${due.length} da prendere, il primo ${lateText(due[0].late)}.`} Il promemoria resta qui finché non lo segni.</p>
          <ul className="supp-list">{due.map(s => row(s, "due"))}</ul>
          {due.length > 1 && (
            <button type="button" className="btn secondary" disabled={Boolean(busy) || actor.assisting} onClick={() => mark(due)}>Presi tutti</button>
          )}
        </>
      )}
      {!due.length && (
        <p className="supp-lead">{later.length ? `Il prossimo alle ${later[0].time}: ${later[0].name || later[0].title}.` : "Hai preso tutto quello che c'era oggi."}</p>
      )}
      {perm === "default" && later.length > 0 && !actor.assisting && (
        <button type="button" className="btn link supp-more" onClick={async () => setPerm(await askNotificationPermission())}>Avvisami con una notifica</button>
      )}
      {(later.length > 0 || taken.length > 0) && (
        <button type="button" className="btn link supp-more" aria-expanded={showAll} onClick={() => setShowAll(v => !v)}>
          {showAll ? "Nascondi" : `Vedi tutti (${later.length + taken.length})`}
        </button>
      )}
      {showAll && <ul className="supp-list">{later.map(s => row(s, "later"))}{taken.map(s => row(s, "taken"))}</ul>}
    </section>
  );
}
