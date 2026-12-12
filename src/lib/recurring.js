// Messaggi ricorrenti del coach (Nave 11/12): giorni della settimana e testo "Ogni lunedì e giovedì alle 08:00".

// Ordine italiano, da lunedì; il valore è quello del database (0 = domenica, come extract(dow)).
export const WEEKDAYS = [
  { dow: 1, short: "L", name: "lunedì" }, { dow: 2, short: "M", name: "martedì" }, { dow: 3, short: "M", name: "mercoledì" },
  { dow: 4, short: "G", name: "giovedì" }, { dow: 5, short: "V", name: "venerdì" }, { dow: 6, short: "S", name: "sabato" },
  { dow: 0, short: "D", name: "domenica" },
];

const list = names => (names.length < 2 ? names[0] || "" : `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}`);

export const hm = time => String(time || "").slice(0, 5);

export const recurringLabel = ({ weekdays = [], send_at }) => {
  const days = WEEKDAYS.filter(d => weekdays.includes(d.dow));
  const when = days.length === 7 ? "Ogni giorno"
    : days.length === 5 && days.every(d => d.dow >= 1 && d.dow <= 5) ? "Dal lunedì al venerdì"
      : `Ogni ${list(days.map(d => d.name))}`;
  return `${when} alle ${hm(send_at)}`;
};

// Prossimo invio (ora del telefono, che per gli atleti italiani coincide con quella di Roma usata dal server).
export const nextSend = ({ weekdays = [], send_at, last_sent_on }, now = new Date()) => {
  const [h, m] = hm(send_at).split(":").map(Number);
  for (let k = 0; k < 8; k++) {
    const d = new Date(now);
    d.setDate(d.getDate() + k);
    d.setHours(h, m, 0, 0);
    const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    if (!weekdays.includes(d.getDay()) || d < now || last_sent_on === iso) continue;
    return d;
  }
  return null;
};
