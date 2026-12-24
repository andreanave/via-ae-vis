// Quanto la ricetta si scosta dal pasto, in parole. In un file suo: la pagina del pasto non carica tutto il ricettario.
const r0 = v => Math.round(v || 0);
const NAMES = { carbs_g: "carboidrati", protein_g: "proteine", fat_g: "grassi", kcal: "kcal" };

// Lo scostamento più grande: "proteine −12 g".
export function fitNote(fit) {
  if (!fit.diff) return "Porzione base";
  if (fit.level === "ok") return "Sul tuo pasto";
  const [k, v] = ["carbs_g", "protein_g", "fat_g"].map(x => [x, fit.diff[x]]).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]))[0];
  return `${NAMES[k]} ${v > 0 ? "+" : "−"}${Math.abs(r0(v))} g`;
}
