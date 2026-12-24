import { AlertTriangle, CheckCircle2, ChevronRight, ClipboardCheck, Dumbbell, Megaphone, MessageCircle, UserPlus, UsersRound } from "lucide-react";
import { todayIso } from "../../lib/format.js";
import { recentActivity, summarize } from "../../lib/overview.js";
import { attentionItems, coachRows, euro, feeTotals, seenAt, since } from "../../lib/masterConsole.js";
import DataTable from "../../ui/desk/DataTable.jsx";
import { Panel, PersonCell, nameMap } from "./parts.jsx";

const KIND_ICON = { workout: Dumbbell, checkin: ClipboardCheck, message: MessageCircle, account: UserPlus, announcement: Megaphone, community: UsersRound };
const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Panoramica: i numeri che contano, cosa c'è da sistemare (ogni riga porta dove si sistema), i coach e gli ultimi 7 giorni.
export default function OverviewPage({ data, flags, selfId, onGo, onOpen }) {
  const others = data.people.filter(p => p.id !== selfId);
  const real = others.filter(p => !p.is_demo && !p.suspended_at);
  const s = summarize({ profiles: real, links: data.links, invites: data.invites });
  const todo = attentionItems({ ...data, checks: data.checks || [], people: others, flags });
  const names = nameMap(data.people);
  const weekAgo = new Date(Date.now() - 7 * 864e5).toISOString();
  const active = real.filter(p => p.role === "athlete" && seenAt(p) >= weekAgo).length;
  const money = feeTotals(data.fees);

  // Oltre a sedute, check-in e account: i comunicati dei coach e i post nelle community degli studi.
  const extra = [
    ...data.x.announcements.filter(a => a.created_at >= weekAgo).map(a => ({ at: a.created_at, kind: "announcement", text: `${names[a.professional_id] || "Un coach"} ha mandato un comunicato` })),
    ...data.studios.map(st => {
      const posts = data.x.posts.filter(p => p.studio_id === st.id && p.created_at >= weekAgo);
      if (!posts.length) return null;
      return { at: posts.map(p => p.created_at).sort().pop(), kind: "community", text: `${posts.length} post nella community di ${st.brand_name || st.name}` };
    }).filter(Boolean),
  ];
  const activity = [...recentActivity({ ...data, profiles: real.filter(p => p.created_at >= weekAgo), names }), ...extra]
    .sort((a, b) => b.at.localeCompare(a.at)).slice(0, 10);
  const today = todayIso();

  const kpis = [
    ["Atleti", s.athletes, `${active} ${active === 1 ? "ha" : "hanno"} usato l'app in 7 giorni`, () => onGo("persone", { filter: "athlete" })],
    ["Coach", s.professionals, `${data.studios.length} ${data.studios.length === 1 ? "studio" : "studi"}`, () => onGo("persone", { filter: "professional" })],
    ["Inviti aperti", s.pendingInvites, s.expiredInvites ? `${s.expiredInvites} ${s.expiredInvites === 1 ? "scaduto" : "scaduti"}` : "Nessuno scaduto", () => onGo("inviti")],
    ["Quote scadute", money.late ? euro(money.late) : "0", `${euro(money.paidThisMonth)} segnati pagati questo mese`, () => onGo("quote")],
  ];

  return (
    <>
      <ul className="gx-kpis">
        {kpis.map(([label, value, hint, open]) => (
          <li key={label}><button type="button" onClick={open}><span>{label}</span><strong className="num">{value}</strong><small>{hint}</small></button></li>
        ))}
      </ul>
      <div className="gx-two">
        <div className="gx-col">
          <Panel title="Da sistemare" id="ov-todo" aside={todo.length > 0 && <span className="muted num">{todo.length}</span>}>
            {todo.length === 0 ? <p className="gx-fine"><CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />Tutto in ordine.</p> : (
              <ul className="gx-list">
                {todo.map((t, i) => (
                  <li key={i}>
                    <button type="button" className={`gx-row ${t.level}`} onClick={() => onGo(t.section, { filter: t.filter })}>
                      <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" /><span>{t.text}</span>
                      <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="I coach" id="ov-coach" className="flush">
            <CoachTable data={data} flags={flags} selfId={selfId} onOpen={onOpen} />
          </Panel>
        </div>
        <Panel title="Ultimi 7 giorni" id="ov-activity">
          <p className="muted num gx-sum">{data.workouts.filter(w => w.status === "done").length} sedute, {data.weeklies.filter(w => w.status === "confirmed").length} check-in, {data.messages.length} messaggi</p>
          {activity.length === 0 ? <p className="muted">Ancora nessuna attività questa settimana.</p> : (
            <ul className="gx-list">
              {activity.map((a, i) => {
                const Icon = KIND_ICON[a.kind];
                return (
                  <li key={i} className="gx-row still">
                    <Icon size={18} strokeWidth={1.5} aria-hidden="true" /><span>{a.text}</span>
                    <time className="muted num">{a.at.slice(0, 10) === today ? when(a.at).split(", ").pop() : when(a.at)}</time>
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

// Quanto segue ogni coach e dove c'è qualcosa di fermo.
function CoachTable({ data, flags, selfId, onOpen }) {
  const rows = coachRows({ ...data, people: data.people.filter(p => p.id !== selfId), flags });
  return (
    <DataTable label="Coach" rows={rows} rowKey={r => r.person.id} onOpen={r => onOpen(r.person.id)} defaultSort={{ key: "athletes", dir: "desc" }}
      empty="Ancora nessun coach."
      columns={[
        { key: "name", label: "Coach", sort: r => r.person.full_name, render: r => <PersonCell person={r.person} sub={`Nell'app ${since(seenAt(r.person))}`} /> },
        { key: "athletes", label: "Atleti", align: "right", first: "desc", sort: r => r.athletes, render: r => r.athletes },
        { key: "active", label: "Attivi 7 gg", align: "right", first: "desc", sort: r => r.active, render: r => r.active },
        { key: "setup", label: "Avvii aperti", align: "right", first: "desc", sort: r => r.setup, render: r => r.setup || "–" },
        { key: "late", label: "Quote scadute", align: "right", first: "desc", sort: r => r.lateFees, render: r => r.lateFees || "–" },
      ]}
      renderCard={r => (
        <button type="button" className="gx-card" onClick={() => onOpen(r.person.id)}>
          <PersonCell person={r.person} sub={[`${r.athletes} ${r.athletes === 1 ? "atleta" : "atleti"}, ${r.active} ${r.active === 1 ? "attivo" : "attivi"}`, r.setup && `${r.setup} avvii aperti`, r.lateFees && `${r.lateFees} quote scadute`].filter(Boolean).join(" · ")} />
          <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />
        </button>
      )} />
  );
}
