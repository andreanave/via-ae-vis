import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Check, ChevronLeft, ChevronRight, ClipboardCheck, MessageCircle } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { addDays } from "../../lib/checkinMath.js";
import { formatDay, nameWithNickname, todayIso } from "../../lib/format.js";
import { queueLabel, reviewQueue } from "../../lib/checkinReview.js";
import { loadLinks } from "./announcementsApi.js";
import CheckinSummary from "../checkin/CheckinSummary.jsx";
import "../../styles/comunicati-1112.css";

const DAYS_BACK = 21;

// Il lunedì del coach (Nave 11/12): i check-in settimanali arrivati, uno dopo l'altro. Su ogni schermata il
// report della settimana, i commenti e «Rispondi in chat»; «Avanti» lo segna come rivisto e passa al prossimo.
export default function CheckinReviewPage() {
  const actor = useActor();
  const readOnly = actor.assisting;
  const [links, setLinks] = useState(null);
  const [weeklies, setWeeklies] = useState([]);
  const [reviewed, setReviewed] = useState(new Set());
  const [all, setAll] = useState(false);
  const [index, setIndex] = useState(0);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const ls = (await loadLinks(actor.id)).filter(l => l.modules.includes("checkin"));
    const ids = ls.map(l => l.id);
    const since = addDays(todayIso(), -DAYS_BACK);
    const [w, r] = ids.length ? await Promise.all([
      supabase.from("weekly_checkins").select("id, athlete_id, week_end, confirmed_at").in("athlete_id", ids)
        .eq("status", "confirmed").gte("week_end", since).then(x => x.data || []),
      supabase.from("checkin_reviews").select("weekly_checkin_id").eq("professional_id", actor.id).then(x => x.data || []),
    ]) : [[], []];
    setLinks(ls); setWeeklies(w); setReviewed(new Set(r.map(x => x.weekly_checkin_id)));
  }, [actor.id]);
  useEffect(() => { load().catch(() => { setError("Non riesco a caricare i check-in."); setLinks([]); }); }, [load]);

  // La coda si congela all'apertura (e quando cambia «Anche già rivisti»): segnare come rivisto non la riordina.
  const [frozen, setFrozen] = useState(null);
  useEffect(() => { if (links) { setFrozen(reviewQueue(weeklies, reviewed, links, all)); setIndex(0); } }, [links, weeklies, all]); // eslint-disable-line react-hooks/exhaustive-deps
  const queue = frozen || [];
  const item = queue[index];
  const done = useMemo(() => queue.filter(q => reviewed.has(q.id)).length, [queue, reviewed]);

  const mark = async (w, on) => {
    if (readOnly) return;
    setReviewed(s => { const n = new Set(s); if (on) n.add(w.id); else n.delete(w.id); return n; });
    const res = on
      ? await supabase.from("checkin_reviews").upsert({ weekly_checkin_id: w.id, professional_id: actor.id }, { onConflict: "weekly_checkin_id,professional_id", ignoreDuplicates: true })
      : await supabase.from("checkin_reviews").delete().eq("weekly_checkin_id", w.id).eq("professional_id", actor.id);
    if (res.error) setError("Non riesco a segnarlo come rivisto.");
  };
  const next = async () => {
    if (item && !reviewed.has(item.id)) await mark(item, true);
    setIndex(i => i + 1);
    window.scrollTo({ top: 0 });
  };
  const prev = () => { setIndex(i => Math.max(0, i - 1)); window.scrollTo({ top: 0 }); };

  if (!links) return <main className="center muted">Caricamento…</main>;
  const finished = queue.length > 0 && index >= queue.length;

  return (
    <section className="stack checkin-review" style={{ gap: "1rem" }}>
      <div className="page-head">
        <h1>Rivedi i check-in</h1>
        <p className="muted review-count">{queue.length ? `${done} rivisti su ${queue.length} · ultime tre settimane` : "Ultime tre settimane"}</p>
      </div>
      <label className="ann-pin review-all">
        <span>Anche quelli già rivisti</span>
        <input type="checkbox" role="switch" className="ios-switch" checked={all} onChange={e => setAll(e.target.checked)} />
      </label>
      {error && <div className="notice error" role="alert">{error}</div>}

      {!queue.length && (
        <div className="hf-card empty-review">
          <ClipboardCheck size={22} aria-hidden="true" />
          <p>{weeklies.length ? "Hai rivisto tutti i check-in arrivati." : "Nessun check-in confermato nelle ultime tre settimane."}</p>
        </div>
      )}

      {finished && (
        <div className="hf-card empty-review">
          <Check size={22} aria-hidden="true" />
          <p>Fatto: hai rivisto {queue.length === 1 ? "il check-in" : `tutti i ${queue.length} check-in`}.</p>
          <button type="button" className="btn secondary" onClick={() => setIndex(0)}>Ricomincia dal primo</button>
        </div>
      )}

      {item && (
        <>
          <div className="hf-card review-head">
            <span className="ios-label">
              <small className="eyebrow">{queueLabel(index, queue.length)} · inviato {formatDay((item.confirmed_at || "").slice(0, 10))}</small>
              <strong className="review-name">{nameWithNickname(item.athlete.full_name, item.athlete.nickname) || "Atleta"}</strong>
              <span className="muted">Settimana dal {formatDay(addDays(item.week_end, -6))} al {formatDay(item.week_end)}</span>
            </span>
            <span className="review-links">
              {reviewed.has(item.id) && <span className="status-pill ok">Rivisto</span>}
              <Link className="btn ghost sm" to={`/messaggi/${item.athlete.linkId}`}><MessageCircle size={16} aria-hidden="true" />Chat</Link>
              <Link className="btn ghost sm" to={`/atleti/${item.athlete.id}`}>Scheda</Link>
            </span>
          </div>
          <section className="panel">
            <CheckinSummary key={item.id} athleteId={item.athlete.id} professionalId={actor.id} readOnly={readOnly} initialWeek={item.week_end} />
          </section>
        </>
      )}

      {queue.length > 0 && !finished && (
        <div className="sticky-actions review-nav">
          <button type="button" className="btn secondary" onClick={prev} disabled={index === 0}><ChevronLeft size={18} aria-hidden="true" />Indietro</button>
          <button type="button" className="btn" onClick={next}>{index === queue.length - 1 ? "Fine" : "Avanti"}<ChevronRight size={18} aria-hidden="true" /></button>
        </div>
      )}
    </section>
  );
}
