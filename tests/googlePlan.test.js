// Google Calendar nei due sensi: cosa si scrive su Google e cosa torna nell'agenda (revisione del 6/12).
import { describe, expect, it } from "vitest";
import { planGoogleSync } from "../supabase/functions/_shared/googlePlan.js";

const hex = "0123456789abcdef0123456789abcdef";
const uuid = "01234567-89ab-cdef-0123-456789abcdef";
const w = (over = {}) => ({ id: hex, title: "Check", start: "2026-12-10T09:00:00+00:00", end: "2026-12-10T09:30:00+00:00",
  upd: "2026-12-06T10:00:00+00:00", own: true, recurrence: null, exc: null, ...over });
const g = (over = {}) => ({ id: hex, status: "confirmed", updated: "2026-12-06T10:00:05Z",
  start: { dateTime: "2026-12-10T10:00:00+01:00" }, end: { dateTime: "2026-12-10T10:30:00+01:00" }, ...over });

describe("planGoogleSync", () => {
  it("riporta in agenda lo spostamento fatto dopo l'ultima modifica nell'app, senza riscriverlo su Google", () => {
    const p = planGoogleSync([w()], [g({ updated: "2026-12-06T11:00:00Z", start: { dateTime: "2026-12-10T11:00:00+01:00" }, end: { dateTime: "2026-12-10T11:30:00+01:00" } })]);
    expect(p.changes).toEqual([{ action: "move", id: uuid, start: "2026-12-10T10:00:00.000Z", end: "2026-12-10T10:30:00.000Z", gupd: "2026-12-06T11:00:00Z" }]);
    expect(p.put).toHaveLength(0);
  });

  it("vince l'app se è stata cambiata dopo Google; l'atleta non sposta gli appuntamenti dal suo calendario", () => {
    const moved = { updated: "2026-12-06T09:00:00Z", start: { dateTime: "2026-12-10T11:00:00+01:00" }, end: { dateTime: "2026-12-10T11:30:00+01:00" } };
    expect(planGoogleSync([w()], [g(moved)])).toMatchObject({ changes: [], put: [{ id: hex }] });
    expect(planGoogleSync([w({ own: false })], [g({ ...moved, updated: "2026-12-06T11:00:00Z" })])).toMatchObject({ changes: [], put: [{ id: hex }] });
  });

  it("un annullamento su Google annulla in agenda; uno identico all'app non cambia nulla", () => {
    expect(planGoogleSync([w()], [g({ status: "cancelled", updated: "2026-12-06T11:00:00Z" })]).changes).toEqual([{ action: "cancel", id: uuid, gupd: "2026-12-06T11:00:00Z" }]);
    expect(planGoogleSync([w()], [g({ updated: "2026-12-06T11:00:00Z" })])).toMatchObject({ changes: [], put: [{ id: hex }] });
  });

  it("non cancella mai gli impegni creati a mano nel calendario; cancella solo eventi dell'app non più voluti", () => {
    const p = planGoogleSync([], [g({ id: "q7m3k2n1abcdefghijklmnopqr" }), g({ id: "ffffffffffffffffffffffffffffffff" }), g({ id: "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", status: "cancelled" })]);
    expect(p.del).toEqual(["ffffffffffffffffffffffffffffffff"]);
  });

  it("una singola occorrenza spostata o annullata su Google diventa un'eccezione (una volta sola)", () => {
    const serie = w({ recurrence: ["RRULE:FREQ=WEEKLY"], exc: [] });
    const inst = { id: `${hex}_20261217T090000Z`, recurringEventId: hex, updated: "2026-12-06T11:00:00Z", status: "confirmed",
      originalStartTime: { dateTime: "2026-12-17T10:00:00+01:00" },
      start: { dateTime: "2026-12-17T12:00:00+01:00" }, end: { dateTime: "2026-12-17T12:30:00+01:00" } };
    expect(planGoogleSync([serie], [g(), inst]).changes).toEqual([{ action: "move_one", id: uuid, original_start: "2026-12-17T09:00:00.000Z",
      start: "2026-12-17T11:00:00.000Z", end: "2026-12-17T11:30:00.000Z", gupd: "2026-12-06T11:00:00Z" }]);
    expect(planGoogleSync([serie], [g(), { ...inst, status: "cancelled" }]).changes[0]).toMatchObject({ action: "cancel_one" });
    expect(planGoogleSync([{ ...serie, exc: ["2026-12-17T09:00:00+00:00"] }], [g(), inst]).changes).toEqual([]);
  });
});
