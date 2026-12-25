import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { CalendarX2, ChevronRight, Dumbbell, Moon, Scale } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { aiReadReason, callAi } from "../../lib/aiRead.js";
import { aliasNames, answer, explain, loadFor, onlyNames, readable } from "../../lib/askData.js";
import { callName, nameWithNickname, todayIso } from "../../lib/format.js";
import { loadCatalog } from "../training/trainingApi.js";
import { loadGroups, loadLinks } from "./announcementsApi.js";
import { SECTIONS } from "../../../supabase/functions/_shared/askQuery.js";
import AskChat, { AnswerHead, DataTable } from "../ask/AskChat.jsx";

const EXAMPLES = [
  { q: "Chi non fa il check-in da almeno 3 giorni?", icon: CalendarX2 },
  { q: "Come è cambiato il peso di tutti nell'ultimo mese?", icon: Scale },
  { q: "Confronta sonno e stress di questa settimana con la scorsa", icon: Moon },
  { q: "Serie allenanti per atleta nelle ultime 4 settimane", icon: Dumbbell },
];
const NEXT = { panoramica: "", report: "?sezione=report", allenamento: "?sezione=allenamento", nutrizione: "?sezione=nutrizione", chat: "?sezione=chat" };

// «Chiedi ai dati» (Nave 21/12): una piccola chat dove il coach cerca e confronta i dati dei suoi atleti in modi che
// l'app non ha già pronti. L'IA capisce solo la domanda, con i nomi sostituiti da sigle; i numeri li calcola l'app.
export default function AskPage() {
  const actor = useActor();
  const [ctx, setCtx] = useState(null); // { athletes, groups, catalog }

  useEffect(() => {
    let active = true;
    Promise.all([loadLinks(actor.id), loadGroups(actor.id).catch(() => []), loadCatalog(actor.id).catch(() => [])])
      .then(([links, groups, catalog]) => active && setCtx({ athletes: links.map(l => ({ ...l, name: nameWithNickname(l.full_name, l.nickname) })), groups, catalog }))
      .catch(() => active && setCtx({ athletes: [], groups: [], catalog: [], failed: true }));
    return () => { active = false; };
  }, [actor.id]);

  const reply = async (question, turns) => {
    const today = todayIso();
    const { text: safe, map, ambiguous } = aliasNames(question, ctx.athletes, ctx.groups);
    if (ambiguous.length) {
      const { name, codes } = ambiguous[0];
      const who = codes.map(c => ctx.athletes.find(a => a.id === map[c])?.name || ctx.groups.find(g => g.id === map[c])?.name);
      return { note: `«${name}» può essere ${who.join(" oppure ")}: riscrivi la domanda con nome e cognome.` };
    }
    const previous = turns.findLast(t => t.query)?.query || null;
    // «Nave e Toty» dopo una risposta: stessa ricerca, solo per loro (22/12). Non serve chiedere all'IA.
    const names = previous && onlyNames(safe);
    let query = names ? { ...previous, ...names } : null;
    if (!query) {
      const res = await callAi({ task: "query", text: safe, today, previous });
      if (res?.error) return { note: res.reason === "quota" ? "Hai usato tutte le domande di oggi. Domani si riparte." : aiReadReason(res.reason) };
      query = res.query;
    }
    if (query?.action === "open") {
      const a = ctx.athletes.find(x => x.id === map[query.athletes[0]]);
      return a ? { open: { to: `/atleti/${a.id}${NEXT[query.section]}`, label: `${callName(a.full_name, a.nickname)} · ${SECTIONS[query.section]}` } } : { note: "Non trovo questo atleta tra i tuoi." };
    }
    if (query?.action !== "data") return { note: "Questa domanda non riesco a trasformarla in una ricerca. Posso cercare e confrontare check-in, sedute, carichi, serie e pasti registrati." };
    let who = ctx.athletes;
    const group = query.group && ctx.groups.find(g => g.id === map[query.group]);
    if (query.group && !group) return { note: "Non trovo questo gruppo." };
    if (group) who = who.filter(a => group.links.includes(a.linkId));
    if (query.athletes !== "all") {
      const ids = query.athletes.map(c => map[c]);
      who = who.filter(a => ids.includes(a.id));
    }
    if (!who.length) return { note: "Non trovo questo atleta tra i tuoi." };
    const shown = readable(query, who.length);
    const data = await loadFor(supabase, shown, who.map(a => a.id), today);
    return { query, shown, how: explain(shown, who, ctx.athletes.length), result: answer(shown, who, data, { catalog: ctx.catalog, today }),
      after: shown !== query && !shown.compare ? "Per vedere l'andamento nel tempo scrivi i nomi, fino a 6 atleti." : "" };
  };

  return (
    <AskChat title="Chiedi ai dati" sub="Cerca e confronta i tuoi atleti" intro="Cosa vuoi sapere dei tuoi atleti?"
      examples={EXAMPLES} hint="L'IA legge solo la domanda, con sigle al posto dei nomi. I numeri li calcola l'app."
      offText="Le domande ai dati non sono attive per il tuo account." ready={Boolean(ctx)} reply={reply}
      error={ctx?.failed ? "Non riesco a leggere l'elenco degli atleti. Controlla la connessione e riapri la pagina." : ""}
      placeholder="Scrivi una domanda" next="E la settimana prima?">
      {t => (
        <>
          {t.open && <Link to={t.open.to} className="ask-link">Apri {t.open.label}<ChevronRight size={18} strokeWidth={2} aria-hidden="true" /></Link>}
          {t.result && <><AnswerHead how={t.how} /><DataTable query={t.shown} result={t.result} />{t.after && <p className="muted hint">{t.after}</p>}</>}
        </>
      )}
    </AskChat>
  );
}
