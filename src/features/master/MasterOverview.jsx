import { AlertTriangle, ChevronRight, ClipboardCheck, Dumbbell, Megaphone, MessageCircle, UserPlus, UsersRound } from "lucide-react";
import { todayIso } from "../../lib/format.js";
import { recentActivity, summarize } from "../../lib/overview.js";
import { attentionItems } from "../../lib/masterConsole.js";

const KIND_ICON = { workout: Dumbbell, checkin: ClipboardCheck, message: MessageCircle, account: UserPlus, announcement: Megaphone, community: UsersRound };
const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Panoramica: numeri della piattaforma, cosa c'è da sistemare (con il link alla sezione giusta), ultimi 7 giorni.
export default function MasterOverview({ data, flags = {}, selfId, onGo }) {
  const others = data.people.filter(p => p.id !== selfId);
  const s = summarize({ profiles: others, links: data.links, invites: data.invites });
  const todo = attentionItems({ ...data, people: others, flags });
  const names = Object.fromEntries(data.people.map(p => [p.id, p.full_name || "Senza nome"]));
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  // Oltre a sedute, check-in e account: i comunicati dei coach e i post nelle community degli studi.
  const extra = [
    ...data.x.announcements.filter(a => a.created_at >= weekAgo).map(a => ({ at: a.created_at, kind: "announcement", text: `${names[a.professional_id] || "Un coach"} ha mandato un comunicato` })),
    ...data.studios.map(st => {
      const posts = data.x.posts.filter(p => p.studio_id === st.id && p.created_at >= weekAgo);
      if (!posts.length) return null;
      const last = posts.reduce((a, b) => (a.created_at > b.created_at ? a : b));
      return { at: last.created_at, kind: "community", text: `${posts.length} ${posts.length === 1 ? "post" : "post"} nella community di ${st.brand_name || st.name}` };
    }).filter(Boolean),
  ];
  const activity = [...recentActivity({ ...data, profiles: others.filter(p => p.created_at >= weekAgo), names }), ...extra]
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  const today = todayIso();
  const active = data.people.filter(p => p.last_sign_in_at && p.last_sign_in_at >= weekAgo && p.id !== selfId).length;

  const kpis = [
    ["Atleti", s.athletes, () => onGo("persone", { filter: "athlete" })],
    ["Coach", s.professionals, () => onGo("persone", { filter: "professional" })],
    ["Studi", data.studios.length, () => onGo("studi")],
    ["Attivi in 7 gg", active, () => onGo("persone", { filter: "all" })],
  ];

  return (
    <div className="stack overview">
      <dl className="kpis">
        {kpis.map(([label, value, open]) => (
          <div key={label} className="kpi">
            <dt>{label}</dt>
            <dd className="num"><button type="button" className="kpi-link" onClick={open} aria-label={`${label}: ${value}. Apri`}>{value}</button></dd>
          </div>
        ))}
      </dl>

      <section className="stack" aria-labelledby="ov-todo">
        <div className="section-head"><h2 id="ov-todo" className="eyebrow">Da sistemare</h2></div>
        {todo.length === 0 ? <p className="muted hint">Tutto in ordine.</p> : (
          <ul className="lines">
            {todo.map((t, i) => (
              <li key={i}>
                <button type="button" className={`todo-row ${t.level}`} onClick={() => onGo(t.section, { filter: t.filter })}>
                  <AlertTriangle size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span className="day-name">{t.text}</span>
                  <ChevronRight size={18} strokeWidth={1.5} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="stack" aria-labelledby="ov-activity">
        <div className="section-head">
          <h2 id="ov-activity" className="eyebrow">Ultimi 7 giorni</h2>
          <span className="muted num hint">{data.workouts.filter(w => w.status === "done").length} sedute · {data.weeklies.filter(w => w.status === "confirmed").length} check-in · {data.messages.length} messaggi</span>
        </div>
        {activity.length === 0 ? <p className="muted hint">Ancora nessuna attività questa settimana.</p> : (
          <ul className="lines">
            {activity.map((a, i) => {
              const Icon = KIND_ICON[a.kind];
              return (
                <li key={i} className="activity">
                  <Icon size={18} strokeWidth={1.5} aria-hidden="true" />
                  <span className="day-name">{a.text}</span>
                  <span className="muted num convo-time">{a.at.slice(0, 10) === today ? when(a.at).split(", ").pop() : when(a.at)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
