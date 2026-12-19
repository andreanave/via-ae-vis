import { useEffect, useRef, useState } from "react";
import { MessageSquarePlus, MessagesSquare } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useAuth } from "../auth/AuthProvider.jsx";
import { useActor } from "../../lib/assist.jsx";
import { FIELD_BY_KEY } from "../../lib/checkinFields.js";
import { SavedRepliesButton, mergeReply, useCallName } from "../messages/SavedReplies.jsx";

const when = iso => new Date(iso).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const fieldName = k => (k ? FIELD_BY_KEY[k]?.label || "Dato" : "Tutta la settimana");

// Commenti come post sulla settimana (Nave 13/12: «commenti da post e non da chat, perché in chat si perdono»):
// ogni post è legato a un dato (o a tutta la settimana) e sotto tiene il suo filo di risposte, del coach e
// dell'atleta. Filtri per dato e ordine per dato o per data.
// pick: { key, value, n } dal riquadro dei dati: prepara un post su quel dato con il valore citato.
export default function WeekComments({ weeklyId, athleteId, fieldKeys = [], pick, onPosted }) {
  const { user } = useAuth();
  const actor = useActor();
  const [items, setItems] = useState([]);
  const [names, setNames] = useState({});
  const [body, setBody] = useState("");
  const [kind, setKind] = useState("comment");
  const [fieldKey, setFieldKey] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [replyText, setReplyText] = useState("");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState("all");
  const [order, setOrder] = useState("field"); // field | recent
  // Il commento va anche in chat come riquadro che apre questo filo (Nave 19/12), così l'atleta lo vede subito.
  const [toChat, setToChat] = useState(true);
  const isAthlete = actor.id === athleteId;
  const canWrite = !actor.assisting;
  const athleteName = useCallName(athleteId, !isAthlete && canWrite);
  const composer = useRef(null);

  const load = async () => {
    const { data } = await supabase.from("checkin_comments")
      .select("id, author_id, field_key, kind, reply_to, body, created_at, author:profiles!checkin_comments_author_id_fkey(full_name)")
      .eq("weekly_checkin_id", weeklyId).order("created_at");
    setItems(data || []);
    setNames(Object.fromEntries((data || []).map(c => [c.author_id, c.author?.full_name || ""])));
  };
  useEffect(() => { load(); }, [weeklyId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Dal dato toccato nel riquadro: post già impostato su quel dato, con il valore come inizio del testo.
  useEffect(() => {
    if (!pick) return;
    setFieldKey(pick.key === "notes" ? "" : pick.key);
    setBody(b => (b.trim() ? b : pick.value ? `${FIELD_BY_KEY[pick.key]?.label || "Note"}: ${pick.value}. ` : ""));
    requestAnimationFrame(() => { composer.current?.scrollIntoView({ block: "center", behavior: "smooth" }); composer.current?.querySelector("textarea")?.focus(); });
  }, [pick]);

  const post = async (row, done, chat = false) => {
    const { data: made, error: err } = await supabase.from("checkin_comments")
      .insert({ weekly_checkin_id: weeklyId, author_id: user.id, ...row }).select("id").single();
    if (err) { setError("Non riesco a inviare. Riprova."); return; }
    if (chat && made?.id) {
      const { data: l } = await supabase.from("care_links").select("id").eq("athlete_id", athleteId).eq("professional_id", user.id).eq("status", "active").maybeSingle();
      const label = row.field_key ? FIELD_BY_KEY[row.field_key]?.label : "Report della settimana";
      const { error: e2 } = l?.id
        ? await supabase.from("messages").insert({ care_link_id: l.id, sender_id: user.id, body: `${label}: ${row.body}`.slice(0, 4000), checkin_comment_id: made.id })
        : { error: true };
      if (e2) { setError("Commento pubblicato nel report, ma non sono riuscito a mandarlo in chat."); done(); load(); onPosted?.(); return; }
    }
    setError(""); done(); load(); onPosted?.();
  };

  const roots = items.filter(c => !c.reply_to);
  const repliesOf = id => items.filter(c => c.reply_to === id);
  if (!isAthlete && roots.length === 0 && !canWrite) return null;
  if (isAthlete && roots.length === 0) return null;

  const usedKeys = [...new Set(roots.map(c => c.field_key || ""))];
  const rank = k => (k ? (fieldKeys.indexOf(k) + 1 || 999) : 0);
  const shown = roots.filter(c => filter === "all" || (c.field_key || "") === filter)
    .sort((a, b) => (order === "field" ? rank(a.field_key) - rank(b.field_key) : 0) || String(b.created_at).localeCompare(String(a.created_at)));
  const author = id => (id === athleteId ? (isAthlete ? "Tu" : names[id] || "Atleta") : names[id] || "Coach");

  return (
    <section className="comments posts">
      <div className="posts-head">
        <h2 className="eyebrow"><MessagesSquare size={14} aria-hidden="true" />{isAthlete ? "Dal tuo coach" : "Commenti sulla settimana"}</h2>
        {roots.length > 1 && (
          <div className="seg sm" role="group" aria-label="Ordine dei commenti">
            <button type="button" className="seg-btn" aria-pressed={order === "field"} onClick={() => setOrder("field")}>Per dato</button>
            <button type="button" className="seg-btn" aria-pressed={order === "recent"} onClick={() => setOrder("recent")}>Più recenti</button>
          </div>
        )}
      </div>
      {usedKeys.length > 1 && (
        <div className="seg-scroll posts-filter" role="group" aria-label="Mostra i commenti di un dato">
          <button type="button" className="seg-chip" aria-pressed={filter === "all"} onClick={() => setFilter("all")}>Tutti<span className="num">{roots.length}</span></button>
          {usedKeys.sort((a, b) => rank(a) - rank(b)).map(k => (
            <button key={k || "week"} type="button" className="seg-chip" aria-pressed={filter === k} onClick={() => setFilter(k)}>
              {fieldName(k)}<span className="num">{roots.filter(c => (c.field_key || "") === k).length}</span>
            </button>
          ))}
        </div>
      )}
      {error && <div className="notice error" role="alert">{error}</div>}
      {shown.map(c => {
        const replies = repliesOf(c.id);
        const open = replyTo === c.id;
        // Risponde l'atleta a ogni post; il coach continua il filo con un altro commento.
        const canReply = canWrite;
        return (
          <article key={c.id} className="post-card">
            <header className="post-meta">
              <span className={`post-tag${c.kind === "question" ? " question" : ""}`}>{c.kind === "question" ? "Domanda" : "Commento"}</span>
              <strong>{fieldName(c.field_key)}</strong>
              <span className="muted">· {author(c.author_id)} · {when(c.created_at)}</span>
            </header>
            <p className="post-body">{c.body}</p>
            {replies.length > 0 && (
              <div className="post-thread">
                {replies.map(r => (
                  <div key={r.id} className={`post-reply${r.author_id === athleteId ? " athlete" : ""}`}>
                    <div className="muted meta">{author(r.author_id)} · {when(r.created_at)}</div>
                    {r.body}
                  </div>
                ))}
              </div>
            )}
            {canReply && (open ? (
              <form className="comment-form" onSubmit={e => {
                e.preventDefault();
                const text = replyText.trim();
                if (!text) return;
                post({ kind: isAthlete ? "answer" : "comment", reply_to: c.id, field_key: c.field_key, body: text }, () => { setReplyText(""); setReplyTo(null); });
              }}>
                <textarea className="input" rows={2} aria-label="La tua risposta" value={replyText} onChange={e => setReplyText(e.target.value)} />
                <div className="actions">
                  <button className="btn" type="submit" disabled={!replyText.trim()}>Rispondi</button>
                  <button className="btn ghost" type="button" onClick={() => { setReplyTo(null); setReplyText(""); }}>Annulla</button>
                </div>
              </form>
            ) : (
              <button type="button" className="btn link post-reply-btn" onClick={() => { setReplyTo(c.id); setReplyText(""); }}>
                {replies.length ? `Rispondi nel filo (${replies.length})` : "Rispondi"}
              </button>
            ))}
          </article>
        );
      })}
      {!isAthlete && canWrite && (
        <form ref={composer} onSubmit={e => { e.preventDefault(); if (body.trim()) post({ kind, body: body.trim(), field_key: fieldKey || null }, () => setBody(""), toChat); }}
          className="comment-form post-composer">
          <span className="eyebrow"><MessageSquarePlus size={14} aria-hidden="true" />Nuovo post</span>
          <div className="actions">
            <select className="input" aria-label="Tipo" value={kind} onChange={e => setKind(e.target.value)}>
              <option value="comment">Commento</option>
              <option value="question">Domanda all'atleta</option>
            </select>
            <select className="input" aria-label="Riferito a" value={fieldKey} onChange={e => setFieldKey(e.target.value)}>
              <option value="">Tutta la settimana</option>
              {fieldKeys.map(k => <option key={k} value={k}>{FIELD_BY_KEY[k]?.label}</option>)}
            </select>
          </div>
          <textarea className="input" rows={3} aria-label="Testo" value={body} onChange={e => setBody(e.target.value)} />
          <SavedRepliesButton draft={body} athleteName={athleteName} onPick={t => setBody(mergeReply(body, t))} />
          <label className="check-line">
            <input type="checkbox" checked={toChat} onChange={e => setToChat(e.target.checked)} />
            Manda anche in chat <small className="muted">l'atleta lo vede in chat e risponde qui, nel filo</small>
          </label>
          <button className="btn" type="submit" disabled={!body.trim()}>
            {kind === "question" ? "Pubblica la domanda" : "Pubblica il commento"}
          </button>
        </form>
      )}
    </section>
  );
}
