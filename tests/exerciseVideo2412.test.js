import { describe, expect, it } from "vitest";
import { cleanVideoUrl, videoHint, videoInfo } from "../src/lib/exerciseVideo.js";

describe("link dei video delle esecuzioni", () => {
  it("pulisce quello che il coach incolla", () => {
    expect(cleanVideoUrl("  ")).toBe("");
    expect(cleanVideoUrl("youtu.be/qGRESEg715k")).toBe("https://youtu.be/qGRESEg715k");
    expect(cleanVideoUrl("Guarda questo video https://youtu.be/qGRESEg715k?si=abc")).toBe("https://youtu.be/qGRESEg715k?si=abc");
    for (const bad of ["da girare", "javascript:alert(1)", "https://x", "panca"]) expect(cleanVideoUrl(bad)).toBeNull();
  });
  it("riconosce tutte le forme di YouTube", () => {
    for (const u of ["https://youtu.be/qGRESEg715k", "https://www.youtube.com/watch?v=qGRESEg715k&list=PL1", "https://m.youtube.com/live/qGRESEg715k", "https://youtube.com/embed/qGRESEg715k"]) {
      const v = videoInfo(u);
      expect(v.embed).toBe("https://www.youtube-nocookie.com/embed/qGRESEg715k?playsinline=1&rel=0");
      expect(v.vertical).toBe(false);
    }
    expect(videoInfo("https://youtube.com/shorts/wlqTemUXPXY").vertical).toBe(true);
    expect(videoInfo("https://youtu.be/qGRESEg715k?t=1m30s").embed).toContain("&start=90");
    expect(videoInfo("https://youtu.be/qGRESEg715k?t=45").embed).toContain("&start=45");
    expect(videoInfo("https://www.youtube.com/@canale").embed).toBeNull();
  });
  it("Vimeo, Drive e file diretti si vedono dentro l'app; gli altri si aprono fuori", () => {
    expect(videoInfo("https://vimeo.com/76979871/abcdef1234").embed).toBe("https://player.vimeo.com/video/76979871?dnt=1&playsinline=1&h=abcdef1234");
    expect(videoInfo("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/view?usp=sharing").embed).toBe("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQrStUv/preview");
    expect(videoInfo("https://esempio.it/panca.mp4").file).toBe(true);
    const ig = videoInfo("https://www.instagram.com/reel/abc/");
    expect([ig.site, ig.embed, ig.file]).toEqual(["Instagram", null, false]);
  });
  it("un sito che imita YouTube non finisce nel lettore", () => {
    expect(videoInfo("https://youtube.com.esempio.it/watch?v=qGRESEg715k").embed).toBeNull();
  });
  it("dice al coach cosa succede con il suo link", () => {
    expect(videoHint("")).toBe("");
    expect(videoHint("panca")).toMatch(/Non sembra un link/);
    expect(videoHint("https://youtu.be/qGRESEg715k")).toMatch(/Non in elenco/);
    expect(videoHint("https://www.instagram.com/reel/abc/")).toMatch(/fuori dall'app/);
  });
});
