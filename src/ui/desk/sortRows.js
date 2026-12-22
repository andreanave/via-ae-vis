// Ordinamento delle tabelle: i vuoti restano sempre in fondo, i testi seguono l'alfabeto italiano.
const empty = v => v === null || v === undefined || v === "";
export function compareValues(a, b) {
  if (typeof a === "string" || typeof b === "string") return String(a).localeCompare(String(b), "it", { sensitivity: "base", numeric: true });
  return a === b ? 0 : a < b ? -1 : 1;
}
export function sortRows(rows, columns, sort) {
  const col = sort && columns.find(c => c.key === sort.key && c.sort);
  if (!col) return rows;
  const dir = sort.dir === "desc" ? -1 : 1;
  return rows
    .map((row, i) => ({ row, i, v: col.sort(row) }))
    .sort((a, b) => {
      if (empty(a.v) || empty(b.v)) return Number(empty(a.v)) - Number(empty(b.v)) || a.i - b.i;
      return compareValues(a.v, b.v) * dir || a.i - b.i;
    })
    .map(x => x.row);
}
// Un clic ordina, il secondo inverte.
export const nextSort = (sort, col) => (sort?.key === col.key
  ? { key: col.key, dir: sort.dir === "desc" ? "asc" : "desc" }
  : { key: col.key, dir: col.first || "asc" });
