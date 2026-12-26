// Confronto fra gli appuntamenti dell'app e il calendario "PhysioGraph" su Google: decide cosa scrivere su Google
// e cosa riportare nell'agenda. JavaScript semplice: lo usa l'edge function "google" (Deno) e lo provano i test.
//
// Regole (revisione del 6/12):
//  - Su Google si toccano solo gli eventi dell'app (id = id dell'appuntamento senza trattini, 32 cifre esadecimali).
//    Un impegno creato a mano nel calendario dedicato non si cancella mai.
//  - Vince l'ultima modifica: se l'evento su Google è stato cambiato dopo l'ultima modifica nell'app
//    (updated di Google > upd dell'appuntamento) e l'orario è diverso, lo spostamento o l'annullamento
//    torna nell'agenda (solo per il coach che ha creato l'appuntamento: l'atleta chiede lo spostamento dall'app).
//  - Una singola occorrenza di una serie spostata o annullata su Google diventa un'eccezione nell'agenda.
//  - Gli eventi riportati nell'agenda non si riscrivono su Google in questo giro: l'agenda rimette in coda
//    l'utente e il giro dopo li allinea (così non si torna mai all'orario vecchio).

export const isAppId = id => /^[0-9a-f]{32}$/.test(String(id || ""));
export const toUuid = hex => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

const ms = v => (v ? Date.parse(v) : NaN);
const when = t => (t && (t.dateTime || t.date)) || null;
const iso = v => new Date(ms(v)).toISOString();

/**
 * @param {Array<{id,start,end,upd,own,recurrence,exc}>} wanted  eventi che l'app vuole (google_events)
 * @param {Array<object>} items  eventi del calendario su Google (anche cancellati: showDeleted=true)
 * @returns {{ put: object[], del: string[], changes: object[] }}
 */
export function planGoogleSync(wanted, items) {
  const masters = new Map();
  const instances = [];
  for (const g of items || []) {
    if (g.recurringEventId) instances.push(g);
    else if (isAppId(g.id)) masters.set(g.id, g);
  }
  const want = new Map(wanted.map(w => [w.id, w]));
  const put = [], del = [], changes = [];

  for (const w of wanted) {
    const g = masters.get(w.id);
    const later = g && w.own && ms(g.updated) > ms(w.upd);
    if (later && g.status === "cancelled") {
      changes.push({ action: "cancel", id: toUuid(w.id), gupd: g.updated });
      continue;
    }
    if (later) {
      const gs = ms(when(g.start)), ge = ms(when(g.end));
      if (Number.isFinite(gs) && Number.isFinite(ge) && (gs !== ms(w.start) || ge !== ms(w.end))) {
        changes.push({ action: "move", id: toUuid(w.id), start: iso(when(g.start)), end: iso(when(g.end)), gupd: g.updated });
        continue;
      }
    }
    put.push(w);
  }

  // Occorrenze di una serie cambiate su Google (dopo l'ultima modifica della serie nell'app).
  for (const g of instances) {
    const w = want.get(g.recurringEventId);
    if (!w || !w.own || !w.recurrence || !(ms(g.updated) > ms(w.upd))) continue;
    const orig = when(g.originalStartTime);
    if (!orig || !Number.isFinite(ms(orig))) continue;
    if ((w.exc || []).some(x => ms(x) === ms(orig))) continue; // già un'eccezione nell'agenda
    const series = toUuid(w.id);
    if (g.status === "cancelled") {
      changes.push({ action: "cancel_one", id: series, original_start: iso(orig), gupd: g.updated });
      continue;
    }
    const gs = ms(when(g.start)), ge = ms(when(g.end));
    const len = ms(w.end) - ms(w.start);
    if (Number.isFinite(gs) && Number.isFinite(ge) && (gs !== ms(orig) || ge - gs !== len)) {
      changes.push({ action: "move_one", id: series, original_start: iso(orig), start: iso(when(g.start)), end: iso(when(g.end)), gupd: g.updated });
    }
  }

  // Si cancellano solo eventi dell'app che l'app non vuole più.
  for (const [id, g] of masters) if (g.status !== "cancelled" && !want.has(id)) del.push(id);
  return { put, del, changes };
}
