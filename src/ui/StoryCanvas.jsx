import { useEffect, useRef } from "react";
import { H, W, storyFonts } from "../lib/storyCard.js";

const still = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// Immagine per le storie: la disegna, la fa crescere all'apertura e, finita, la consegna pronta da condividere.
// Il file si prepara prima del tocco: iOS apre Condividi solo se parte subito dal dito.
export default function StoryCanvas({ draw, label, onReady }) {
  const ref = useRef(null);
  const ready = useRef(onReady);
  ready.current = onReady;
  useEffect(() => {
    const canvas = ref.current, ctx = canvas.getContext("2d");
    let live = true, frame = 0;
    ready.current?.(null);
    const finish = () => { draw(ctx, 1); canvas.toBlob(blob => { if (live) ready.current?.(blob); }, "image/png"); };
    storyFonts().then(() => {
      if (!live) return;
      if (still()) { finish(); return; }
      let start = null;
      const step = now => {
        start ??= now;
        const t = Math.min(1, (now - start) / 900);
        if (t < 1) { draw(ctx, t); frame = requestAnimationFrame(step); } else finish();
      };
      frame = requestAnimationFrame(step);
    });
    return () => { live = false; cancelAnimationFrame(frame); };
  }, [draw]);
  return <canvas ref={ref} width={W} height={H} className="story-canvas" role="img" aria-label={label} />;
}
