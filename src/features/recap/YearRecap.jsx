import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useActor } from "../../lib/assist.jsx";
import { useBrand } from "../../lib/brand.jsx";
import { callName, todayIso } from "../../lib/format.js";
import { historyIdx } from "../../lib/backNav.js";
import { drawYearPage, storyLook } from "../../lib/storyCard.js";
import { pageText, recapPages, recapYearFor, yearRecap } from "../../lib/yearRecap.js";
import { useSwipe } from "../../ui/useSwipe.js";
import { useStudioLook } from "../../ui/studio/useStudioLook.js";
import StoryCanvas from "../../ui/StoryCanvas.jsx";
import ShareBar from "./ShareBar.jsx";
import { loadYear } from "./yearApi.js";
import "../../styles/anno-2412.css";

const FIRST_YEAR = 2026; // l'app è nata a novembre 2026: prima non c'è niente da leggere

// Riepilogo di fine anno (Nave 14 e 24/12): si sfoglia come le storie e ogni pagina si può condividere.
export default function YearRecap() {
  const actor = useActor();
  const { brand } = useBrand();
  useStudioLook(brand);
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const asked = Number(params.get("anno")), thisYear = Number(todayIso().slice(0, 4));
  const year = asked >= FIRST_YEAR && asked <= thisYear ? asked : recapYearFor(todayIso());
  const other = year < thisYear ? year + 1 : year > FIRST_YEAR ? year - 1 : null;
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [at, setAt] = useState(0);
  const [blob, setBlob] = useState(null);

  useEffect(() => {
    let active = true;
    setData(null); setFailed(false); setAt(0);
    loadYear(actor.id, year).then(d => active && setData(d)).catch(() => active && setFailed(true));
    return () => { active = false; };
  }, [actor.id, year, attempt]);

  const pages = useMemo(() => (data ? recapPages(yearRecap(data), { name: callName(actor.fullName, actor.nickname) }) : []), [data, actor.fullName, actor.nickname]);
  const look = useMemo(() => storyLook(brand), [brand]);
  const page = pages[at] || null;
  const tone = page?.summary || at % 2 === 0 ? "dark" : "light";
  const draw = useCallback((ctx, t) => drawYearPage(ctx, page, { look, tone, year, t }), [page, look, tone, year]);

  const close = useCallback(() => { if (historyIdx() > 0) navigate(-1); else navigate("/", { replace: true }); }, [navigate]);
  const go = useCallback(dir => setAt(i => Math.min(Math.max(0, pages.length - 1), Math.max(0, i + dir))), [pages.length]);
  useEffect(() => {
    const onKey = e => {
      if (e.key === "ArrowRight") go(1); else if (e.key === "ArrowLeft") go(-1); else if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, close]);
  const stage = useRef(null);
  useSwipe(stage, { onLeft: () => go(1), onRight: () => go(-1), onEdgeBack: close });

  return (
    <main className="story-page" ref={stage}>
      <header className="story-head">
        {pages.length > 0 && <div className="story-steps" aria-hidden="true">{pages.map((p, i) => <i key={p.id} className={i <= at ? "on" : ""} />)}</div>}
        <h1>Il tuo {year}{pages.length > 0 && <small role="status">pagina {at + 1} di {pages.length}</small>}</h1>
        {other && <button type="button" className="btn link sm" onClick={() => setParams({ anno: String(other) }, { replace: true })}>Vedi il {other}</button>}
        <button type="button" className="icon-btn story-close" aria-label="Chiudi" onClick={close}><X size={22} strokeWidth={1.75} aria-hidden="true" /></button>
      </header>
      {page ? (
        <>
          <div className="story-stage">
            <div className="story-frame">
              <StoryCanvas key={page.id} draw={draw} label={pageText(page)} onReady={setBlob} />
              <button type="button" className="story-tap prev" aria-label="Pagina precedente" disabled={at === 0} onClick={() => go(-1)}><ChevronLeft size={26} strokeWidth={1.75} aria-hidden="true" /></button>
              <button type="button" className="story-tap next" aria-label="Pagina successiva" disabled={at === pages.length - 1} onClick={() => go(1)}><ChevronRight size={26} strokeWidth={1.75} aria-hidden="true" /></button>
            </div>
          </div>
          <ShareBar blob={blob} filename={`il-mio-${year}-${page.id}.png`} />
        </>
      ) : (
        <div className="story-empty">
          {failed ? <><p>Non riesco a leggere i dati dell'anno. Controlla la connessione.</p><button type="button" className="btn lg" onClick={() => setAttempt(n => n + 1)}>Riprova</button></>
            : !data ? <p>Metto insieme il tuo anno…</p>
              : <p>Nel {year} non c'è ancora niente da raccontare. Allenamenti e diario finiscono qui man mano che li registri.</p>}
        </div>
      )}
    </main>
  );
}
