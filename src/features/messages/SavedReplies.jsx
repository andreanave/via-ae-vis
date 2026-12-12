import { useEffect, useState } from "react";
import { BookmarkPlus, MessageSquareText, Pencil, Plus, Trash2 } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import Sheet from "../../ui/Sheet.jsx";
import Menu from "../../ui/Menu.jsx";
import { callName } from "../../lib/format.js";
import { NAME_TAG, fillReply, mergeReply, replyTitle } from "../../lib/chatTools.js";

// Risposte salvate del coach (Nave 11/12): testi pronti da richiamare in chat, nei commenti ai check-in
// e nelle risposte alle note. {nome} diventa il nome (o il soprannome) dell'atleta.
export { NAME_TAG, fillReply, mergeReply, replyTitle };

const listReplies = async () => {
  const { data, error } = await supabase.from("saved_replies").select("id, title, body, uses, created_at")
    .order("uses", { ascending: false }).order("created_at", { ascending: false });
  if (error) throw error;
  return data || [];
};

// Nome con cui il coach chiama l'atleta (soprannome, altrimenti il nome senza titoli).
export function useCallName(athleteId, enabled = true) {
  const [name, setName] = useState("");
  useEffect(() => {
    if (!athleteId || !enabled) return undefined;
    let active = true;
    supabase.from("profiles").select("full_name, nickname").eq("id", athleteId).maybeSingle()
      .then(({ data }) => active && setName(callName(data?.full_name, data?.nickname)));
    return () => { active = false; };
  }, [athleteId, enabled]);
  return name;
}

// Pulsante piccolo sopra un campo di testo: apre l'elenco e mette il testo scelto nel campo.
export function SavedRepliesButton({ draft, athleteName, onPick, className = "btn link saved-replies-btn" }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        <MessageSquareText size={16} strokeWidth={1.5} aria-hidden="true" />Risposte salvate
      </button>
      <SavedReplies open={open} onClose={() => setOpen(false)} draft={draft} athleteName={athleteName}
        onPick={text => { onPick(text); setOpen(false); }} />
    </>
  );
}

export default function SavedReplies({ open, onClose, draft = "", athleteName = "", onPick }) {
  const [items, setItems] = useState(null);
  const [edit, setEdit] = useState(null); // { id?, title, body }
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setEdit(null); setQuery(""); setError("");
    listReplies().then(setItems).catch(() => { setItems([]); setError("Non riesco a caricare le risposte salvate."); });
  }, [open]);

  const pick = async r => {
    onPick(fillReply(r.body, athleteName));
    // Le più usate salgono in cima.
    await supabase.from("saved_replies").update({ uses: (r.uses || 0) + 1 }).eq("id", r.id);
  };
  const save = async e => {
    e.preventDefault();
    const row = { title: edit.title.trim(), body: edit.body.trim() };
    if (!row.body) return;
    const { error: err } = edit.id
      ? await supabase.from("saved_replies").update({ ...row, updated_at: new Date().toISOString() }).eq("id", edit.id)
      : await supabase.from("saved_replies").insert(row);
    if (err) { setError("Non riesco a salvare. Riprova."); return; }
    setError(""); setEdit(null);
    setItems(await listReplies().catch(() => items));
  };
  const remove = async r => {
    const { error: err } = await supabase.from("saved_replies").delete().eq("id", r.id);
    if (err) { setError("Non riesco a eliminare. Riprova."); return; }
    setItems(list => list.filter(x => x.id !== r.id));
  };

  const q = query.trim().toLowerCase();
  const shown = (items || []).filter(r => !q || `${r.title} ${r.body}`.toLowerCase().includes(q));
  const hasDraft = Boolean(String(draft || "").trim());

  return (
    <Sheet open={open} onClose={onClose} title={edit ? (edit.id ? "Modifica la risposta" : "Nuova risposta salvata") : "Risposte salvate"}>
      {error && <div className="notice error" role="alert">{error}</div>}
      {edit ? (
        <form className="stack saved-reply-form" onSubmit={save}>
          <div className="field">
            <label htmlFor="sr-title">Titolo <span className="muted">(facoltativo)</span></label>
            <input id="sr-title" className="input" maxLength={80} placeholder="es. Complimenti per la settimana" value={edit.title}
              onChange={e => setEdit({ ...edit, title: e.target.value })} />
          </div>
          <div className="field">
            <label htmlFor="sr-body">Testo</label>
            <textarea id="sr-body" className="input" rows={5} maxLength={2000} value={edit.body} autoFocus={!edit.body}
              onChange={e => setEdit({ ...edit, body: e.target.value })} />
            <span className="muted hint">
              Scrivi {NAME_TAG} dove vuoi il nome dell'atleta.{" "}
              <button type="button" className="btn link" onClick={() => setEdit({ ...edit, body: edit.body.trim() ? `${edit.body.replace(/\s+$/, "")} ${NAME_TAG}` : NAME_TAG })}>Aggiungi {NAME_TAG}</button>
            </span>
          </div>
          <div className="sheet-cta">
            <button type="submit" className="btn block" disabled={!edit.body.trim()}>Salva</button>
            <button type="button" className="btn ghost block" onClick={() => setEdit(null)}>Annulla</button>
          </div>
        </form>
      ) : (
        <div className="stack saved-replies">
          {items === null && <p className="muted">Caricamento…</p>}
          {items?.length > 5 && (
            <input className="input ios-search-input" type="search" aria-label="Cerca tra le risposte salvate" placeholder="Cerca" value={query} onChange={e => setQuery(e.target.value)} />
          )}
          {items?.length === 0 && (
            <p className="muted">Nessuna risposta salvata. Salva i testi che scrivi più spesso, per esempio i complimenti a fine settimana
              o la richiesta delle foto: poi li richiami con un tocco.</p>
          )}
          {shown.length > 0 && (
            <ul className="saved-reply-list">
              {shown.map(r => (
                <li key={r.id}>
                  <button type="button" className="saved-reply" onClick={() => pick(r)}>
                    {/* Senza titolo basta il testo, senza ripeterlo due volte. */}
                    {r.title?.trim() ? <><strong>{r.title}</strong><span className="muted">{fillReply(r.body, athleteName)}</span></> : <span className="saved-reply-only">{fillReply(r.body, athleteName)}</span>}
                  </button>
                  <Menu label={`Altro su «${replyTitle(r)}»`} items={[
                    { label: "Modifica", icon: Pencil, onSelect: () => setEdit({ id: r.id, title: r.title || "", body: r.body }) },
                    "-",
                    { label: "Elimina", icon: Trash2, danger: true, onSelect: () => remove(r) },
                  ]} />
                </li>
              ))}
            </ul>
          )}
          {items && q && shown.length === 0 && <p className="muted">Nessuna risposta con «{query}».</p>}
          <div className="sheet-cta">
            {hasDraft && (
              <button type="button" className="btn block" onClick={() => setEdit({ title: "", body: String(draft).trim() })}>
                <BookmarkPlus size={18} strokeWidth={1.5} aria-hidden="true" />Salva il testo che hai scritto
              </button>
            )}
            <button type="button" className={`btn ${hasDraft ? "ghost " : ""}block`} onClick={() => setEdit({ title: "", body: "" })}>
              <Plus size={18} strokeWidth={1.75} aria-hidden="true" />Nuova risposta
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
