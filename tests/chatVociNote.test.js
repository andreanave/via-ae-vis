// Nave 11/12: nota della volta scorsa, risposte salvate, vocali, reazioni e ricerca in chat.
import { describe, expect, it } from "vitest";
import { previousNote } from "../src/lib/trainingRotation.js";
import { baseMime, clock, pickMime, voiceBody, voiceExt, voicePath, voiceSeconds } from "../src/lib/voice.js";
import { fillReply, mergeReply, reactionSummary, replyTitle, searchMessages } from "../src/lib/chatTools.js";

describe("nota della volta scorsa", () => {
  const ex = { id: "row-new", name: "Panca piana" };
  const workouts = [
    { id: "w1", status: "done", performed_on: "2026-12-01", exercise_notes: { "row-old": "Spalla dx fastidio, scendi più lento" } },
    { id: "w2", status: "done", performed_on: "2026-12-04", exercise_notes: {} },
    { id: "w3", status: "in_progress", performed_on: "2026-12-11", exercise_notes: { "row-new": "oggi" } },
    { id: "w4", status: "done", performed_on: "2026-12-02", exercise_notes: { "row-x": "Altro esercizio" } },
  ];
  const sets = [
    { workout_id: "w1", session_exercise_id: "row-old", exercise_name: "Panca piana" },
    { workout_id: "w4", session_exercise_id: "row-x", exercise_name: "Rematore" },
  ];
  it("trova l'ultima nota sullo stesso esercizio anche se la scheda è cambiata, saltando sedute senza nota", () => {
    expect(previousNote({ exercise: ex, workouts, sets, excludeWorkoutId: "w3" })).toEqual({ text: "Spalla dx fastidio, scendi più lento", day: "2026-12-01", workoutId: "w1", left: 2 });
  });
  it("usa la stessa riga della scheda quando c'è, e ignora la seduta in corso e le note vuote", () => {
    const w = [...workouts, { id: "w5", status: "done", performed_on: "2026-12-08", exercise_notes: { "row-new": "  Presa più larga  " } }, { id: "w6", status: "done", performed_on: "2026-12-09", exercise_notes: { "row-new": "  " } }];
    expect(previousNote({ exercise: ex, workouts: w, sets, excludeWorkoutId: "w3" })?.text).toBe("Presa più larga");
  });
  it("niente nota: null", () => {
    expect(previousNote({ exercise: { id: "z", name: "Stacco" }, workouts, sets })).toBeNull();
  });
});

describe("vocali", () => {
  it("sceglie AAC in mp4 se c'è, altrimenti webm", () => {
    expect(pickMime(t => t.startsWith("audio/mp4"))).toBe("audio/mp4;codecs=mp4a.40.2");
    expect(pickMime(t => t.startsWith("audio/webm"))).toBe("audio/webm;codecs=opus");
    expect(pickMime(() => false)).toBe("");
  });
  it("percorso, estensione, durata e testo", () => {
    expect(baseMime("audio/webm;codecs=opus")).toBe("audio/webm");
    expect(voiceExt("audio/mp4")).toBe("mp4");
    expect(voiceExt("")).toBe("mp4");
    expect(voicePath("L", "M", "audio/webm;codecs=opus")).toBe("L/M.webm");
    expect(voiceSeconds(400)).toBe(1);
    expect(voiceSeconds(12_400)).toBe(12);
    expect(voiceSeconds(999_000)).toBe(300);
    expect(clock(92)).toBe("1:32");
    expect(voiceBody(7)).toBe("Messaggio vocale · 0:07");
  });
});

describe("risposte salvate", () => {
  it("{nome} diventa il nome dell'atleta; senza nome la frase resta pulita", () => {
    expect(fillReply("Ottimo lavoro {nome}, continua così!", "Nave")).toBe("Ottimo lavoro Nave, continua così!");
    expect(fillReply("Ottimo lavoro {nome}!", "")).toBe("Ottimo lavoro!");
    expect(fillReply("Ciao {nome}, ci sentiamo. {nome} ricorda le foto", "Pino")).toBe("Ciao Pino, ci sentiamo. Pino ricorda le foto");
  });
  it("si accoda al testo già scritto e ha un titolo anche senza sceglierlo", () => {
    expect(mergeReply("", "B")).toBe("B");
    expect(mergeReply("A  ", "B")).toBe("A\nB");
    expect(replyTitle({ title: "", body: "Mandami le foto di domenica mattina a digiuno, grazie" })).toBe("Mandami le foto di domenica mattina");
  });
});

describe("reazioni e ricerca", () => {
  it("raggruppa le reazioni e segna la mia", () => {
    const r = [{ message_id: "m", profile_id: "a", emoji: "🔥" }, { message_id: "m", profile_id: "b", emoji: "🔥" }, { message_id: "m", profile_id: "b", emoji: "👍" }, { message_id: "x", profile_id: "a", emoji: "👍" }];
    expect(reactionSummary(r, "m", "a")).toEqual([{ emoji: "👍", count: 1, mine: false }, { emoji: "🔥", count: 2, mine: true }]);
  });
  it("trova senza badare ad accenti e maiuscole, dal più recente, esclusi i vocali", () => {
    const msgs = [
      { id: "1", body: "Perché il pane di segale?", created_at: "2026-12-01T10:00:00Z" },
      { id: "2", body: "Messaggio vocale · 0:05", audio_path: "l/2.mp4", created_at: "2026-12-02T10:00:00Z" },
      { id: "3", body: "Ok, PANE tostato va bene", created_at: "2026-12-03T10:00:00Z" },
    ];
    const found = searchMessages(msgs, "pane");
    expect(found.map(f => f.m.id)).toEqual(["3", "1"]);
    expect(found[0]).toMatchObject({ before: "Ok, ", match: "PANE", after: " tostato va bene" });
    expect(searchMessages(msgs, "perche").map(f => f.m.id)).toEqual(["1"]);
    expect(searchMessages(msgs, "v")).toEqual([]);
    expect(searchMessages(msgs, "vocale")).toEqual([]);
  });
});

import { nextSend, recurringLabel } from "../src/lib/recurring.js";
describe("messaggi ricorrenti", () => {
  it("descrive i giorni in italiano, da lunedì", () => {
    expect(recurringLabel({ weekdays: [1], send_at: "08:00:00" })).toBe("Ogni lunedì alle 08:00");
    expect(recurringLabel({ weekdays: [0, 3], send_at: "19:30" })).toBe("Ogni mercoledì e domenica alle 19:30");
    expect(recurringLabel({ weekdays: [1, 2, 3, 4, 5], send_at: "07:00" })).toBe("Dal lunedì al venerdì alle 07:00");
    expect(recurringLabel({ weekdays: [0, 1, 2, 3, 4, 5, 6], send_at: "07:00" })).toBe("Ogni giorno alle 07:00");
  });
  it("prossimo invio: salta oggi se è già partito o l'ora è passata", () => {
    const fri = new Date(2026, 11, 11, 9, 0); // venerdì 11/12 ore 9
    expect(nextSend({ weekdays: [5], send_at: "10:00" }, fri).getDate()).toBe(11);
    expect(nextSend({ weekdays: [5], send_at: "08:00" }, fri).getDate()).toBe(18);
    expect(nextSend({ weekdays: [5], send_at: "10:00", last_sent_on: "2026-12-11" }, fri).getDate()).toBe(18);
    expect(nextSend({ weekdays: [1], send_at: "08:00" }, fri).getDate()).toBe(14);
  });
});
