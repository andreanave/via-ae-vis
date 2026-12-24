// Settimana del Report: per ogni domanda attiva, il valore di ogni giorno e la media automatica.
import { FIELD_BY_KEY } from "./checkinFields.js";
import { aggregateField, choiceCounts, choiceText, dailyValue, groupEntries, weekDays } from "./checkinMath.js";

// Domande giornaliere attive, senza doppioni (una domanda può stare al mattino e alla sera).
export const dailyKeys = config => [...new Set([...(config?.morning || []), ...(config?.evening || [])])]
  .filter(k => FIELD_BY_KEY[k]);

export const hasAnswer = cell => !(cell?.v === null || cell?.v === undefined || cell.v === "" || (Array.isArray(cell.v) && !cell.v.length));

export function weekTable(config, entries, weekEnd) {
  const days = weekDays(weekEnd);
  const byDay = groupEntries(entries);
  // In fondo, le voci che l'atleta ha aggiunto a mano in questa settimana.
  const extra = (config?.extras || []).map(x => x.key).filter(k => days.some(d => hasAnswer(dailyValue(byDay[d], k))));
  const rows = [...dailyKeys(config), ...extra].map(key => {
    const field = FIELD_BY_KEY[key];
    const values = days.map(d => dailyValue(byDay[d], key)?.v ?? null);
    const agg = aggregateField(key, days, byDay);
    return { key, field, values, value: agg.value, count: agg.count, days: agg.days, none: agg.none, choices: choiceText(choiceCounts(key, days, byDay)), unavailable: agg.unavailable };
  });
  return { days, rows };
}

// Testo della media: "71 kg di media · 2 pesate", "Nessuna pesata questa settimana".
export function averageText(row, format) {
  const { field, value, count, days = count } = row;
  const noun = field.countLabel || "giorni";
  const one = { pesate: "pesata", giorni: "giorno", evacuazioni: "evacuazione" }[noun] || noun;
  if (field.type === "text") return count ? `${count} ${count === 1 ? "nota" : "note"}${days > 1 ? ` in ${days} giorni` : ""}` : "Nessuna nota";
  if (row.unavailable) return "Sedute non disponibili: riapri per riprovare";
  if (field.key === "workouts_done" && value === 0) return "Nessuna seduta questa settimana";
  if (field.type === "bristol" && (value === null || value === undefined) && row.none) return `Nessuna evacuazione · ${row.none} ${row.none === 1 ? "giorno segnato" : "giorni segnati"}`;
  if (field.type === "choice") return count ? row.choices || `${count} ${count === 1 ? "giorno segnato" : "giorni segnati"}` : "Niente da segnalare";
  if (value === null || value === undefined) return field.key === "weight" ? "Nessuna pesata questa settimana" : "Nessun dato questa settimana";
  if (field.agg === "none") return count ? `${count} ${count === 1 ? "giorno" : "giorni"}` : "Nessun dato";
  const unit = field.unit && field.type !== "scale" ? ` ${field.unit}` : field.type === "scale" ? ` / ${field.max}` : "";
  // Un valore solo non è una media (Nave 13/12): «80 kg · una sola pesata».
  if (field.agg !== "sum" && count === 1) return `${format(value, field)}${unit} · ${one === "giorno" ? "un giorno solo" : `una sola ${one}`}`;
  const verb = field.agg === "sum" ? "in totale" : "di media";
  return `${format(value, field)}${unit} ${verb} · ${count} ${count === 1 ? one : noun}`;
}
