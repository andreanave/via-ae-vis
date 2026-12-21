import { useCallback, useEffect, useRef, useState } from "react";
import { Check, CornerDownRight, Lock, MessagesSquare, Send, StickyNote } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";
import { formatDay } from "../../lib/format.js";
import { SavedRepliesButton, mergeReply } from "../messages/SavedReplies.jsx";
import { publishReportPost } from "./reportPosts.js";

// Appunti del coach sul report (Nave 19/12: «sostituire i fogli Excel e Word»): uno per settimana e per voce,
// visibili solo al coach. Si salvano da soli quando si esce dal campo.
export function useReportNotes(athleteId, professionalId, firstWeek, enabled = true) {
  const [notes, setNotes] = useState({});
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled || !professionalId || !firstWeek) return undefined;
    let active = true;
    supabase.from("coach_report_notes").select("id, week_end, field_key, body, updated_at")
      .eq("athlete_id", athleteId).eq("coach_id", professionalId).gte("week_end", firstWeek)
      .then(({ data }) => {
        if (!active) return;
        setNotes(Object.fromEntries((data || []).filter(n => n.body.trim()).map(n => [`${n.week_end}|${n.field_key}`, n])));
      });
    return () => { active = false; };
  }, [athleteId, professionalId, firstWeek, enabled]);

  const save = useCallback(async (weekEnd, fieldKey, body) => {
    const k = `${weekEnd}|${fieldKey}`;
    const text = body.trim();
    const { error: err } = text
      ? await supabase.from("coach_report_notes").upsert(
        { coach_id: professionalId, athlete_id: athleteId, week_end: weekEnd, field_key: fieldKey, body: text, updated_at: new Date().toISOString() },
        { onConflict: "coach_id,athlete_id,week_end,field_key" })
      : await supabase.from("coach_report_notes").delete()
        .eq("coach_id", professionalId).eq("athlete_id", athleteId).eq("week_end", weekEnd).eq("field_key", fieldKey);
    if (err) { setError("Appunto non salvato, riprova."); return false; }
    setError("");
    setNotes(cur => {
      const next = { ...cur };
      if (text) next[k] = { ...(cur[k] || {}), week_end: weekEnd, field_key: fieldKey, body: text, updated_at: new Date().toISOString() };
      else delete next[k];
      return next;
    });
    return true;
  }, [athleteId, professionalId]);

  const get = (weekEnd, fieldKey = "") => notes[`${weekEnd}|${fieldKey}`]?.body || "";
  return { notes, get, save, error };
}

// Campo di un appunto: si salva uscendo dal campo, con «Salva» quando c'è qualcosa di nuovo, e anche
// chiudendo il foglio senza uscire dal campo (su iPhone il foglio si chiude prima che il campo perda il fuoco).
export function NoteField({ value, onSave, label, placeholder, rows = 3, readOnly, autoFocus }) {
  const [text, setText] = useState(value);
  const [state, setState] = useState("idle");
  const last = useRef(value);
  const latest = useRef({ text: value, onSave });
  latest.current = { text, onSave };
  useEffect(() => { setText(value); last.current = value; }, [value]);
  useEffect(() => () => {
    const { text: t, onSave: save } = latest.current;
    if (!readOnly && t !== last.current) save(t);
  }, [readOnly]);
  const commit = async () => {
    if (readOnly || text === last.current) return;
    setState("saving");
    const ok = await onSave(text);
    if (ok) { last.current = text; setState("saved"); } else setState("error");
  };
  const dirty = !readOnly && text !== last.current;
  return (
    <div className="rn-field">
      <textarea className="input" rows={rows} aria-label={label} placeholder={placeholder} value={text} readOnly={readOnly} autoFocus={autoFocus}
        onChange={e => { setText(e.target.value); setState("idle"); }} onBlur={commit} />
      <div className="rn-field-foot">
        <span className="rn-state" role="status">{state === "saving" ? "Salvataggio…" : state === "saved" ? "Salvata" : state === "error" ? "Non salvata, riprova" : dirty ? "Non ancora salvata" : ""}</span>
        {dirty && <button type="button" className="btn sm" onMouseDown={e => e.preventDefault()} onClick={commit}><Check size={15} strokeWidth={2} aria-hidden="true" />Salva</button>}
      </div>
    </div>
  );
}

const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

// Foglio di una casella del report (settimana × voce), come un commento di Excel o Word (Nave 20/12):
// due strade chiare. «Nota per me»: appunto privato, triangolino giallo sulla casella.
// «Post all'atleta»: va in chat come riquadro, con il suo filo di risposte che resta qui e sulla casella (numero verde).
export function CellSheetBody({ weekEnd, fieldKey, value, note, onSaveNote, comments = [], athleteId, names = {}, readOnly, userId, athleteName = "", onChanged, details = null, label }) {
  const f = label ? { label } : FIELD_BY_KEY[fieldKey];
  const roots = comments.filter(c => !c.reply_to);
  const repliesOf = id => comments.filter(c => c.reply_to === id);
  const who = id => (id === athleteId ? names[id] || "Atleta" : id === userId ? "Tu" : names[id] || "Coach");
  const [mode, setMode] = useState(roots.length && !note ? "post" : "note");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("comment");
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { tone, text }

  const send = async (input, done) => {
    setBusy(true);
    const r = await publishReportPost({ userId, athleteId, weekEnd, fieldKey, ...input });
    setBusy(false);
    if (!r.ok) { setMsg({ tone: "error", text: "Non riesco a pubblicare. Riprova." }); return; }
    setMsg(r.chatFailed ? { tone: "error", text: "Post pubblicato nel report, ma non sono riuscito a mandarlo in chat." }
      : { tone: "ok", text: input.replyTo ? "Risposta aggiunta al filo." : "Post pubblicato e mandato in chat." });
    done();
    onChanged?.();
  };

  return (
    <div className="rn-cell">
      <div className="rn-cell-value">
        <span className="eyebrow">{f?.label || "Settimana"} · settimana fino al {formatDay(weekEnd)}</span>
        {value && <strong className="num">{value}</strong>}
      </div>
      {details}
      <div className="seg rn-mode" role="tablist" aria-label="Cosa vuoi scrivere">
        <button type="button" role="tab" className="seg-btn" aria-selected={mode === "note"} aria-pressed={mode === "note"} onClick={() => setMode("note")}>
          <StickyNote size={16} strokeWidth={2} aria-hidden="true" />Nota per me{note ? <span className="rn-flag inline" aria-label="(scritta)" /> : null}
        </button>
        <button type="button" role="tab" className="seg-btn" aria-selected={mode === "post"} aria-pressed={mode === "post"} onClick={() => setMode("post")}>
          <Send size={16} strokeWidth={2} aria-hidden="true" />Post all'atleta{roots.length ? <span className="rn-bubble inline num">{comments.length}</span> : null}
        </button>
      </div>

      {mode === "note" ? (
        <section className="rn-block" role="tabpanel">
          <p className="rn-explain"><Lock size={14} strokeWidth={2} aria-hidden="true" />Solo tu la vedi, l'atleta no. Sulla casella compare il triangolino giallo.</p>
          <NoteField value={note} onSave={onSaveNote} label={`Nota su ${f?.label || "la settimana"}`} readOnly={readOnly}
            placeholder="Es. ritenzione dopo la cena fuori, ricontrollare la prossima settimana" />
        </section>
      ) : (
        <section className="rn-block" role="tabpanel">
          <p className="rn-explain"><MessagesSquare size={14} strokeWidth={2} aria-hidden="true" />L'atleta lo riceve in chat. Le risposte restano in un filo legato a questa casella: lo ritrovi qui, nel report e dal riquadro in chat.</p>
          {msg && <p className={`rn-msg ${msg.tone}`} role={msg.tone === "error" ? "alert" : "status"}>{msg.text}</p>}
          {roots.map(c => {
            const replies = repliesOf(c.id);
            const open = replyTo === c.id;
            return (
              <article key={c.id} className="rn-comment">
                <header><strong>{c.kind === "question" ? "Domanda · " : ""}{who(c.author_id)}</strong><span>{when(c.created_at)}</span></header>
                <p>{c.body}</p>
                {replies.map(r => (
                  <div key={r.id} className={`rn-reply${r.author_id === athleteId ? " athlete" : ""}`}>
                    <header><strong>{who(r.author_id)}</strong><span>{when(r.created_at)}</span></header>
                    <p>{r.body}</p>
                  </div>
                ))}
                {!readOnly && (open ? (
                  <form className="rn-reply-form" onSubmit={e => { e.preventDefault(); send({ body: replyText, replyTo: c.id }, () => { setReplyText(""); setReplyTo(null); }); }}>
                    <textarea className="input" rows={2} aria-label="Risposta nel filo" value={replyText} autoFocus onChange={e => setReplyText(e.target.value)} />
                    <div className="actions">
                      <button className="btn sm" type="submit" disabled={busy || !replyText.trim()}>Rispondi</button>
                      <button className="btn ghost sm" type="button" onClick={() => { setReplyTo(null); setReplyText(""); }}>Annulla</button>
                    </div>
                  </form>
                ) : (
                  <button type="button" className="btn link rn-reply-btn" onClick={() => { setReplyTo(c.id); setReplyText(""); }}>
                    <CornerDownRight size={15} strokeWidth={2} aria-hidden="true" />Rispondi nel filo{replies.length ? ` (${replies.length})` : ""}
                  </button>
                ))}
              </article>
            );
          })}
          {!readOnly && (
            <form className="rn-compose" onSubmit={e => { e.preventDefault(); send({ body, kind, toChat: true }, () => setBody("")); }}>
              <span className="eyebrow">{roots.length ? "Nuovo post su questa casella" : "Scrivi il post"}</span>
              <div className="seg sm" role="group" aria-label="Tipo di post">
                <button type="button" className="seg-btn" aria-pressed={kind === "comment"} onClick={() => setKind("comment")}>Commento</button>
                <button type="button" className="seg-btn" aria-pressed={kind === "question"} onClick={() => setKind("question")}>Domanda</button>
              </div>
              <textarea className="input" rows={3} aria-label="Testo del post" value={body} onChange={e => setBody(e.target.value)}
                placeholder={value ? `Es. ${f?.label || "Valore"} ${value}: come mai?` : "Scrivi all'atleta"} />
              <SavedRepliesButton draft={body} athleteName={athleteName} onPick={t => setBody(mergeReply(body, t))} />
              <button className="btn block" type="submit" disabled={busy || !body.trim()}>
                <Send size={16} strokeWidth={2} aria-hidden="true" />Pubblica e manda in chat
              </button>
            </form>
          )}
        </section>
      )}
    </div>
  );
}
