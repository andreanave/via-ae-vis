// Note private datate del coach (Nave 11/12): raggruppate per mese, dal più recente.
export function groupNotesByMonth(notes) {
  const out = [];
  for (const n of [...notes].sort((a, b) => b.noted_on.localeCompare(a.noted_on))) {
    const month = n.noted_on.slice(0, 7);
    let g = out.at(-1);
    if (!g || g.month !== month) {
      const label = new Date(`${month}-15T12:00:00`).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
      out.push(g = { month, label: label.charAt(0).toUpperCase() + label.slice(1), notes: [] });
    }
    g.notes.push(n);
  }
  return out;
}

// «dal 10 dicembre», ma «dall'8» e «dall'11 dicembre».
export const fromDay = iso => {
  const d = new Date(`${iso}T12:00:00`);
  const n = d.getDate();
  return `${n === 8 || n === 11 ? "dall'" : "dal "}${d.toLocaleDateString("it-IT", { day: "numeric", month: "long" })}`;
};
