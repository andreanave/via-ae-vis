import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, CheckCircle2, ChevronRight, ClipboardCheck, Dumbbell, Megaphone, MessageCircle, UserPlus, UsersRound } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { recentActivity, summarize } from "../../lib/overview.js";
import { attentionItems, coachRows, euro, feeTotals, seenAt, since } from "../../lib/masterConsole.js";
import DataTable from "../../ui/desk/DataTable.jsx";
import StudioMark from "./StudioMark.jsx";
import { Confirm, Notice, Panel, PersonCell, nameMap, useAction } from "./parts.jsx";
import { fixCheck, renewInvite } from "./masterApi.js";

const KIND_ICON = { workout: Dumbbell, checkin: ClipboardCheck, message: MessageCircle, account: UserPlus, announcement: Megaphone, community: UsersRound };
const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Le azioni che si chiudono da qui: solo quelle con una soluzione sola. Dove serve una conferma (ask) si chiede sotto la riga.
const ACTS = {
  renew: a => [() => renewInvite(a.id), "Rinnovato: lo stesso link vale altri 7 giorni."],
  fix: a => [() => fixCheck(a.kind, a.id), "Sistemato."],
};

// Il codice dal telefono del master: null finché non si sa (o senza rete), così non compare un avviso sbagliato.
function useOwnMfa() {
  const [mfa, setMfa] = useState(null);
  useEffect(() => {
    let on = true;
    supabase.auth.mfa.listFactors().then(({ data, error }) => { if (on && !error) setMfa(data.all.some(f => f.status === "verified")); }).catch(() => {});
    return () => { on = false; };
  }, []);
  return mfa;
}

// Panoramica: i numeri che contano, cosa c'è da sistemare (si sistema da qui o si apre il caso) e i coach.
// Gli ultimi 7 giorni stanno chiusi in fondo.
export default function OverviewPage({ data, flags, selfId, consoles, onConsole, onGo, onOpen, onChanged }) {
  const navigate = useNavigate();
  const mfa = useOwnMfa();
  const { busy, notice, run } = useAction(onChanged);
  const [asking, setAsking] = useState(null); // testo della riga
  const act = t => { setAsking(null); run(...ACTS[t.act.do](t.act)); };
  const others = data.people.filter(p => p.id !== selfId);
  const real = others.filter(p => !p.is_demo && !p.suspended_at);
  const s = summarize({ profiles: real, links: data.links, invites: data.invites });
  const todo = attentionItems({ ...data, checks: data.checks || [], people: others, flags, mfa });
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
      {consoles.length > 0 && (
        <Panel title="Console degli studi" id="ov-console">
          <ul className="gx-list">
            {consoles.map(c => (
              <li key={c.id} className="gx-pairrow gx-console">
                <button type="button" className="gx-row" onClick={() => onGo("studi", { item: c.id })}>
                  <StudioMark studio={c.studio} />
                  <span>{c.name}<small>{c.studio.suspended_at ? "Studio sospeso" : !c.person ? "Ancora nessun coach" : `${c.coaches} coach, ${c.athletes} ${c.athletes === 1 ? "atleta" : "atleti"}`}</small></span>
                </button>
                <button type="button" className="btn sm" disabled={!c.person} aria-label={`Apri la console di ${c.name}`} onClick={() => onConsole(c)}>Apri</button>
              </li>
            ))}
          </ul>
        </Panel>
      )}
      <div className="gx-two gx-lean">
        <Panel title="Da sistemare" id="ov-todo" aside={todo.length > 0 && <span className="muted num">{todo.length}</span>}>
          <Notice notice={notice} />
          {todo.length === 0 ? <p className="gx-fine"><CheckCircle2 size={18} strokeWidth={1.75} aria-hidden="true" />Tutto in ordine.</p> : (
            <ul className="gx-list">
              {todo.map((t, i) => (
                <li key={i}>
                  <div className="gx-todo">
                    <button type="button" className={`gx-row ${t.level}`} onClick={() => (t.path ? navigate(t.path) : onGo(t.section, t.item ? { item: t.item } : { filter: t.filter }))}>
                      <AlertTriangle size={18} strokeWidth={1.75} aria-hidden="true" /><span>{t.text}{t.hint && <small>{t.hint}</small>}</span>
                      {!t.act && <ChevronRight size={17} strokeWidth={1.75} aria-hidden="true" />}
                    </button>
                    {t.act && <button type="button" className="btn secondary sm" disabled={busy} aria-label={`${t.act.label}: ${t.text}`} onClick={() => (t.act.ask ? setAsking(t.text + t.hint) : act(t))}>{t.act.label}</button>}
                  </div>
                  {t.act?.ask && asking === t.text + t.hint && <Confirm yes={t.act.label} busy={busy} onYes={() => act(t)} onNo={() => setAsking(null)}>{t.act.ask}</Confirm>}
                </li>
              ))}
            </ul>
          )}
        </Panel>
        <Panel title="I coach" id="ov-coach" className="flush">
          <CoachTable data={data} flags={flags} selfId={selfId} onOpen={onOpen} />
        </Panel>
      </div>
      <details className="gx-more boxed">
        <summary><span>Ultimi 7 giorni <small className="muted num">{data.workouts.filter(w => w.status === "done").length} sedute, {data.weeklies.filter(w => w.status === "confirmed").length} check-in, {data.messages.length} messaggi</small></span></summary>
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
      </details>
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
