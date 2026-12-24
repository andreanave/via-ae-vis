import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ChevronRight, Dumbbell, Minus, Plus, Sparkles, UtensilsCrossed } from "lucide-react";
import Sheet from "../../ui/Sheet.jsx";
import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { newsItem, pendingNews, programDiff } from "../../lib/whatsNew.js";
import "../../styles/comunicati-1112.css";

const LATER = "app.novita.dopo";

// Nomi degli esercizi di una scheda (tutte le sedute).
async function programNames(programId) {
  const { data } = await supabase.from("program_sessions").select("session_exercises(name)").eq("program_id", programId);
  return (data || []).flatMap(s => (s.session_exercises || []).map(e => e.name));
}

// Per una scheda nuova: esercizi entrati e usciti rispetto alla scheda precedente dell'atleta.
async function newProgramDiff(athleteId, change) {
  const { data: progs } = await supabase.from("programs").select("id, starts_on, created_at, status")
    .eq("athlete_id", athleteId).neq("status", "draft").order("starts_on", { ascending: false });
  const list = progs || [];
  const me = list.find(p => p.id === change.ref_id);
  if (!me) return null;
  const prev = list.find(p => p.id !== me.id && (p.starts_on < me.starts_on || (p.starts_on === me.starts_on && p.created_at < me.created_at)));
  if (!prev) return null;
  const [before, after] = await Promise.all([programNames(prev.id), programNames(me.id)]);
  return programDiff(before, after);
}

// Finestra «Novità dal coach» (Nave 11/12): come le novità di un aggiornamento, all'apertura dell'app.
// Compare solo quando il coach ha cambiato qualcosa (scheda, esercizi, dieta o una nota nuova); «Ho visto»
// la chiude per sempre, «Più tardi» fino alla prossima apertura dell'app.
// onSettled(true se si è aperta): non c'è niente da mostrare, oppure la finestra è stata chiusa.
export default function WhatsNew({ athleteId, enabled = true, onSettled }) {
  const settled = useRef(onSettled);
  settled.current = onSettled;
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!enabled || !athleteId) return undefined;
    try { if (sessionStorage.getItem(LATER) === athleteId) { settled.current?.(false); return undefined; } } catch { /* */ }
    let active = true;
    (async () => {
      const today = todayIso();
      const { data } = await supabase.from("plan_changes")
        .select("id, area, kind, ref_id, title, changed_on, created_at, note, note_seen_at, athlete_seen_at, added, removed")
        .eq("athlete_id", athleteId).order("changed_on", { ascending: false }).limit(30);
      const news = pendingNews(data, today).slice(0, 6);
      if (!news.length) { if (active) settled.current?.(false); return; }
      const withDiff = await Promise.all(news.map(async c => {
        if (c.area !== "training") return c;
        if (c.kind === "exercises") return { ...c, diff: { added: c.added || [], removed: c.removed || [] } };
        return { ...c, diff: await newProgramDiff(athleteId, c).catch(() => null) };
      }));
      if (!active) return;
      setItems(withDiff.map(c => ({ ...c, view: newsItem(c, today) })));
      setOpen(true);
    })().catch(() => active && settled.current?.(false));
    return () => { active = false; };
  }, [athleteId, enabled]);

  const later = () => {
    try { sessionStorage.setItem(LATER, athleteId); } catch { /* */ }
    setOpen(false);
    settled.current?.(true);
  };
  const seen = async () => {
    setOpen(false);
    settled.current?.(true);
    await supabase.rpc("seen_plan_changes", { changes: items.map(c => c.id) });
  };

  if (!items.length) return null;
  return (
    <Sheet open={open} onClose={later} title="Novità dal coach">
      <div className="whats-new">
        <p className="whats-new-lead"><Sparkles size={18} strokeWidth={1.75} aria-hidden="true" />
          {items.length === 1 ? "Il coach ha cambiato qualcosa nel tuo piano." : `Il coach ha fatto ${items.length} cambi nel tuo piano.`}</p>
        <ul className="whats-new-list">
          {items.map(c => {
            const Icon = c.area === "nutrition" ? UtensilsCrossed : Dumbbell;
            const diff = c.diff && (c.diff.added.length || c.diff.removed.length) ? c.diff : null;
            return (
              <li key={c.id} className="hf-card whats-new-item">
                <div className="whats-new-head">
                  <span className="hf-head-icon" aria-hidden="true"><Icon size={16} strokeWidth={2} /></span>
                  <span className="ios-label">
                    <small className="eyebrow">{c.view.when}</small>
                    <strong>{c.view.title}</strong>
                    {c.view.sub && <span className="muted">{c.view.sub}</span>}
                  </span>
                </div>
                {diff && (
                  <ul className="whats-new-diff" aria-label="Esercizi cambiati">
                    {diff.added.map(n => <li key={`a${n}`} className="in"><Plus size={14} strokeWidth={2.25} aria-label="Entra" />{n}</li>)}
                    {diff.removed.map(n => <li key={`r${n}`} className="out"><Minus size={14} strokeWidth={2.25} aria-label="Esce" />{n}</li>)}
                  </ul>
                )}
                {c.note && <blockquote className="whats-new-note pre"><small className="eyebrow">Nota del coach</small>{c.note}</blockquote>}
                <Link to={c.view.to} className="btn link whats-new-go" onClick={seen}>{c.view.cta}<ChevronRight size={16} aria-hidden="true" /></Link>
              </li>
            );
          })}
        </ul>
        <div className="sheet-cta whats-new-actions">
          <button type="button" className="btn secondary" onClick={later}>Più tardi</button>
          <button type="button" className="btn" onClick={seen}>Ho visto</button>
        </div>
      </div>
    </Sheet>
  );
}
