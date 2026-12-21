// Agenda: dalle righe di appointments alle occorrenze di un periodo (serie ricorrenti ed eccezioni comprese).
const DAY = 864e5;
const iso = t => new Date(t).toISOString();

// Occorrenze di una serie tra from e to (Date o ISO). monthly = stesso giorno del mese.
function seriesStarts(a, from, to) {
  const out = [];
  const start = new Date(a.starts_at);
  const until = a.repeat_until ? new Date(`${a.repeat_until}T23:59:59`) : null;
  const end = until && until < to ? until : to;
  for (let k = 0, t = new Date(start); t <= end && k < 1000; k++) {
    if (t >= from) out.push(new Date(t));
    if (a.repeat === "monthly") { t = new Date(start); t.setMonth(start.getMonth() + k + 1); }
    else t = new Date(start.getTime() + (k + 1) * (a.repeat === "biweekly" ? 14 : 7) * DAY);
  }
  return out;
}

/**
 * rows: righe di appointments. Ritorna [{ ...riga, start: ISO, occurrence: ISO originale, seriesId }] ordinate,
 * senza annullati. Un'eccezione (series_id) sostituisce l'occorrenza con lo stesso original_start.
 */
export function occurrences(rows, from, to) {
  const f = new Date(from), t = new Date(to);
  const exceptions = rows.filter(r => r.series_id);
  const replaced = new Set(exceptions.map(r => `${r.series_id}|${iso(r.original_start)}`));
  const out = [];
  for (const r of rows) {
    if (r.series_id) {
      const s = new Date(r.starts_at);
      if (r.status === "scheduled" && s >= f && s <= t) out.push({ ...r, start: iso(s), occurrence: iso(r.original_start), seriesId: r.series_id });
      continue;
    }
    if (r.status !== "scheduled") continue;
    if (!r.repeat) {
      const s = new Date(r.starts_at);
      if (s >= f && s <= t) out.push({ ...r, start: iso(s), occurrence: iso(s), seriesId: null });
      continue;
    }
    for (const s of seriesStarts(r, f, t)) {
      if (replaced.has(`${r.id}|${iso(s)}`)) continue;
      out.push({ ...r, start: iso(s), occurrence: iso(s), seriesId: r.id });
    }
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

// Giorno locale YYYY-MM-DD di un istante.
export const localDay = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
export const timeOf = t => new Date(t).toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });

// Nuova scadenza proposta per "Posticipa": domani, lunedì prossimo, tra una settimana.
export function postponeOptions(today) {
  const d = new Date(`${today}T12:00:00`);
  const add = n => { const x = new Date(d); x.setDate(x.getDate() + n); return localDay(x); };
  const toMonday = ((8 - d.getDay()) % 7) || 7;
  return [["Domani", add(1)], ["Lunedì", add(toMonday)], ["Tra una settimana", add(7)]];
}

// Giorni (YYYY-MM-DD) a partire da day, aggiungendo n giorni di calendario.
export const shiftDay = (day, n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return localDay(d); };
// Lunedì della settimana di day.
export const weekStart = day => { const d = new Date(`${day}T12:00:00`); return shiftDay(day, -((d.getDay() + 6) % 7)); };
// Le 6 settimane (42 giorni, da lunedì) che mostrano il mese di day.
export function monthGrid(day) {
  const first = `${day.slice(0, 7)}-01`;
  const start = weekStart(first);
  return Array.from({ length: 42 }, (_, i) => shiftDay(start, i));
}
export const shiftMonth = (day, n) => { const d = new Date(`${day.slice(0, 7)}-01T12:00:00`); d.setMonth(d.getMonth() + n); return localDay(d); };

// Prossima scadenza di un'attività ricorrente (come il trigger coach_task_next).
export function taskStep(day, repeat) {
  if (repeat === "monthly") { const d = new Date(`${day}T12:00:00`); d.setMonth(d.getMonth() + 1); return localDay(d); }
  return shiftDay(day, repeat === "biweekly" ? 14 : 7);
}
// Giorni in cui un'attività cade tra from e to: la scadenza e, se si ripete, le prossime (previste, non ancora create).
export function taskDays(task, from, to) {
  if (!task.due_on) return [];
  const out = [];
  for (let d = task.due_on, k = 0; d <= to && k < 200; d = taskStep(d, task.repeat), k++) {
    if (d >= from) out.push({ day: d, planned: k > 0 });
    if (!task.repeat) break;
  }
  return out;
}

export const REPEAT_LABEL = { weekly: "ogni settimana", biweekly: "ogni due settimane", monthly: "ogni mese" };
export const TASK_KINDS = [
  ["task", "Attività"], ["payment", "Pagamento da verificare"], ["nutrition", "Rinnovo dell'alimentazione"], ["note", "Appunto"],
];

// Appuntamenti che si sovrappongono uno accanto all'altro nella griglia oraria: a ognuno la sua corsia e
// quante corsie ha il suo gruppo. items: [{ start: ISO, duration_min }]. Ritorna [{ item, from, to, lane, lanes }] in minuti.
export function agendaLanes(items) {
  const mins = t => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
  const list = items.map(item => { const from = mins(item.start); return { item, from, to: Math.min(1440, from + Math.max(15, item.duration_min || 30)) }; })
    .sort((a, b) => a.from - b.from || b.to - a.to);
  let group = [], ends = [], groupEnd = -1;
  const close = () => { group.forEach(x => { x.lanes = ends.length; }); group = []; ends = []; };
  for (const x of list) {
    if (x.from >= groupEnd) close();
    let lane = ends.findIndex(end => end <= x.from);
    if (lane < 0) lane = ends.length;
    ends[lane] = x.to; x.lane = lane;
    group.push(x); groupEnd = Math.max(...ends);
  }
  close();
  return list;
}
