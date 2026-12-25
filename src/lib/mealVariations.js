// Cosa il coach deve sapere dell'alimentazione (Nave 10/12): solo le variazioni vere rispetto al piano.
// Scegliere un'alternativa già prevista (la seconda opzione al posto della prima) o dire quale frutto o verdura
// si è mangiato non è una variazione. Lo sono: pasto saltato, alimento fuori piano, pasto composto da sé,
// pasto dell'altro tipo di giorno.
import { COMPOSED, EXTRA_PREFIX, OTHER_DAY, composedMacros, isAdded, sameFood, swapQty } from "./dayPlan.js";

const customOf = v => (v && typeof v === "object" ? v.custom : null);
const VIA = { text: "descritto", photo: "da foto", manual: "valori a mano", search: "dal catalogo" };
const CONF = { high: "alta", medium: "media", low: "bassa" };
const signed = v => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(Math.round(v))} kcal`;
const grams = g => (g == null || g === "" ? "" : ` ${String(g).replace(".", ",")} g`);

export function mealVariations(log) {
  if (!log || log.kind !== "meal") return [];
  if (log.status === "skipped") return [{ kind: "skipped", text: "Saltato" }];
  // Spunta tolta (non ancora fatto, Nave 20/12): le scelte restano in sospeso, non sono cibo mangiato.
  if (log.status === "open") return [];
  const out = [];
  const choices = log.choices || {};
  const other = choices[OTHER_DAY];
  if (other) out.push({ kind: "other-day", text: `Fatto il pasto del giorno ${other}` });
  const composed = choices[COMPOSED];
  // Pasto fuori piano o extra (Nave 13/12): cosa, quanto, da dove vengono i valori e quanto sono attendibili.
  if (composed?.items?.length && composed.offPlan) {
    const o = composed.offPlan;
    const kcal = composedMacros(composed).kcal;
    const extra = o.mode === "extra" || String(log.item_key || "").startsWith(EXTRA_PREFIX);
    const how = [VIA[o.via] || "", o.aiUsed ? "stima con l'IA" : "", o.confidence ? `attendibilità ${CONF[o.confidence] || o.confidence}` : "", o.corrected ? "corretto dall'atleta" : ""].filter(Boolean).join(", ");
    const planned = !extra && Number(o.planned?.kcal) ? ` (piano ${Math.round(o.planned.kcal)} kcal, ${signed(kcal - o.planned.kcal)})` : "";
    out.push({ kind: extra ? "extra" : "off-plan", kcal, planned: extra ? 0 : Number(o.planned?.kcal) || 0,
      text: `${extra ? "Pasto extra" : "Fuori piano"}: ${composed.items.map(i => `${i.name}${grams(i.grams)}`).join(", ")} ≈ ${kcal} kcal${planned}${how ? ` · ${how}` : ""}` });
    return out;
  }
  if (composed?.items?.length) {
    out.push({ kind: "composed", text: `Composto dall'atleta: ${composed.items.map(i => `${i.name}${grams(i.grams)}`).join(", ")}` });
    return out;
  }
  for (const [key, value] of Object.entries(choices)) {
    if (key.startsWith("@")) continue;
    const c = customOf(value);
    if (!c) continue;
    if (c.skipped) { out.push({ kind: "swap", text: `Non mangiato: ${c.replaces?.name || c.name}${c.replaces?.label ? ` ${c.replaces.label}` : grams(c.replaces?.grams)}` }); continue; }
    if (sameFood(c)) { out.push({ kind: "quantity", text: `${c.name}: ${c.grams} g invece di ${swapQty(c)}` }); continue; }
    if (isAdded(c)) { out.push({ kind: "recalibrated", text: `Aggiunto per compensare: ${c.name}${grams(c.grams)}` }); continue; }
    out.push(c.by === "ricalibra"
      ? { kind: "recalibrated", text: `Ricalibrato: ${c.name}${grams(c.grams)} al posto di${grams(c.replaces?.grams)}` }
      : { kind: "swap", text: `Fuori piano: ${c.name}${grams(c.grams)} al posto di ${c.replaces?.name || "quanto previsto"}${grams(c.replaces?.grams)}` });
  }
  return out;
}

// I pasti da mostrare al coach: quelli con una variazione o con una nota dell'atleta.
export const mealsToReport = logs => (logs || []).filter(l => l.kind === "meal")
  .map(l => ({ log: l, variations: mealVariations(l) }))
  .filter(x => x.variations.length || (x.log.note || "").trim());

// Scostamento stimato di un giorno dovuto ai pasti fuori piano ed extra (per il coach): somma delle differenze
// rispetto ai pasti sostituiti più gli extra. Gli altri pasti restano quelli del piano (presunti o registrati).
export function offPlanDay(logs) {
  let delta = 0, offPlan = 0, extras = 0, estimated = 0;
  for (const l of logs || []) for (const v of mealVariations(l)) {
    if (v.kind === "off-plan") { offPlan++; estimated += v.kcal; delta += v.planned ? v.kcal - v.planned : 0; }
    if (v.kind === "extra") { extras++; estimated += v.kcal; delta += v.kcal; }
  }
  return { delta: Math.round(delta), offPlan, extras, estimated: Math.round(estimated) };
}

// Nota per il coach del pasto stimato (Nave 20/12): cosa, quanto, rispetto a quale pasto del piano.
// Va nel campo nota del pasto, così compare fra le note «da rispondere» del coach. La riga si riconosce
// dal prefisso: correggendo il pasto si sostituisce, il resto della nota dell'atleta resta com'è.
export const ESTIMATE_PREFIX = "Stima del pasto:";
export function offPlanNote(composed, { mealName = "", extra = false } = {}) {
  if (!composed?.items?.length) return "";
  const o = composed.offPlan || {};
  const kcal = composedMacros(composed).kcal;
  const plan = Number(o.planned?.kcal) || 0;
  const what = composed.items.map(i => `${i.name}${grams(i.grams || null)}`).join(", ");
  const how = [o.aiUsed ? "stima con l'IA" : VIA[o.via] || "", o.confidence ? `attendibilità ${CONF[o.confidence] || o.confidence}` : ""].filter(Boolean).join(", ");
  const head = extra ? "pasto extra, in più rispetto al piano" : `al posto di «${mealName || "pasto del piano"}»`;
  const diff = !extra && plan ? ` (piano ${Math.round(plan)} kcal, ${signed(kcal - plan)})` : "";
  return `${ESTIMATE_PREFIX} ${head}. ${what} ≈ ${kcal} kcal${diff}${how ? ` · ${how}` : ""}`.slice(0, 600);
}
export function withEstimateNote(note, line) {
  const keep = String(note || "").split("\n").filter(l => !l.startsWith(ESTIMATE_PREFIX)).join("\n").trim();
  return [keep, line].filter(Boolean).join("\n").slice(0, 1000);
}
