import { useCallback, useEffect, useState } from "react";
import { supabase } from "../../lib/supabase.js";
import { soloState } from "../../lib/soloState.js";
import { buildDay } from "../../lib/dayPlan.js";
import { todayIso } from "../../lib/format.js";
import { supplementSchedule, syncSupplementPushes } from "../../lib/push.js";
import { planForDay, trainingOn } from "../../lib/trainingRotation.js";
import { loadDueWeekly, loadEntries, loadSettings } from "../checkin/checkinApi.js";
import { dayProgress } from "../../lib/dayReport.js";
import { addDays } from "../../lib/checkinMath.js";
import { loadActivePlan } from "../nutrition/nutritionApi.js";
import { loadDayTimes, loadMealLogs } from "../nutrition/mealLogApi.js";
import { useTrainingData } from "../training/useTrainingData.js";

const FAILED = Symbol("lettura fallita");

// Tutto quello che serve alla giornata dell'atleta: piano, seduta, check-in, diario e orari.
export function useAthleteDay(athleteId) {
  const training = useTrainingData(athleteId);
  const [state, setState] = useState(null);
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion(v => v + 1), []);

  useEffect(() => {
    let active = true;
    (async () => {
      const day = todayIso();
      let [links, plan, config, logs, times] = await Promise.all([
        supabase.from("care_links").select("modules, professional:profiles!care_links_professional_id_fkey(id, full_name)")
          .eq("athlete_id", athleteId).eq("status", "active").then(r => r.data || []),
        loadActivePlan(athleteId).catch(() => FAILED),
        loadSettings(athleteId).catch(() => null),
        loadMealLogs(athleteId, day).catch(() => []),
        loadDayTimes(athleteId).catch(() => FAILED),
      ]);
      // Gli avvisi degli integratori si riscrivono solo con piano e orari letti davvero: una lettura fallita
      // non deve cancellarli (lista vuota) né spostarli sugli orari standard.
      const trusted = plan !== FAILED && times !== FAILED;
      if (plan === FAILED) plan = null;
      if (times === FAILED) times = {};
      // Il check-in si calcola fuori di qui, quando si sa se oggi (e ieri) c'è la seduta (Nave 20/12).
      let checkinRaw = null;
      if (config) {
        const yesterday = addDays(day, -1);
        const [all, due] = await Promise.all([loadEntries(athleteId, yesterday, day), loadDueWeekly(athleteId, config).catch(() => ({ show: false }))]);
        checkinRaw = { day, yesterday, all, due };
      }
      // Integratori all'ora giusta con una push: solo per il proprio account (non quando il coach assiste).
      const { data: { session } } = await supabase.auth.getSession();
      if (trusted && session?.user?.id === athleteId) {
        try { syncSupplementPushes(athleteId, plan?.content ? supplementSchedule({ content: plan.content, times }) : []); } catch { /* */ }
      }
      if (active) setState({ links, plan, config, checkinRaw, logs, times, modules: new Set([...links.flatMap(l => l.modules || []), ...soloState().modules]) });
    })().catch(() => active && setState(s => s || { links: [], plan: null, checkinRaw: null, logs: [], times: {}, modules: new Set() }));
    return () => { active = false; };
  }, [athleteId, version]);

  let trainingItem = null;
  if (training.program) {
    const p = planForDay({ day: todayIso(), program: training.program, sessions: training.program.sessions, logs: training.workouts, overrides: training.overrides || [] });
    const name = p.workouts?.length > 1 ? p.workouts.map(w => w.session_name).join(" + ") : p.workout?.session_name || p.session?.name || "";
    // Ora vera della seduta di oggi, se è già partita: la giornata si mette in ordine attorno a quella.
    const started = (p.workouts?.[0] || p.workout)?.started_at;
    const at = started && (p.workouts?.[0] || p.workout)?.performed_on === todayIso()
      ? new Date(started).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit", hour12: false }) : null;
    trainingItem = {
      kind: p.kind, at,
      // Seduta prevista o in corso oggi (per i video da caricare già dal mattino, Nave 10/12).
      session: p.kind === "training" || p.kind === "resume" ? p.session || null : null,
      workout: p.kind === "resume" ? p.workout : null,
      label: `Allenamento${name ? ` · ${name}` : ""}`,
      detail: { resume: "In corso: riprendi", done: "Completato", skipped: "Saltato", training: training.pending ? "Da inviare" : "" }[p.kind] || "",
      to: p.kind === "resume" ? `/allenamento/seduta/${p.workout.id}` : "/allenamento",
    };
  }

  let checkin = null;
  if (state?.config && state.checkinRaw) {
    const { config } = state;
    const { day: today, yesterday, all, due } = state.checkinRaw;
    const rows = all.filter(r => r.day === today);
    const tToday = trainingOn(today, training), tYesterday = trainingOn(yesterday, training);
    // Fatto = tutte le voci obbligatorie del momento compilate (le note e le voci a parole sono facoltative).
    // Le voci sull'allenamento contano solo nei giorni con la seduta.
    const m = dayProgress(config, rows, "morning", tToday), e = dayProgress(config, rows, "evening", tToday);
    // Fine giornata di ieri non compilata (Nave 19/12): resta tra le cose da fare di oggi.
    const ye = dayProgress(config, all.filter(r => r.day === yesterday), "evening", tYesterday);
    checkin = {
      morning: { enabled: m.total > 0, done: m.done, answered: m.answered, total: m.total, rows },
      evening: { enabled: e.total > 0, done: e.done, answered: e.answered, total: e.total, rows },
      yesterdayEvening: { enabled: ye.total > 0, done: ye.done, answered: ye.answered, total: ye.total, day: yesterday },
      // Il settimanale si chiede la sera dell'ultimo giorno e resta finché non è inviato (Nave 13/12).
      weekly: { enabled: Boolean(due.show), done: Boolean(due.done), late: Boolean(due.late), end: due.end || null, draft: due.weekly?.status === "draft" },
    };
  }

  const day = state ? buildDay({ content: state.plan?.content || null, times: state.times, training: trainingItem, checkin, logs: state.logs, overrides: training?.overrides || [] }) : null;
  return { loading: !state, ...state, checkin, day, reload, trainingItem, training };
}
