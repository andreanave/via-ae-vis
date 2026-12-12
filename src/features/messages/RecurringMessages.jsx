import { useEffect, useState } from "react";
import { Pencil, Plus, Repeat, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import Sheet from "../../ui/Sheet.jsx";
import Menu from "../../ui/Menu.jsx";
import { SavedRepliesButton } from "./SavedReplies.jsx";
import { NAME_TAG, fillReply, mergeReply } from "../../lib/chatTools.js";
import { WEEKDAYS, hm, nextSend, recurringLabel } from "../../lib/recurring.js";

const empty = () => ({ title: "", body: "", weekdays: [1], send_at: "08:00", active: true, as_request: true });
const nextLabel = d => (d ? d.toLocaleString("it-IT", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).replace(/\./g, "") : "");

// Messaggi ricorrenti di una conversazione (Nave 11/12): richiesta del report, delle foto, del check-in,
// ognuno nel giorno e all'ora che il coach sceglie per quell'atleta. Partono da soli dal server.
export default function RecurringMessages({ open, onClose, linkId, athleteName, onCount }) {
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null);
  const [error, setError] = useState("");

  const load = async () => {
    const { data, error: err } = await supabase.from("recurring_messages").select("id, title, body, weekdays, send_at, active, as_request, last_sent_on")
      .eq("care_link_id", linkId).order("created_at");
    if (err) { setError("Non riesco a caricare i messaggi ricorrenti."); setItems([]); return; }
    setItems(data || []);
    onCount?.((data || []).filter(r => r.active).length);
  };
  useEffect(() => { if (open) { setEdit(null); setError(""); load(); } }, [open, linkId]); // eslint-disable-line react-hooks/exhaustive-deps

  const save = async e => {
    e.preventDefault();
    const row = { title: edit.title.trim(), body: edit.body.trim(), weekdays: edit.weekdays, send_at: edit.send_at, active: edit.active, as_request: Boolean(edit.as_request) };
    if (!row.body || !row.weekdays.length || !row.send_at) return;
    const { error: err } = edit.id
      ? await supabase.from("recurring_messages").update({ ...row, updated_at: new Date().toISOString() }).eq("id", edit.id)
      : await supabase.from("recurring_messages").insert({ ...row, care_link_id: linkId });
    if (err) { setError("Non riesco a salvare. Riprova."); return; }
    setError(""); setEdit(null); load();
  };
  const toggle = async r => {
    const { error: err } = await supabase.from("recurring_messages").update({ active: !r.active, updated_at: new Date().toISOString() }).eq("id", r.id);
    if (err) { setError("Non riesco a cambiarlo. Riprova."); return; }
    load();
  };
  const remove = async r => {
    const { error: err } = await supabase.from("recurring_messages").delete().eq("id", r.id);
    if (err) { setError("Non riesco a eliminarlo. Riprova."); return; }
    load();
  };
  const flip = dow => setEdit(cur => ({ ...cur, weekdays: cur.weekdays.includes(dow) ? cur.weekdays.filter(d => d !== dow) : [...cur.weekdays, dow] }));

  return (
    <Sheet open={open} onClose={onClose} title={edit ? (edit.id ? "Modifica il messaggio ricorrente" : "Nuovo messaggio ricorrente") : "Messaggi ricorrenti"}>
      {error && <div className="notice error" role="alert">{error}</div>}
      {edit ? (
        <form className="stack recurring-form" onSubmit={save}>
          <div className="field">
            <label htmlFor="rm-title">Titolo <span className="muted">(facoltativo)</span></label>
            <input id="rm-title" className="input" maxLength={80} placeholder="es. Richiesta del report" value={edit.title}
              onChange={e => setEdit({ ...edit, title: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="rm-body">Messaggio</label>
            <textarea id="rm-body" className="input" rows={4} maxLength={2000} value={edit.body}
              placeholder={`Buongiorno ${NAME_TAG}, mi mandi il report della settimana e le foto?`}
              onChange={e => setEdit({ ...edit, body: e.target.value })} />
            <span className="muted hint">{NAME_TAG} diventa il nome dell'atleta{athleteName ? ` (${athleteName})` : ""}.</span>
            <SavedRepliesButton draft={edit.body} athleteName="" onPick={t => setEdit(cur => ({ ...cur, body: mergeReply(cur.body, t) }))} />
          </div>
          <fieldset className="field">
            <legend>Giorni</legend>
            <div className="weekday-chips">
              {WEEKDAYS.map(d => (
                <button key={d.dow} type="button" className="weekday-chip" aria-pressed={edit.weekdays.includes(d.dow)} aria-label={d.name} onClick={() => flip(d.dow)}>{d.short}</button>
              ))}
            </div>
          </fieldset>
          <div className="field">
            <label htmlFor="rm-at">Ora</label>
            <input id="rm-at" className="input" type="time" step={300} value={hm(edit.send_at)} onChange={e => setEdit({ ...edit, send_at: e.target.value })} />
          </div>
          <label className="recurring-request">
            <span><strong>Come richiesta con «Fatto»</strong><small className="muted">L'atleta conferma con un tocco e tu vedi chi ha risposto.</small></span>
            <input type="checkbox" role="switch" className="ios-switch" checked={Boolean(edit.as_request)} onChange={e => setEdit({ ...edit, as_request: e.target.checked })} />
          </label>
          {edit.weekdays.length > 0 && edit.body.trim() && (
            <p className="muted recurring-preview">{recurringLabel(edit)} arriva in chat: «{fillReply(edit.body.trim(), athleteName)}»</p>
          )}
          <div className="sheet-cta">
            <button type="submit" className="btn block" disabled={!edit.body.trim() || !edit.weekdays.length || !edit.send_at}>Salva</button>
            <button type="button" className="btn ghost block" onClick={() => setEdit(null)}>Annulla</button>
          </div>
        </form>
      ) : (
        <div className="stack">
          {items === null && <p className="muted">Caricamento…</p>}
          {items?.length === 0 && (
            <p className="muted">Nessun messaggio ricorrente. Per esempio: la richiesta del report ogni lunedì alle 8, o il promemoria delle foto
              ogni domenica. Parte da solo in chat, con la notifica.</p>
          )}
          {items?.length > 0 && (
            <ul className="saved-reply-list recurring-list">
              {items.map(r => (
                <li key={r.id} className={r.active ? "" : "off"}>
                  <button type="button" className="saved-reply" onClick={() => setEdit({ ...r, send_at: hm(r.send_at), title: r.title || "" })}>
                    <strong>{r.title?.trim() || recurringLabel(r)}</strong>
                    {r.title?.trim() && <small className="muted">{recurringLabel(r)}</small>}
                    <span className="muted">{fillReply(r.body, athleteName)}</span>
                    <small className="muted">{r.active ? `Prossimo: ${nextLabel(nextSend(r))}` : "In pausa"}{r.as_request ? " · richiesta con «Fatto»" : ""}</small>
                  </button>
                  <input type="checkbox" role="switch" className="ios-switch" checked={r.active} onChange={() => toggle(r)}
                    aria-label={`${r.title || recurringLabel(r)}: ${r.active ? "attivo" : "in pausa"}`} />
                  <Menu label={`Altro su «${r.title || recurringLabel(r)}»`} items={[
                    { label: "Modifica", icon: Pencil, onSelect: () => setEdit({ ...r, send_at: hm(r.send_at), title: r.title || "" }) },
                    "-",
                    { label: "Elimina", icon: Trash2, danger: true, onSelect: () => remove(r) },
                  ]} />
                </li>
              ))}
            </ul>
          )}
          <div className="sheet-cta">
            <button type="button" className="btn block" onClick={() => setEdit(empty())}><Plus size={18} strokeWidth={1.75} aria-hidden="true" />Nuovo messaggio ricorrente</button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

export const RecurringIcon = Repeat;
