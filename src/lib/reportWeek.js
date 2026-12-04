// Settimana del Report: per ogni domanda attiva, il valore di ogni giorno e la media automatica.
import { FIELD_BY_KEY } from "./checkinFields.js";
import { aggregateField, dailyValue, groupEntries, weekDays } from "./checkinMath.js";

// Domande giornaliere attive, senza doppioni (una domanda può stare al mattino e alla sera).
export const dailyKeys = config => [...new Set([...(config?.morning || []), ...(config?.evening || [])])]
  .filter(k => FIELD_BY_KEY[k]);

export function weekTable(config, entries, weekEnd) {
  const days = weekDays(weekEnd);
  const byDay = groupEntries(entries);
  const rows = dailyKeys(config).map(key => {
    const field = FIELD_BY_KEY[key];
    const values = days.map(d => dailyValue(byDay[d], key)?.v ?? null);
    const agg = aggregateField(key, days, byDay);
    return { key, field, values, value: agg.value, count: agg.count };
  });
  return { days, rows };
}

// Testo della media: "71 kg di media · 2 pesate", "Nessuna pesata questa settimana".
export function averageText(row, format) {
  const { field, value, count } = row;
  const noun = field.countLabel || "giorni";
  const one = { pesate: "pesata", giorni: "giorno", evacuazioni: "evacuazione" }[noun] || noun;
  if (field.type === "text") return count ? `${count} ${count === 1 ? "nota" : "note"}` : "Nessuna nota";
  if (field.type === "choice") return count ? `${count} ${count === 1 ? "giorno segnato" : "giorni segnati"}` : "Niente da segnalare";
  if (value === null || value === undefined) return field.key === "weight" ? "Nessuna pesata questa settimana" : "Nessun dato questa settimana";
  if (field.agg === "none") return count ? `${count} ${count === 1 ? "giorno" : "giorni"}` : "Nessun dato";
  const unit = field.unit && field.type !== "scale" ? ` ${field.unit}` : field.type === "scale" ? ` / ${field.max}` : "";
  const verb = field.agg === "sum" ? "in totale" : "di media";
  return `${format(value, field)}${unit} ${verb} · ${count} ${count === 1 ? one : noun}`;
}
