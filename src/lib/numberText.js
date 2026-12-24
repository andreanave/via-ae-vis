// Numeri scritti a mano: virgola o punto, niente altri segni.
export const cleanNumber = (raw, decimal = false) => {
  const s = String(raw ?? "").replace(/\./g, ",");
  if (!decimal) return s.split(",")[0].replace(/\D/g, "");
  const [int, ...dec] = s.replace(/[^\d,]/g, "").split(",");
  return dec.length ? `${int},${dec.join("")}` : int;
};
export const parseNumber = text => (/\d/.test(text) ? Number(text.replace(",", ".")) : null);
export const numberText = v => (v === null || v === undefined || v === "" ? "" : String(v).replace(".", ","));
