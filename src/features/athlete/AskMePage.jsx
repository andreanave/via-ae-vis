import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeftRight, ChartNoAxesColumn, ChevronRight, Dumbbell, ListChecks, MessageCircle, Scale, Utensils } from "lucide-react";
import { supabase } from "../../lib/supabase.js";
import { useActor } from "../../lib/assist.jsx";
import { aiReadReason, callAi } from "../../lib/aiRead.js";
import { answer, explain, loadFor } from "../../lib/askData.js";
import { answerExercise, answerMeal, answerSupplements, answerTodo, answerTotals, answerTraining, dayFor, findInPlan, foodRows, inPlanRows, nameMatches, ownRows, planAlternatives, titled } from "../../lib/askMe.js";
import { addDays } from "../../lib/checkinMath.js";
import { loadAlternatives } from "../../lib/foodAlternatives.js";
import { searchFoods } from "../../lib/foodApi.js";
import { matchFood } from "../../lib/foodMatch.js";
import { reference } from "../../lib/foodReference.js";
import { sourceLabel } from "../../lib/foodSources.js";
import { todayIso } from "../../lib/format.js";
import { usePractice } from "../../lib/practice.js";
import { MACRO_LABEL, noSwap } from "../../lib/substitution.js";
import { foodLabel, suggestSwaps, swapOption } from "../../lib/swapOptions.js";
import { readDraft, writeDraft } from "../../lib/useDraft.js";
import { ASK_PAGES } from "../../../supabase/functions/_shared/askMe.js";
import AskChat, { AnswerHead, DataTable } from "../ask/AskChat.jsx";
import { loadMealLogs } from "../nutrition/mealLogApi.js";
import { loadOverrides } from "../training/trainingApi.js";
import { useAthleteDay } from "./useAthleteDay.js";
import { isAlone } from "../../lib/soloState.js";

const EXAMPLES = [
  { q: "Cosa mangio a cena?", icon: Utensils, module: "nutrition" },
  { q: "Con cosa posso sostituire la pasta?", icon: ArrowLeftRight, module: "nutrition" },
  { q: "Quante proteine mi mancano oggi?", icon: ChartNoAxesColumn, module: "nutrition" },
  { q: "Che allenamento ho domani?", icon: Dumbbell, module: "training" },
  { q: "Confronta peso e sonno con la settimana scorsa", icon: Scale },
  { q: "Cosa mi manca da fare oggi?", icon: ListChecks },
];
const PATHS = { oggi: "/", report: "/report", andamento: "/andamento", dashboard: "/dashboard", allenamento: "/allenamento", sedute: "/allenamento/storico",
  esercizi: "/allenamento/storico?vista=esercizi", dieta: "/alimentazione", spesa: "/cucina", ricette: "/cucina/ricette", alimenti: "/catalogo", chat: "/messaggi", orari: "/orari", giorni: "/allenamento/giorni" };
const signed = v => `${v > 0 ? "+" : "−"}${Math.abs(Math.round(v))}`;
const optionRow = o => ({ label: foodLabel(o.food), value: `${o.grams} g`,
  sub: [o.delta.kcal !== null && Math.abs(o.delta.kcal) >= 1 ? `${signed(o.delta.kcal)} kcal` : "stesse calorie",
    o.judge.level !== "ok" ? o.judge.reason || `cambiano un po' ${(o.judge.warn || []).map(k => MACRO_LABEL[k]).filter(Boolean).join(" e ") || "le calorie"}` : ""].filter(Boolean).join(" · ") });

const bestFood = async name => {
  const [first] = await matchFood(name, q => searchFoods(q, 12));
  const top = first?.candidates.find(c => c.food.kcal !== null);
  return top && top.score >= 0.45 ? top.food : null;
};

// Scambio di un alimento del piano, con le stesse regole del pannello «Sostituisci» (e le scelte del coach).
async function answerSwap(q, ctx, { athleteId, agreedOnly }) {
  const content = ctx.plan?.content;
  if (!content) return { text: "Non hai ancora un piano alimentare attivo." };
  const hit = findInPlan(content, dayFor(ctx, ctx.today).dayType, q);
  if (!hit) return { how: q.food, text: `«${q.food}» non è nel tuo piano, quindi non so con quale quantità confrontarlo.`, coach: true };
  const { component, meal, grams, title } = hit;
  const how = `Al posto di ${component.name}${grams ? ` ${grams} g` : ""} · ${meal.name}`;
  const links = [{ to: `/alimentazione/pasto/${encodeURIComponent(meal.key)}`, label: `Apri ${meal.name.toLowerCase()}` }];
  if (noSwap(component.name)) return { how, text: "È un condimento: non serve sostituirlo.", links };
  const own = planAlternatives(hit), ownTitled = titled("Nel tuo piano", own);
  const agreed = agreedOnly && title !== "Frutta";
  const ref = grams ? await reference(component.name) : null;
  const slot = { grams, groupTitle: title, name: component.name, mealName: meal.name };
  const linked = ref ? (await loadAlternatives(athleteId, component.name).catch(() => [])).filter(r => !agreed || r.createdBy !== athleteId)
    .map(r => swapOption(ref, r.food, slot)).filter(o => o.food) : [];
  if (q.wanted) {
    if (!ref) return { how, text: "Per questo alimento non riesco a calcolare la quantità: scegli l'alternativa dal pasto.", rows: ownTitled, links };
    const food = await bestFood(q.wanted);
    if (!food) return { how, text: `Non trovo «${q.wanted}» nel catalogo.`, rows: ownTitled, links: [{ to: "/catalogo", label: "Cerca negli alimenti" }], coach: true };
    const known = linked.find(o => o.food.id === food.id);
    if (agreed && !known) return { how, text: `${foodLabel(food)}: ${isAlone() ? "nel tuo piano questa alternativa non c'è." : "il tuo coach vuole concordare le alternative prima."}`, rows: ownTitled, links, coach: true };
    const o = known || swapOption(ref, food, slot);
    if (!o.food) return { how, text: `${foodLabel(food)} non può prendere il posto di ${component.name}: non porta gli stessi nutrienti.`, rows: ownTitled, links, coach: true };
    if (!known && !o.judge.ok) return { how, text: `${foodLabel(food)} qui non va bene. ${o.judge.reason}`, rows: ownTitled, links, coach: true };
    return { how, text: "Sì, con questa quantità.", rows: [optionRow(o)], links };
  }
  const suggested = ref && !agreed ? (await suggestSwaps(ref, slot)).filter(o => !linked.some(l => l.food.id === o.food.id)) : [];
  // Al massimo otto proposte in tutto, divise per provenienza: prima il piano, poi le proprie, poi quelle calcolate.
  const mine = linked.map(optionRow).slice(0, Math.max(0, 8 - own.length));
  const others = suggested.filter(o => !own.some(x => nameMatches(x.label, o.food.name))).map(optionRow).slice(0, Math.max(0, 8 - own.length - mine.length));
  const rows = [...ownTitled, ...titled("Le tue alternative", mine), ...titled("Altre possibilità", others)];
  return rows.length ? { how, rows, links } : { how, text: agreed && !isAlone() ? "Il coach non ha messo alternative per questo alimento." : "Non trovo alternative adatte.", links, coach: true };
}

async function answerFood(q, ctx) {
  const food = await bestFood(q.food);
  const plan = ctx.plan?.content ? inPlanRows(ctx.plan.content, q.food) : [];
  const links = [{ to: "/catalogo", label: "Cerca negli alimenti" }];
  if (!food && !plan.length) return { how: q.food, text: "Non lo trovo né nel catalogo né nel tuo piano.", links };
  const grams = q.grams || 100;
  return { how: food ? `${foodLabel(food)}, ${grams} g · ${sourceLabel(food.source)}` : q.food,
    rows: [...(food ? foodRows(food, grams) : []), ...titled("Nel tuo piano", plan)],
    text: plan.length || !ctx.plan ? "" : "Nel tuo piano non c'è.", links };
}

const openPage = q => ({ how: "", links: [{ to: PATHS[q.page], label: `Apri ${ASK_PAGES[q.page]}` }] });

/** Risposta nel riquadro: righe, tabella dell'andamento, collegamenti e, se serve, la domanda da mandare al coach. */
function Reply({ turn, onCoach }) {
  return (
    <>
      <AnswerHead how={turn.how} />
      {turn.text && <p>{turn.text}</p>}
      {turn.result && <DataTable query={turn.query} result={turn.result} />}
      {turn.rows?.length > 0 && (
        <ul className="ask-rows">
          {turn.rows.map((r, i) => {
            const body = <><span className="ask-row-text"><span>{r.label}</span>{r.sub && <small>{r.sub}</small>}{r.share !== undefined && <span className="ask-bar" aria-hidden="true"><span style={{ width: `${Math.min(1, r.share) * 100}%` }} /></span>}</span>{r.value && <span className="num ask-row-value">{r.value}</span>}</>;
            return <li key={i} className={[r.head && "head", r.total && "total"].filter(Boolean).join(" ") || undefined}>{r.to ? <Link to={r.to}>{body}<ChevronRight size={16} strokeWidth={2} aria-hidden="true" /></Link> : <div>{body}</div>}</li>;
          })}
        </ul>
      )}
      {(turn.links?.length > 0 || turn.coach) && (
        <div className="ask-links">
          {turn.coach && onCoach && <button type="button" className="btn" onClick={() => onCoach(turn.q)}><MessageCircle size={18} strokeWidth={1.75} aria-hidden="true" />Chiedi al coach</button>}
          {turn.links?.map(l => <Link key={l.to} to={l.to} className="ask-link">{l.label}<ChevronRight size={18} strokeWidth={2} aria-hidden="true" /></Link>)}
        </div>
      )}
    </>
  );
}

// «Chiedi» dell'atleta (Nave 22/12): dieta, alimenti, dati e allenamenti a parole, senza cercare la schermata giusta.
// L'IA riceve solo la domanda e dice cosa cercare; la risposta la prepara l'app. Consigli e pareri restano al coach.
export default function AskMePage() {
  const actor = useActor();
  const navigate = useNavigate();
  const a = useAthleteDay(actor.id);
  const { nutrition } = usePractice();
  const [links, setLinks] = useState([]);
  useEffect(() => {
    let active = true;
    supabase.from("care_links").select("id, modules").eq("athlete_id", actor.id).eq("status", "active").then(({ data }) => active && setLinks(data || []));
    return () => { active = false; };
  }, [actor.id]);
  const loading = a.loading || (a.training?.loading && !a.training.program);

  const reply = async (question, turns) => {
    const today = todayIso();
    const previous = turns.findLast(t => t.query)?.query || null;
    const res = await callAi({ task: "ask", text: question, today, previous });
    if (res?.error) return { note: res.reason === "quota" ? "Hai usato tutte le domande di oggi. Domani si riparte." : aiReadReason(res.reason) };
    const q = res.ask;
    const ctx = { plan: a.plan, times: a.times, training: a.training, today };
    const done = await prepare(q, ctx);
    return { ...done, query: q.action === "coach" ? null : q };
  };

  const prepare = async (q, ctx) => {
    const { today } = ctx;
    const logs = day => loadMealLogs(actor.id, day);
    // Giorni passati: il piano di adesso vale solo da quando è attivo, e gli spostamenti di allora vanno riletti.
    if (["meal", "totals", "supplements"].includes(q.action) && q.day < today) {
      if (ctx.plan?.valid_from && q.day < ctx.plan.valid_from) return { how: "", text: "Quel giorno avevi un altro piano: qui posso rispondere solo sul piano di adesso." };
      ctx = { ...ctx, training: { ...ctx.training, overrides: await loadOverrides(actor.id, q.day) } };
    }
    switch (q.action) {
      case "meal": return answerMeal(q, ctx, await logs(q.day), /^(next|prossim)/i.test(q.meal || "") ? await logs(addDays(q.day, 1)) : []);
      case "totals": return answerTotals(q, ctx, await logs(q.day));
      case "supplements": return answerSupplements(q, ctx, await logs(q.day));
      case "todo": return answerTodo(a.day, a.checkin);
      case "swap": return answerSwap(q, ctx, { athleteId: actor.id, agreedOnly: nutrition.swaps === "agreed" });
      case "food": return answerFood(q, ctx);
      case "exercise": return answerExercise(q, ctx);
      case "open": return openPage(q);
      case "training": {
        const ids = q.muscle ? [...new Set((ctx.training?.program?.sessions || []).flatMap(s => s.exercises.map(e => e.exercise_id)).filter(Boolean))] : [];
        const { data } = ids.length ? await supabase.from("exercises").select("id, muscle_group").in("id", ids) : { data: [] };
        return answerTraining(q, ctx, new Map((data || []).map(e => [e.id, e.muscle_group])));
      }
      case "data": {
        const me = [{ id: actor.id, name: "" }];
        const [data, { data: catalog }] = await Promise.all([loadFor(supabase, q, [actor.id], today),
          q.muscle ? supabase.from("exercises").select("name, muscle_group") : { data: [] }]);
        const result = answer(q, me, data, { catalog: catalog || [], today });
        const how = explain(q, me, 1);
        if (result.empty) return { how, text: "Non ci sono dati registrati per questa richiesta." };
        return result.time ? { how, result } : { how, rows: ownRows(q, result), links: [{ to: "/andamento", label: "Andamento" }] };
      }
      default: return isAlone() ? { text: "Qui rispondo sul tuo piano, sugli alimenti, sugli allenamenti e sui tuoi dati. Per un consiglio su salute, dieta o allenamento serve un professionista." } : { text: "Su questo decide il tuo coach. Se vuoi gli preparo la domanda in chat: la rileggi e la invii tu.", coach: true };
    }
  };

  // La domanda va tra le bozze della chat, sotto a quello che c'era già scritto: la invia l'atleta.
  const toCoach = q => {
    const link = links[0];
    if (!link) { navigate("/messaggi"); return; }
    const key = `chat.${link.id}`, before = readDraft(key).trim();
    if (!before.endsWith(q)) writeDraft(key, [before, q].filter(Boolean).join("\n"));
    navigate(links.length > 1 ? "/messaggi" : `/messaggi/${link.id}`);
  };

  const examples = EXAMPLES.filter(e => !e.module || a.modules?.has(e.module));
  return (
    <AskChat title="Chiedi" sub="Dieta, allenamenti e i tuoi dati" intro="Cosa vuoi sapere?"
      examples={examples} hint="L'IA legge solo la domanda. La risposta la prepara l'app: piano e dati restano qui."
      offText="Le domande non sono attive per il tuo account." ready={!loading} reply={reply}
      placeholder="Scrivi una domanda" next="Continua: e domani?">
      {t => <Reply turn={t} onCoach={actor.assisting || isAlone() ? null : toCoach} />}
    </AskChat>
  );
}
