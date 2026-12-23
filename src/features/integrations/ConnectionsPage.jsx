import { useCallback, useEffect, useState } from "react";
import { BellRing, CalendarDays, Check, Copy, HeartPulse, Search, Send, Share, SquarePlus, Users } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import {
  calendarUrl, googleCalendarUrl, HEALTH_ENABLED, HEALTH_LABELS, healthUrl, SOURCE_LABELS, telegramGroupUrl, telegramStartUrl, webcalUrl,
} from "../../lib/connections.js";
import GroupSettings from "./GroupSettings.jsx";
import Band from "../../ui/Band.jsx";
import ReminderCard from "../reminders/ReminderCard.jsx";
import { supabase } from "../../lib/supabase.js";
import ConnectionStatus from "../master/ConnectionStatus.jsx";
import {
  currentSubscription, disablePush, enablePush, loadDevices, pushNeedsInstall, pushSupported, removeDevice, sendTestPush,
} from "../../lib/push.js";
import {
  confirmGroup, groupCode, loadAthleteGroups, loadConnections, loadHealthDays, loadMyGroups, newToken, removeConnection, telegramCode,
  telegramInfo, unlinkGroup, setGroupMirror, googleInfo, loadGoogle, removeGoogle, startGoogle,
} from "./connectionsApi.js";
import { useSearchParams } from "react-router-dom";

const when = t => (t ? new Date(t).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : null);

function CopyField({ label, value }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 2500); } catch { setCopied(false); }
  };
  return (
    <div className="conn-copy">
      <span className="eyebrow">{label}</span>
      <div className="conn-copy-row">
        <code className="num">{value}</code>
        <button type="button" className="btn ghost" onClick={copy} aria-label={`Copia ${label}`}>
          {copied ? <Check size={18} aria-hidden="true" /> : <Copy size={18} aria-hidden="true" />}{copied ? "Copiato" : "Copia"}
        </button>
      </div>
    </div>
  );
}

const PUSH_ERRORS = {
  denied: "Le notifiche sono bloccate per questa app. Riattivale nelle impostazioni del telefono (Notifiche) e riprova.",
  dismissed: "Non hai dato il permesso. Riprova e tocca «Consenti».",
  unsupported: "Questo browser non riceve notifiche push.",
  nokey: "Le notifiche push non sono ancora pronte sul server. Riprova tra qualche minuto.",
};

// Notifiche push di questo dispositivo, più l'elenco degli altri dispositivi iscritti.
function PushCard() {
  const [devices, setDevices] = useState(null);
  const [here, setHere] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const refresh = useCallback(async () => {
    const [list, sub] = await Promise.all([loadDevices().catch(() => []), currentSubscription()]);
    setDevices(list);
    setHere(sub && list.some(d => d.endpoint === sub.endpoint) ? sub.endpoint : null);
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  const act = async fn => {
    setBusy(true); setError("");
    try { await fn(); } catch (e) { setError(PUSH_ERRORS[e?.message] || "Non sono riuscito ad attivarle. Riprova."); }
    await refresh(); setBusy(false);
  };
  const [test, setTest] = useState("");
  const sendTest = async () => {
    setError("");
    try { await sendTestPush(); setTest("wait"); setTimeout(() => setTest(""), 20000); } catch { setError("Non sono riuscito a mandare la prova. Riprova."); }
  };
  const others = (devices || []).filter(d => d.endpoint !== here);
  return (
    <section className="hf-card conn-card" aria-labelledby="conn-push">
      <div className="conn-head">
        <BellRing strokeWidth={1.6} aria-hidden="true" />
        <h2 id="conn-push" className="hf-card-title">Notifiche sul telefono</h2>
        <span className={`conn-state${here ? " on" : ""}`}>{here ? "Attive qui" : "Non attive qui"}</span>
      </div>
      <p className="muted">Messaggi, appuntamenti e fine del recupero anche con l'app chiusa o il telefono bloccato. Con un iPhone arrivano anche su Apple Watch.</p>
      {pushNeedsInstall() ? (
        <div className="notice">
          Su iPhone le notifiche arrivano solo all'app aggiunta alla schermata Home, da Chrome o da Safari:
          tocca <Share size={16} aria-label="Condividi" /> (in Chrome è in alto a destra, nella barra dell'indirizzo; in Safari in basso),
          poi <strong>Aggiungi alla schermata Home</strong> <SquarePlus size={16} aria-hidden="true" />. Apri l'app dall'icona e torna qui.
        </div>
      ) : !pushSupported() ? (
        <div className="notice warning">{PUSH_ERRORS.unsupported}</div>
      ) : here ? (
        <>
          <button type="button" className="btn lg block" disabled={busy || test === "wait"} onClick={sendTest}>
            {test === "wait" ? "Arriva tra pochi secondi…" : "Manda una notifica di prova"}
          </button>
          {test === "wait" && <p className="muted small">Blocca il telefono adesso: la notifica arriva entro 15 secondi, anche sul Watch.</p>}
          <button type="button" className="btn ghost" disabled={busy} onClick={() => act(disablePush)}>Disattiva su questo dispositivo</button>
        </>
      ) : (
        <button type="button" className="btn lg block" disabled={busy} onClick={() => act(enablePush)}>{busy ? "Attivo…" : "Attiva su questo dispositivo"}</button>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {others.length > 0 && (
        <div className="conn-health">
          <span className="eyebrow">Altri dispositivi</span>
          <ul className="lines">
            {others.map(d => (
              <li key={d.id}>
                <span style={{ flex: 1 }}>{d.user_agent || "Dispositivo"} <small className="muted">dal {when(d.created_at)}</small></span>
                <button type="button" className="btn ghost" disabled={busy} onClick={() => act(() => removeDevice(d.id))}>Togli</button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// Gruppi Telegram coach-atleta: «Collega» apre Telegram, il coach sceglie il gruppo e il bot entra già amministratore e collegato.
// Se il pulsante non basta (Telegram vecchio), resta /collega CODICE.
// Nave 10/12: una riga per atleta non scala. Elenco compatto con ricerca e filtri (da confermare, da collegare,
// collegati), righe su una sola linea e al massimo GROUPS_PAGE righe alla volta.
const GROUPS_PAGE = 8;
const groupState = (r, codes) => (r.group?.confirmed_at ? "on" : r.group?.linked_at ? "check" : codes[r.linkId] ? "code" : "off");
const GROUP_FILTERS = [
  ["check", "Da confermare", s => s === "check"],
  ["off", "Da collegare", s => s === "off" || s === "code"],
  ["on", "Collegati", s => s === "on"],
  ["all", "Tutti", () => true],
];

function GroupsCard({ coachId, bot, tgLinked }) {
  const [rows, setRows] = useState(null);
  const [codes, setCodes] = useState({});
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(null);
  const [all, setAll] = useState(false);
  const refresh = useCallback(() => loadAthleteGroups(coachId).then(setRows).catch(() => setRows([])), [coachId]);
  useEffect(() => { refresh(); }, [refresh]);
  // Mentre c'è un codice aperto controllo ogni pochi secondi se il gruppo si è collegato.
  const open = Object.keys(codes).length > 0;
  useEffect(() => {
    if (!open) return undefined;
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [open, refresh]);
  const act = async (key, fn) => {
    setBusy(key); setError("");
    try { await fn(); } catch { setError("Operazione non riuscita. Riprova."); }
    await refresh(); setBusy("");
  };
  const list = rows || [];
  const counts = Object.fromEntries(GROUP_FILTERS.map(([k, , test]) => [k, list.filter(r => test(groupState(r, codes))).length]));
  // Filtro proposto: prima i gruppi da confermare, poi quelli da collegare, altrimenti tutti.
  const active = filter || (counts.check ? "check" : counts.off ? "off" : "all");
  const q = query.trim().toLowerCase();
  const test = GROUP_FILTERS.find(([k]) => k === active)[2];
  const found = list.filter(r => test(groupState(r, codes)) && (!q || r.name.toLowerCase().includes(q) || (r.group?.title || "").toLowerCase().includes(q)));
  const shown = all || q ? found : found.slice(0, GROUPS_PAGE);
  return (
    <section className="hf-card conn-card" aria-labelledby="conn-groups">
      <div className="conn-head">
        <Users strokeWidth={1.6} aria-hidden="true" />
        <h2 id="conn-groups" className="hf-card-title">Gruppi Telegram degli atleti</h2>
        <span className={`conn-state${counts.on ? " on" : ""}`}>{rows ? `${counts.on} di ${list.length}` : "…"}</span>
      </div>
      <p className="muted">Il bot copia la chat dell'app nel gruppo e viceversa, e ti segnala nell'app i video che l'atleta manda lì. Mai check-in o altri dati.</p>
      {!tgLinked && <div className="notice warning">Prima collega il tuo Telegram qui sopra: il bot si fa collegare ai gruppi solo da te.</div>}
      <details className="conn-help">
        <summary>Come si collega un gruppo</summary>
        <ol>
          <li>Tocca «Collega» accanto all'atleta, poi «Apri Telegram» e scegli il vostro gruppo. Il bot entra come amministratore: gli serve per leggere i messaggi.</li>
          <li>Torna qui e tocca «Conferma», controllando il nome del gruppo.</li>
          <li>L'atleta, in Collegamenti, collega il suo Telegram e permette di copiare la chat. Da lì i messaggi passano nei due sensi.</li>
        </ol>
        <p className="muted small">Se Telegram non fa scegliere il gruppo: aggiungi tu <strong>@{bot?.bot || "il bot"}</strong>, nominalo amministratore e scrivi nel gruppo <code className="num">/collega CODICE</code>. Il codice vale 30 minuti.</p>
        <p className="muted small">Gli avvisi personali di ognuno arrivano in privato, mai nel gruppo.</p>
      </details>
      <GroupSettings coachId={coachId} />
      {error && <div className="notice error" role="alert">{error}</div>}
      {!rows ? <p className="muted">Caricamento…</p> : list.length === 0 ? <p className="muted">Nessun atleta attivo.</p> : (
        <>
          <div className="conn-groups-tools">
            {list.length > GROUPS_PAGE && (
              <label className="search-pill">
                <Search size={16} strokeWidth={1.5} aria-hidden="true" />
                <input type="search" placeholder="Cerca atleta o gruppo" aria-label="Cerca un atleta o un gruppo" value={query} onChange={e => setQuery(e.target.value)} />
              </label>
            )}
            <div className="chips conn-groups-filters" role="group" aria-label="Filtra i gruppi">
              {GROUP_FILTERS.filter(([k]) => k === "all" || k === active || counts[k] > 0).map(([k, label]) => (
                <button key={k} type="button" className="chip" aria-pressed={active === k} onClick={() => { setFilter(k); setAll(false); }}>
                  {label} <span className="num">{counts[k]}</span>
                </button>
              ))}
            </div>
          </div>
          {found.length === 0 ? <p className="muted">{q ? "Nessun atleta con questo nome." : "Nessun atleta in questo elenco."}</p> : (
            <ul className="conn-groups">
              {shown.map(r => {
                const st = groupState(r, codes);
                const off = busy === r.linkId;
                return (
                  <li key={r.linkId} className={`conn-group-row st-${st}`}>
                    <span className={`conn-dot st-${st}`} aria-hidden="true" />
                    <span className="conn-group-name">
                      <strong>{r.name}</strong>
                      <small className="muted">
                        {st === "on" ? <>«{r.group.title || "senza nome"}»{r.group.mirror_ok_at ? "" : " · chat non ancora permessa dall'atleta"}</>
                          : st === "check" ? <>«{r.group.title || "senza nome"}» da confermare</>
                          : st === "code" ? <>Scegli il gruppo in Telegram, oppure lì scrivi <code className="num">/collega {codes[r.linkId]}</code></> : "Nessun gruppo"}
                      </small>
                    </span>
                    {st === "check" ? (
                      <span className="conn-group-actions">
                        <button type="button" className="btn sm" disabled={off} onClick={() => act(r.linkId, () => confirmGroup(r.linkId))}>Conferma</button>
                        <button type="button" className="btn ghost sm" disabled={off} onClick={() => act(r.linkId, () => unlinkGroup(r.linkId))}>Non è lui</button>
                      </span>
                    ) : st === "on" ? (
                      <button type="button" className="btn ghost sm" disabled={off} aria-label={`Scollega il gruppo di ${r.name}`}
                        onClick={() => act(r.linkId, async () => { await unlinkGroup(r.linkId); })}>Scollega</button>
                    ) : (
                      <span className="conn-group-actions">
                        {st === "code" && bot?.bot && (
                          <a className="btn sm" href={telegramGroupUrl(bot.bot, codes[r.linkId])} target="_blank" rel="noopener noreferrer">Apri Telegram</a>
                        )}
                        <button type="button" className={`btn sm${st === "code" ? " ghost" : " secondary"}`} disabled={off || !tgLinked} aria-label={`${st === "code" ? "Nuovo codice" : "Collega il gruppo"} di ${r.name}`}
                          onClick={() => act(r.linkId, async () => { const c = await groupCode(r.linkId); setCodes(prev => ({ ...prev, [r.linkId]: c })); })}>
                          {st === "code" ? "Nuovo codice" : "Collega"}
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {!all && !q && found.length > GROUPS_PAGE && (
            <button type="button" className="btn ghost block" onClick={() => setAll(true)}>Mostra altri {found.length - GROUPS_PAGE}</button>
          )}
        </>
      )}
    </section>
  );
}

// Collegamenti con l'esterno (fase di prova): avvisi su Telegram, appuntamenti nel calendario del telefono
// o di Google, dati dalle app salute. Ogni segreto si vede una volta sola, appena creato.
// Atleta: i gruppi Telegram in cui il coach riceve i suoi avvisi. Li vede e li può scollegare quando vuole.
function MyGroupsCard({ athleteId }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState("");
  const refresh = useCallback(() => loadMyGroups(athleteId).then(setRows).catch(() => setRows([])), [athleteId]);
  useEffect(() => { refresh(); }, [refresh]);
  if (!rows?.length) return null;
  return (
    <section className="hf-card conn-card" aria-labelledby="conn-mygroups">
      <div className="conn-head">
        <Users strokeWidth={1.6} aria-hidden="true" />
        <h2 id="conn-mygroups" className="hf-card-title">Gruppi Telegram con il coach</h2>
      </div>
      <p className="muted">Con il tuo permesso il bot copia la chat dell'app nel gruppo e viceversa, e segnala al coach i video che mandi lì: il video resta su Telegram. Mai check-in o altri dati. Collega anche il tuo Telegram qui sopra, così il bot ti riconosce.</p>
      <ul className="lines">
        {rows.map(r => (
          <li key={r.linkId} className="conn-group">
            <span className="conn-group-name"><strong>{r.group.title || "Gruppo"}</strong>
              <small className="muted">Con {r.coach}{r.group.confirmed_at ? "" : " · non ancora confermato dal coach"}
                {r.group.confirmed_at ? (r.group.mirror_ok_at ? " · la chat si copia nel gruppo" : " · la chat non si copia finché non lo permetti") : ""}</small></span>
            <span className="conn-group-actions">
              {r.group.confirmed_at && (
                <button type="button" className={r.group.mirror_ok_at ? "btn ghost" : "btn"} disabled={busy === r.linkId} aria-pressed={Boolean(r.group.mirror_ok_at)}
                  onClick={async () => { setBusy(r.linkId); try { await setGroupMirror(r.linkId, !r.group.mirror_ok_at); } catch { /* */ } await refresh(); setBusy(""); }}>
                  {r.group.mirror_ok_at ? "Smetti di copiare" : "Copia la chat nel gruppo"}
                </button>
              )}
              <button type="button" className="btn ghost" disabled={busy === r.linkId}
                onClick={async () => { setBusy(r.linkId); try { await unlinkGroup(r.linkId); } catch { /* */ } await refresh(); setBusy(""); }}>Scollega</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

const GOOGLE_RESULT = {
  ok: ["success", "Google Calendar collegato: tra pochi secondi trovi il calendario «Via ae Vis» con i tuoi appuntamenti."],
  annullato: ["", "Collegamento a Google annullato."],
  scaduto: ["error", "Il collegamento è scaduto: riprova."],
  errore: ["error", "Google non ha completato il collegamento. Riprova tra poco."],
  "non-configurato": ["error", "Google Calendar non è ancora attivo sul server."],
};

// Google Calendar collegato direttamente: aggiornato pochi secondi dopo ogni modifica.
function GoogleCard({ isPro }) {
  const [info, setInfo] = useState(null);
  const [acc, setAcc] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();
  const [result, setResult] = useState(params.get("google"));
  const refresh = useCallback(() => loadGoogle().then(setAcc).catch(() => setAcc(null)), []);
  useEffect(() => { googleInfo().then(setInfo); refresh(); }, [refresh]);
  useEffect(() => { if (params.get("google")) setParams({}, { replace: true }); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // Subito dopo il collegamento il primo invio arriva in pochi secondi.
  useEffect(() => {
    if (!acc || acc.last_sync_at || acc.last_error) return undefined;
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [acc, refresh]);
  if (!info?.configured && !acc) return null;
  const [tone, text] = GOOGLE_RESULT[result] || [];
  return (
    <section className="hf-card conn-card" aria-labelledby="conn-google">
      <div className="conn-head">
        <CalendarDays strokeWidth={1.6} aria-hidden="true" />
        <h2 id="conn-google" className="hf-card-title">Google Calendar</h2>
        <span className={`conn-state${acc ? " on" : ""}`}>{acc === undefined ? "…" : acc ? "Collegato" : "Non collegato"}</span>
      </div>
      <p className="muted">
        {isPro ? "Gli appuntamenti dell'agenda" : "Gli appuntamenti con il coach"} finiscono in un calendario «Via ae Vis» del tuo Google pochi secondi dopo ogni modifica.
        Solo orario e titolo{isPro ? ", senza nomi degli atleti né note" : ""}. L'app tocca solo quel calendario; le modifiche si fanno qui.
      </p>
      {text && <div className={`notice${tone ? ` ${tone}` : ""}`} role="status">{text}</div>}
      {acc && (
        <p>Collegato il {when(acc.linked_at)}.{" "}
          {acc.last_error ? "Ultimo invio non riuscito: riprovo alla prossima modifica."
            : acc.last_sync_at ? `Ultimo aggiornamento: ${when(acc.last_sync_at)}.` : "Primo invio in corso…"}</p>
      )}
      <div className="conn-actions">
        {acc ? (
          <button type="button" className="btn ghost" disabled={busy}
            onClick={async () => { setBusy(true); setResult(null); try { await removeGoogle(); } catch { /* */ } await refresh(); setBusy(false); }}>Scollega</button>
        ) : (
          <button type="button" className="btn lg block" disabled={busy}
            onClick={async () => { setBusy(true); try { await startGoogle(); } catch { setResult("errore"); setBusy(false); } }}>Collega Google Calendar</button>
        )}
      </div>
      {acc && <p className="muted small">Scollegando, il calendario «Via ae Vis» resta su Google ma non si aggiorna più: puoi cancellarlo da Google Calendar. Il permesso si toglie anche da myaccount.google.com, Sicurezza, App di terze parti.</p>}
      {!acc && <p className="muted small">Google ti dirà che l'app non è verificata: tocca «Avanzate» e poi «Continua».</p>}
    </section>
  );
}

export default function ConnectionsPage() {
  const actor = useActor();
  const isPro = actor.role === "professional" || actor.isMaster;
  const [conns, setConns] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [bot, setBot] = useState(undefined);
  const [code, setCode] = useState(null);
  const [calToken, setCalToken] = useState(null);
  const [healthToken, setHealthToken] = useState(null);
  const [health, setHealth] = useState([]);

  const refresh = useCallback(async () => {
    try {
      setConns(await loadConnections());
      if (!isPro) setHealth(await loadHealthDays(actor.id));
    } catch { setError("Non riesco a caricare i collegamenti. Riprova tra poco."); setConns({}); }
  }, [actor.id, isPro]);

  useEffect(() => { refresh(); telegramInfo().then(setBot); }, [refresh]);

  // Mentre il codice Telegram è valido controllo ogni pochi secondi se l'abbinamento è arrivato.
  useEffect(() => {
    if (!code || conns?.telegram?.linked_at) return undefined;
    const id = setInterval(refresh, 4000);
    return () => clearInterval(id);
  }, [code, conns?.telegram?.linked_at, refresh]);

  const run = async (key, fn) => {
    setBusy(key); setError("");
    try { await fn(); await refresh(); } catch { setError("Operazione non riuscita. Riprova."); } finally { setBusy(""); }
  };

  const linkTelegram = () => run("telegram", async () => {
    const c = await telegramCode();
    setCode(c);
    if (bot?.bot) window.open(telegramStartUrl(bot.bot, c), "_blank", "noopener");
  });
  const unlink = kind => run(kind, async () => {
    await removeConnection(kind);
    if (kind === "telegram") setCode(null);
    if (kind === "calendar") setCalToken(null);
    if (kind === "health") setHealthToken(null);
  });

  if (actor.assisting) return <AssistConnections id={actor.id} />;

  const tg = conns?.telegram;
  const tgLinked = Boolean(tg?.linked_at);
  const cal = conns?.calendar;
  const hc = conns?.health;
  const healthByDay = health.reduce((acc, r) => { (acc[r.day] ||= {})[r.metric] = r; return acc; }, {});

  return (
    <section className="hf-page hf-flow conn-page">
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title="Collegamenti"
        sub={HEALTH_ENABLED ? "Notifiche sul telefono e su Telegram, appuntamenti nel tuo calendario, dati dalle app salute." : "Notifiche sul telefono e su Telegram, appuntamenti nel tuo calendario."} />
      {error && <div className="notice error" role="alert">{error}</div>}
      {!conns ? <p className="muted">Caricamento…</p> : (
        <div className="hf-cards">
          <PushCard />
          <ReminderCard userId={actor.id} professional={isPro} />
          {/* ---------------------------------------------------------------- Telegram */}
          <section className="hf-card conn-card" aria-labelledby="conn-tg">
            <div className="conn-head">
              <Send strokeWidth={1.6} aria-hidden="true" />
              <h2 id="conn-tg" className="hf-card-title">Avvisi su Telegram</h2>
              <span className={`conn-state${tgLinked ? " on" : ""}`}>{tgLinked ? "Collegato" : "Non collegato"}</span>
            </div>
            <p className="muted">Il bot ti scrive in privato: messaggi, appuntamenti, scheda nuova e promemoria. Arriva solo il titolo con il link, il testo resta nell'app. Con <strong>/oggi</strong> ti dice cosa c'è in sospeso.</p>
            {tgLinked ? (
              <>
                <p>Collegato {tg.label ? <>a <strong>{tg.label}</strong></> : ""} dal {when(tg.linked_at)}.{tg.last_used_at ? ` Ultimo avviso: ${when(tg.last_used_at)}.` : ""}</p>
                <button type="button" className="btn ghost" disabled={busy === "telegram"} onClick={() => unlink("telegram")}>Scollega Telegram</button>
              </>
            ) : bot === undefined ? <p className="muted">Controllo il bot…</p> : !bot.configured ? (
              <div className="notice warning">{actor.isMaster ? "Il bot non è ancora attivo: manca il token di @BotFather nella configurazione." : "Gli avvisi su Telegram non sono ancora disponibili. Intanto le novità arrivano qui nell'app."}</div>
            ) : (
              <>
                <button type="button" className="btn lg block" disabled={busy === "telegram"} onClick={linkTelegram}>
                  {busy === "telegram" ? "Preparo il codice…" : "Collega Telegram"}
                </button>
                {code && (
                  <div className="notice" role="status">
                    Si apre Telegram: tocca <strong>Avvia</strong>. Se non si apre, cerca <strong>@{bot.bot}</strong> e scrivi
                    <code className="num"> /start {code}</code>. Il codice vale 15 minuti.
                    <p><a href={telegramStartUrl(bot.bot, code)} target="_blank" rel="noopener noreferrer">Apri Telegram</a></p>
                  </div>
                )}
              </>
            )}
          </section>

          {isPro && <GroupsCard coachId={actor.id} bot={bot} tgLinked={tgLinked} />}
          {!isPro && !actor.assisting && <MyGroupsCard athleteId={actor.id} />}

          <GoogleCard isPro={isPro} />

          {/* ---------------------------------------------------------------- Calendario */}
          <section className="hf-card conn-card" aria-labelledby="conn-cal">
            <div className="conn-head">
              <CalendarDays strokeWidth={1.6} aria-hidden="true" />
              <h2 id="conn-cal" className="hf-card-title">{isPro ? "La tua agenda nel calendario" : "Appuntamenti nel calendario"}</h2>
              <span className={`conn-state${cal || calToken ? " on" : ""}`}>{cal || calToken ? "Attivo" : "Non attivo"}</span>
            </div>
            <p className="muted">
              {isPro ? "Gli appuntamenti dell'agenda compaiono in Google Calendar, nel Calendario di iPhone o in Outlook: solo orario e titolo, senza nomi degli atleti né note."
                : "Gli appuntamenti con il coach compaiono in Google Calendar o nel Calendario di iPhone."}
              {" "}Il calendario si aggiorna da solo: su iPhone anche ogni 15 minuti, su Google solo ogni 8-24 ore (per Google usa il collegamento qui sopra). Le modifiche si fanno qui nell'app.
            </p>
            {calToken ? (
              <>
                <a className="btn lg block" href={googleCalendarUrl(calToken)} target="_blank" rel="noopener noreferrer">Aggiungi a Google Calendar</a>
                <a className="btn ghost block" href={webcalUrl(calToken)}>Aggiungi al Calendario di iPhone o Mac</a>
                <CopyField label="Indirizzo del calendario" value={calendarUrl(calToken)} />
                <p className="muted small">Su Google da computer: Altri calendari, +, Da URL, incolla l'indirizzo. Tienilo per te: chi lo ha vede orari e titoli. È in sola lettura; con «Disattiva» smette di aggiornarsi, ma il calendario può tenere gli eventi già scaricati.</p>
              </>
            ) : cal ? (
              <p>Link creato il {when(cal.created_at)}.{cal.last_used_at ? ` Ultima lettura del calendario: ${when(cal.last_used_at)}.` : " Il calendario non l'ha ancora letto."}</p>
            ) : null}
            <div className="conn-actions">
              <button type="button" className={calToken || cal ? "btn ghost" : "btn lg block"} disabled={busy === "calendar"}
                onClick={() => run("calendar", async () => setCalToken(await newToken("calendar")))}>
                {cal || calToken ? "Crea un link nuovo" : "Crea il link del calendario"}
              </button>
              {cal && <button type="button" className="btn ghost" disabled={busy === "calendar"} onClick={() => unlink("calendar")}>Disattiva</button>}
            </div>
            {cal && !calToken && <p className="muted small">Il link si vede solo appena creato. Crearne uno nuovo disattiva quello vecchio.</p>}
          </section>

          {/* ---------------------------------------------------------------- App salute (solo atleti) */}
          {!isPro && (HEALTH_ENABLED || hc) && (
            <section className="hf-card conn-card" aria-labelledby="conn-health">
              <div className="conn-head">
                <HeartPulse strokeWidth={1.6} aria-hidden="true" />
                <h2 id="conn-health" className="hf-card-title">Dati dalle app salute</h2>
                <span className={`conn-state${hc || healthToken ? " on" : ""}`}>{hc || healthToken ? "Attivo" : "Non attivo"}</span>
              </div>
              {!HEALTH_ENABLED && <p className="notice">Il collegamento con le app salute è sospeso: disattiva la chiave qui sotto e scrivi passi, peso e sonno nel check-in.</p>}
              <p className="muted">Passi, peso e sonno arrivano da soli nel check-in; battito a riposo, variabilità cardiaca e calorie attive restano per il coach. Quello che scrivi a mano vale sempre di più.</p>
              {healthToken && (
                <>
                  <CopyField label="Indirizzo per l'app (contiene la tua chiave)" value={healthUrl(healthToken)} />
                  <details className="conn-help" open>
                    <summary>iPhone, gratis con Comandi rapidi</summary>
                    <ol>
                      <li>Apri <strong>Comandi</strong>, scheda <strong>Automazione</strong>, tocca + e scegli <strong>Ora del giorno</strong>: 22:00, ogni giorno, <strong>Esegui immediatamente</strong>.</li>
                      <li>Aggiungi <strong>Trova campioni di salute</strong>: tipo Passi, data di inizio «Oggi». Poi <strong>Calcola statistiche</strong>: Somma.</li>
                      <li>Aggiungi di nuovo <strong>Trova campioni di salute</strong>: tipo Peso, ordina per data di inizio, «Più recente prima», limite 1.</li>
                      <li>Aggiungi <strong>Ottieni contenuti dell'URL</strong>: incolla l'indirizzo qui sopra, metodo <strong>POST</strong>, corpo <strong>JSON</strong> con due campi: <code>steps</code> = Somma, <code>weight</code> = Campioni di salute.</li>
                      <li>Tocca ▶ per la prima prova: qui sotto compaiono i valori di oggi. Se il peso non c'è quel giorno, arrivano solo i passi.</li>
                    </ol>
                    <p className="muted small">Il sonno con Comandi rapidi è scomodo da leggere: per ora scrivilo nel check-in.</p>
                  </details>
                  <details className="conn-help">
                    <summary>iPhone con Health Auto Export (a pagamento)</summary>
                    <ol>
                      <li>Installa <strong>Health Auto Export</strong> dall'App Store e dagli l'accesso a Salute.</li>
                      <li>Automazioni, nuova automazione di tipo <strong>REST API</strong>.</li>
                      <li>URL: incolla l'indirizzo qui sopra. Formato <strong>JSON</strong>, metodo POST.</li>
                      <li>Metriche: Passi, Peso, Analisi del sonno, Frequenza a riposo, Variabilità della frequenza, Energia attiva. Raggruppa per giorno.</li>
                      <li>Attivala e tocca «Esporta ora» per la prima prova.</li>
                    </ol>
                  </details>
                  <details className="conn-help">
                    <summary>Android (Health Connect)</summary>
                    <ol>
                      <li>Collega orologio o app (Samsung Health, Google Fit, Garmin…) a <strong>Health Connect</strong>.</li>
                      <li>Installa <strong>Health Connect Webhook</strong> dal Play Store e concedi i permessi in lettura.</li>
                      <li>Aggiungi un webhook con l'indirizzo qui sopra; scegli passi, peso, sonno, battito a riposo, HRV e calorie attive.</li>
                      <li>Imposta la sincronizzazione automatica e fai «Sincronizza ora» per la prima prova.</li>
                    </ol>
                  </details>
                  <p className="muted small">La chiave è solo tua: non condividerla. Se la perdi, creane una nuova.</p>
                </>
              )}
              {hc && !healthToken && (
                <p>Chiave creata il {when(hc.created_at)}.{hc.last_used_at ? ` Ultimi dati ricevuti: ${when(hc.last_used_at)}.` : " Nessun dato ricevuto per ora."}</p>
              )}
              <div className="conn-actions">
                {HEALTH_ENABLED && (
                  <button type="button" className={hc || healthToken ? "btn ghost" : "btn lg block"} disabled={busy === "health"}
                    onClick={() => run("health", async () => setHealthToken(await newToken("health")))}>
                    {hc || healthToken ? "Crea una chiave nuova" : "Collega un'app salute"}
                  </button>
                )}
                {hc && <button type="button" className="btn ghost" disabled={busy === "health"} onClick={() => unlink("health")}>Disattiva</button>}
              </div>
              {Object.keys(healthByDay).length > 0 && (
                <div className="conn-health">
                  <span className="eyebrow">Ultimi giorni ricevuti</span>
                  <ul className="lines">
                    {Object.entries(healthByDay).slice(0, 7).map(([day, m]) => (
                      <li key={day}>
                        <span className="conn-day">{new Date(`${day}T12:00:00`).toLocaleDateString("it-IT", { weekday: "short", day: "numeric", month: "short" })}</span>
                        <span className="conn-values">
                          {Object.keys(HEALTH_LABELS).filter(k => m[k]).map(k => (
                            <span key={k} title={`${HEALTH_LABELS[k].label} · ${SOURCE_LABELS[m[k].source] || m[k].source}`}>
                              <small>{HEALTH_LABELS[k].label}</small> <span className="num">{Number(m[k].value).toLocaleString("it-IT")}{HEALTH_LABELS[k].unit ? ` ${HEALTH_LABELS[k].unit}` : ""}</span>
                            </span>
                          ))}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          )}
        </div>
      )}
    </section>
  );
}

// In modalità assistenza il master vede lo stato dei collegamenti della persona (sì/no e date), mai codici o token.
function AssistConnections({ id }) {
  const [conn, setConn] = useState(undefined);
  useEffect(() => {
    supabase.rpc("master_connections").then(({ data }) => setConn((data || []).find(c => c.user_id === id) || null));
  }, [id]);
  return (
    <section className="hf-page hf-flow">
      <Band back={{ to: "/", label: "Indietro", fromAnywhere: true }} eyebrow="Impostazioni" title="Collegamenti" />
      <div className="notice">Stai vedendo lo stato dei suoi collegamenti. I codici restano personali: per collegare o scollegare serve il suo telefono.</div>
      {conn === undefined ? <p className="muted">Caricamento…</p> : <ConnectionStatus connection={conn} />}
    </section>
  );
}
