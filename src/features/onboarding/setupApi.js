import { supabase } from "../../lib/supabase.js";
import { todayIso } from "../../lib/format.js";
import { BASE_FORM, timesFrom, weightFrom, withIntakeTimes } from "../../lib/intake.js";

const must = ({ data, error }) => { if (error) throw error; return data; };

// Lo stato dell'avvio tra un atleta e un professionista, letto dai dati che ci sono già.
// asAthlete: l'atleta vede solo gli appuntamenti condivisi con lui.
export async function loadSetup(athleteId, professionalId, { asAthlete = false } = {}) {
  let appt = supabase.from("appointments").select("id").eq("athlete_id", athleteId).eq("status", "scheduled")
    .gte("starts_at", new Date(Date.now() - 864e5).toISOString()).limit(1);
  if (asAthlete) appt = appt.eq("shared", true); else appt = appt.eq("professional_id", professionalId);
  const [intake, checkin, plan, program, appointment] = await Promise.all([
    supabase.from("athlete_intakes").select("id, form, answers, status, sent_at, submitted_at, updated_at")
      .eq("athlete_id", athleteId).eq("professional_id", professionalId).maybeSingle().then(must),
    supabase.from("checkin_settings").select("athlete_id").eq("athlete_id", athleteId).maybeSingle().then(must),
    supabase.from("nutrition_plans").select("id").eq("athlete_id", athleteId).eq("status", "active").limit(1).then(must),
    supabase.from("programs").select("id").eq("athlete_id", athleteId).eq("status", "active").limit(1).then(must),
    appt.then(must),
  ]);
  return { intake, hasCheckin: Boolean(checkin), hasPlan: plan.length > 0, hasProgram: program.length > 0, hasAppointment: appointment.length > 0 };
}

// Collegamenti dell'atleta con l'avvio ancora aperto, con il nome del professionista.
export const loadOpenSetups = athleteId =>
  supabase.from("care_links")
    .select("id, modules, started_at, professional:profiles!care_links_professional_id_fkey(id, full_name)")
    .eq("athlete_id", athleteId).eq("status", "active").is("setup_done_at", null).order("started_at")
    .then(must);

export const finishSetup = linkId =>
  supabase.from("care_links").update({ setup_done_at: new Date().toISOString() }).eq("id", linkId).then(must);
export const reopenSetup = linkId =>
  supabase.from("care_links").update({ setup_done_at: null }).eq("id", linkId).then(must);

// ---------------------------------------------------------------- Questionari del coach
// Il questionario base del coach; se non ne ha ancora uno, quello di partenza dell'app (non salvato).
export async function loadDefaultForm(professionalId) {
  const rows = await supabase.from("intake_forms").select("id, name, sections, is_default, updated_at")
    .eq("professional_id", professionalId).order("is_default", { ascending: false }).order("updated_at", { ascending: false })
    .then(must);
  return rows.find(r => r.is_default) || rows[0] || { id: null, name: BASE_FORM.name, sections: BASE_FORM.sections, is_default: true };
}

export async function saveDefaultForm(professionalId, form) {
  const row = { name: form.name.trim() || BASE_FORM.name, sections: form.sections, is_default: true, updated_at: new Date().toISOString() };
  if (form.id) return supabase.from("intake_forms").update(row).eq("id", form.id).select("id, name, sections, is_default, updated_at").single().then(must);
  return supabase.from("intake_forms").insert({ ...row, professional_id: professionalId }).select("id, name, sections, is_default, updated_at").single().then(must);
}

// ---------------------------------------------------------------- Scheda anamnestica dell'atleta
export const sendIntake = (athleteId, professionalId, form) =>
  supabase.from("athlete_intakes")
    .insert({ athlete_id: athleteId, professional_id: professionalId, form: { name: form.name, sections: form.sections } })
    .select("id, form, answers, status, sent_at, submitted_at, updated_at").single().then(must);

export const reopenIntake = id =>
  supabase.from("athlete_intakes").update({ status: "sent" }).eq("id", id).select("id, status").single().then(must);

export const loadMyIntake = (athleteId, professionalId) =>
  supabase.from("athlete_intakes").select("id, form, answers, status, submitted_at, professional_id")
    .eq("athlete_id", athleteId).eq("professional_id", professionalId).maybeSingle().then(must);

export const saveAnswers = (id, answers) =>
  supabase.from("athlete_intakes").update({ answers }).eq("id", id).select("id, updated_at").single().then(must);

// Invio: le risposte diventano definitive e il peso dichiarato, se oggi non ce n'è già uno, è il primo dato del mattino.
// Gli orari indicati diventano gli orari della giornata, dove l'atleta non ne ha già scelti (Nave 10/12).
export async function submitIntake(intake, athleteId, answers) {
  await supabase.from("athlete_intakes").update({ answers, status: "done" }).eq("id", intake.id).select("id").single().then(must);
  try {
    const found = timesFrom(intake.form, answers);
    if (Object.keys(found.base).length || found.variant) {
      const { data, error } = await supabase.from("profiles").select("day_times").eq("id", athleteId).maybeSingle();
      if (!error) {
        const current = data?.day_times || {};
        const next = withIntakeTimes(current, found);
        if (JSON.stringify(next) !== JSON.stringify(current)) await supabase.from("profiles").update({ day_times: next }).eq("id", athleteId);
      }
    }
  } catch { /* gli orari si possono sempre mettere a mano da Orari della giornata */ }
  const weight = weightFrom(intake.form, answers);
  if (weight === null) return;
  const day = todayIso();
  const { data: existing } = await supabase.from("daily_entries").select("id, values, status")
    .eq("athlete_id", athleteId).eq("day", day).eq("moment", "morning").maybeSingle();
  if (existing?.values?.weight) return;
  const values = { ...(existing?.values || {}), weight: { v: weight, source: "manual" } };
  await supabase.from("daily_entries").upsert({ athlete_id: athleteId, day, moment: "morning", values, status: existing?.status || "draft",
    updated_at: new Date().toISOString() }, { onConflict: "athlete_id,day,moment" });
}

// Le schede anamnestiche dell'atleta (di solito una), prima quelle da compilare.
export const loadMyIntakes = athleteId =>
  supabase.from("athlete_intakes")
    .select("id, form, answers, status, submitted_at, professional_id, professional:profiles!athlete_intakes_professional_id_fkey(full_name)")
    .eq("athlete_id", athleteId).order("sent_at").then(must)
    .then(list => [...list].sort((a, b) => (a.status === "sent" ? 0 : 1) - (b.status === "sent" ? 0 : 1)));
