import { describe, expect, it } from "vitest";

// Oggi: in vista solo i video dell'ultima seduta, gli arretrati dietro un pulsante.
describe("splitVideos", () => {
  const v = (id, name) => ({ w: { id }, ex: { name } });
  it("separa la seduta più recente dalle altre", async () => {
    const { splitVideos } = await import("../src/features/athlete/TodayHome.jsx");
    const { recent, older } = splitVideos([v("b", "Panca"), v("b", "Squat"), v("a", "Stacco")]);
    expect(recent.map(x => x.ex.name)).toEqual(["Panca", "Squat"]);
    expect(older.map(x => x.ex.name)).toEqual(["Stacco"]);
    expect(splitVideos([])).toEqual({ recent: [], older: [] });
  });
});
