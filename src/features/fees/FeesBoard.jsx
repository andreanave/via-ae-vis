import { useMemo, useState } from "react";
import { Check, RotateCcw, Search, Trash2 } from "lucide-react";
import { nameWithNickname, todayIso } from "../../lib/format.js";
import { FEE_REPEAT, euro, feeState, feeTotals, feeWhen, parseEuro } from "../../lib/masterConsole.js";
import DataTable from "../../ui/desk/DataTable.jsx";
import SplitView from "../../ui/desk/SplitView.jsx";
import { Confirm, Notice, Pill, Tabs, useAction } from "../master/parts.jsx";
import { removeFee, saveFee, setPaid } from "./feesApi.js";

const TONE = { late: "bad", soon: "idle", open: "off", paid: "ok" };
const VIEWS = { due: f => !f.paid_on, late: f => feeState(f) === "late", paid: f => Boolean(f.paid_on) };
const repeatText = n => FEE_REPEAT.find(([v]) => v === n)?.[1] || `Ogni ${n} mesi`;

// Quote degli atleti segnate a mano: la usano il super amministratore (tutti) e il coach (solo i suoi).
// links: [{ id, athlete, coach }] con i nomi già pronti. item: id della quota aperta, «nuova» o «nuova-<rapporto>».
export default function FeesBoard({ fees, links, item, onItem, onChanged, showCoach = false, readOnly = false }) {
  const { busy, notice, run } = useAction(onChanged);
  const [view, setView] = useState("due");
  const [query, setQuery] = useState("");
  const byLink = useMemo(() => Object.fromEntries(links.map(l => [l.id, l])), [links]);
  const mine = fees.filter(f => byLink[f.care_link_id]);
  const totals = feeTotals(mine);
  const q = query.trim().toLowerCase();
  const rows = mine.filter(VIEWS[view]).map(f => ({ ...f, link: byLink[f.care_link_id] }))
    .filter(f => !q || `${f.link.athlete} ${f.link.coach} ${f.title}`.toLowerCase().includes(q));
  const without = links.filter(l => l.active && !mine.some(f => f.care_link_id === l.id && !f.paid_on));

  const fee = mine.find(f => f.id === item) || null;
  const isNew = !readOnly && Boolean(item?.startsWith("nuova"));
  const pay = f => run(() => setPaid(f.id, todayIso()), f.every_months ? "Segnata pagata: la prossima scadenza è già in elenco." : "Segnata pagata.");
  const unpay = f => run(() => setPaid(f.id, null), "Tornata da pagare.");
  const payButton = f => (readOnly ? null : f.paid_on
    ? <button type="button" className="btn ghost sm" disabled={busy} onClick={() => unpay(f)}><RotateCcw size={16} strokeWidth={1.75} aria-hidden="true" />Non pagata</button>
    : <button type="button" className="btn secondary sm" disabled={busy} onClick={() => pay(f)}><Check size={16} strokeWidth={2} aria-hidden="true" />Pagata</button>);
  const empty = { due: "Nessuna quota da pagare. Segnane una con «Nuova quota».", late: "Nessuna quota scaduta.", paid: "Ancora nessuna quota pagata." }[view];

  return (
    <SplitView open={Boolean(fee || isNew)} width={400} title={fee ? fee.title || "Quota" : "Nuova quota"} onClose={() => onItem(null)}
      detail={(fee || isNew) && (
        <FeeForm key={fee?.id || item} fee={fee} link={fee ? byLink[fee.care_link_id] : null} links={links} startLink={item?.slice(6) || ""} readOnly={readOnly}
          onSave={async row => { const ok = await run(() => saveFee(row), row.id ? "Quota aggiornata." : "Quota segnata."); if (ok) onItem(null); }}
          onRemove={async () => { const ok = await run(() => removeFee(fee.id), "Quota eliminata."); if (ok) onItem(null); }}
          busy={busy} onCancel={() => onItem(null)} />
      )}>
      <ul className="gx-kpis three">
        <li><div><span>Scaduto</span><strong className="num">{euro(totals.late)}</strong><small>{totals.lateCount === 1 ? "1 quota" : `${totals.lateCount} quote`}</small></div></li>
        <li><div><span>In arrivo questo mese</span><strong className="num">{euro(totals.dueThisMonth)}</strong><small>Ancora da pagare</small></div></li>
        <li><div><span>Pagato questo mese</span><strong className="num">{euro(totals.paidThisMonth)}</strong><small>Segnato a mano</small></div></li>
      </ul>
      <Notice notice={notice} />
      {mine.length > 6 && (
        <div className="desk-tools">
          <label className="search-pill"><Search size={18} strokeWidth={1.75} aria-hidden="true" />
            <input type="search" placeholder={showCoach ? "Atleta, coach o quota" : "Atleta o quota"} aria-label="Cerca nelle quote" value={query} onChange={e => setQuery(e.target.value)} />
          </label>
        </div>
      )}
      <Tabs label="Quali quote" value={view} onChange={setView}
        options={[["due", "Da pagare", mine.filter(VIEWS.due).length], ["late", "Scadute", mine.filter(VIEWS.late).length], ["paid", "Pagate", mine.filter(VIEWS.paid).length]]} />
      <DataTable key={view} label="Quote" rows={rows} activeKey={fee?.id} onOpen={f => onItem(f.id)} defaultSort={view === "paid" ? { key: "when", dir: "desc" } : { key: "when", dir: "asc" }} empty={empty}
        columns={[
          { key: "who", label: "Atleta", sort: f => f.link.athlete, render: f => <span className="gx-cell"><strong>{f.link.athlete}</strong>{showCoach && <small>con {f.link.coach}</small>}</span> },
          { key: "title", label: "Quota", sort: f => f.title, render: f => <span className="gx-cell">{f.title || "Quota"}<small>{repeatText(f.every_months)}</small></span> },
          { key: "amount", label: "Importo", align: "right", first: "desc", sort: f => f.amount_cents, render: f => euro(f.amount_cents) },
          { key: "when", label: view === "paid" ? "Pagamento" : "Scadenza", sort: f => f.paid_on || f.due_on, render: f => <Pill tone={TONE[feeState(f)]}>{feeWhen(f)}</Pill> },
          { key: "act", label: "", align: "right", render: f => <span className="gx-acts">{payButton(f)}</span> },
        ]}
        renderCard={f => (
          <div className="gx-card col">
            <button type="button" className="gx-card-top" onClick={() => onItem(f.id)}>
              <span className="gx-cell"><strong>{f.link.athlete}</strong><small>{f.title || "Quota"}, {repeatText(f.every_months).toLowerCase()}{showCoach ? `, con ${f.link.coach}` : ""}</small></span>
              <strong className="num">{euro(f.amount_cents)}</strong>
            </button>
            <span className="gx-acts spread"><Pill tone={TONE[feeState(f)]}>{feeWhen(f)}</Pill>{payButton(f)}</span>
          </div>
        )} />
      {!readOnly && without.length > 0 && (
        <details className="gx-more">
          <summary>Atleti senza una quota aperta ({without.length})</summary>
          <ul className="gx-list">
            {without.map(l => (
              <li key={l.id} className="gx-row still"><span>{l.athlete}{showCoach && <small>con {l.coach}</small>}</span>
                <button type="button" className="btn ghost sm" onClick={() => onItem(`nuova-${l.id}`)}>Segna una quota</button></li>
            ))}
          </ul>
        </details>
      )}
    </SplitView>
  );
}

function FeeForm({ fee, link, links, startLink, busy, readOnly, onSave, onRemove, onCancel }) {
  const [f, setF] = useState(() => (fee
    ? { ...fee, amount: String(fee.amount_cents / 100).replace(".", ",") }
    : { care_link_id: startLink, title: "", amount: "", due_on: todayIso(), every_months: 1, note: "" }));
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false);
  const set = patch => setF(c => ({ ...c, ...patch }));
  const submit = e => {
    e.preventDefault();
    const amount_cents = parseEuro(f.amount);
    if (!f.care_link_id) { setError("Scegli l'atleta."); return; }
    if (amount_cents === null) { setError("Scrivi l'importo, per esempio 80 o 80,50."); return; }
    if (!f.due_on) { setError("Scegli la data di scadenza."); return; }
    setError("");
    const row = { title: f.title.trim(), amount_cents, due_on: f.due_on, every_months: Number(f.every_months), note: f.note.trim() };
    onSave(fee ? { id: fee.id, ...row } : { care_link_id: f.care_link_id, ...row });
  };
  if (readOnly) return <div className="gx-detail"><p>{link?.athlete}: {euro(fee.amount_cents)}, {feeWhen(fee).toLowerCase()}.</p>{fee.note && <p className="muted">{fee.note}</p>}</div>;
  return (
    <form className="gx-detail" onSubmit={submit} noValidate>
      {error && <div className="notice error" role="alert">{error}</div>}
      {fee ? <p className="gx-tight"><strong>{link?.athlete}</strong> <span className="muted">con {link?.coach}</span></p> : (
        <label className="field"><span>Atleta</span>
          <select className="input" value={f.care_link_id} onChange={e => set({ care_link_id: e.target.value })}>
            <option value="">Scegli…</option>
            {links.filter(l => l.active).map(l => <option key={l.id} value={l.id}>{l.athlete}, con {l.coach}</option>)}
          </select>
        </label>
      )}
      <label className="field"><span>Per cosa (facoltativo)</span><input className="input" maxLength={80} value={f.title} placeholder="Mensile, pacchetto, consulenza…" onChange={e => set({ title: e.target.value })} /></label>
      <div className="gx-pair">
        <label className="field"><span>Importo in euro</span><input className="input num" inputMode="decimal" value={f.amount} onChange={e => set({ amount: e.target.value })} /></label>
        <label className="field"><span>Scadenza</span><input className="input num" type="date" value={f.due_on} onChange={e => set({ due_on: e.target.value })} /></label>
      </div>
      <label className="field"><span>Si ripete</span>
        <select className="input" value={f.every_months} onChange={e => set({ every_months: e.target.value })}>{FEE_REPEAT.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>
      </label>
      <label className="field"><span>Nota (l'atleta non la vede)</span><textarea className="input" rows={2} maxLength={500} value={f.note} onChange={e => set({ note: e.target.value })} /></label>
      <p className="muted gx-tight">Il coach riceve una notifica qualche giorno prima della scadenza e una se resta da pagare.</p>
      <div className="actions">
        <button className="btn" disabled={busy}>{busy ? "Attendi…" : "Salva"}</button>
        <button type="button" className="btn ghost" onClick={onCancel}>Annulla</button>
        {fee && !asking && <button type="button" className="btn ghost gx-end" onClick={() => setAsking(true)}><Trash2 size={17} strokeWidth={1.75} aria-hidden="true" />Elimina</button>}
      </div>
      {asking && <Confirm yes="Elimina" danger busy={busy} onYes={onRemove} onNo={() => setAsking(false)}>Eliminare questa quota? Quelle già pagate restano in elenco.</Confirm>}
    </form>
  );
}

// Rapporti con i nomi, pronti per l'elenco e per la scelta dell'atleta. Gli atleti di prova non hanno quote.
export const feeLinks = (links, person) => links
  .map(l => ({ l, a: person(l.athlete_id, l), c: person(l.professional_id, l) }))
  .filter(x => x.a && !x.a.is_demo)
  .map(({ l, a, c }) => ({ id: l.id, active: l.status === "active", athlete: nameWithNickname(a.full_name, a.nickname) || "Senza nome", coach: c?.full_name || "Senza nome" }))
  .sort((a, b) => a.athlete.localeCompare(b.athlete, "it"));
