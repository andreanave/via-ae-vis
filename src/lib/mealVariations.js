// Cosa il coach deve sapere dell'alimentazione (Nave 10/12): solo le variazioni vere rispetto al piano.
// Scegliere un'alternativa già prevista (la seconda opzione al posto della prima) o dire quale frutto o verdura
// si è mangiato non è una variazione. Lo sono: pasto saltato, alimento fuori piano, pasto composto da sé,
// pasto dell'altro tipo di giorno.
import { COMPOSED, OTHER_DAY } from "./dayPlan.js";

const customOf = v => (v && typeof v === "object" ? v.custom : null);
const grams = g => (g == null || g === "" ? "" : ` ${String(g).replace(".", ",")} g`);

export function mealVariations(log) {
  if (!log || log.kind !== "meal") return [];
  if (log.status === "skipped") return [{ kind: "skipped", text: "Saltato" }];
  const out = [];
  const choices = log.choices || {};
  const other = choices[OTHER_DAY];
  if (other) out.push({ kind: "other-day", text: `Fatto il pasto del giorno ${other}` });
  const composed = choices[COMPOSED];
  if (composed?.items?.length) {
    out.push({ kind: "composed", text: `Composto dall'atleta: ${composed.items.map(i => `${i.name}${grams(i.grams)}`).join(", ")}` });
    return out;
  }
  for (const [key, value] of Object.entries(choices)) {
    if (key.startsWith("@")) continue;
    const c = customOf(value);
    if (!c) continue;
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
