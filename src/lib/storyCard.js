// Immagini per le storie (Nave 24/12): 1080×1920, disegnate nel telefono, mai su un server.
// Il riepilogo dell'anno e la seduta usano la stessa grafica: una corona di tacche. Nell'anno ogni tacca è un giorno,
// nella seduta è una serie. Quello che si vede nell'app è la stessa immagine che si condivide.
import { accentFor } from "../ui/theme.js";
import { studioColor } from "../config/studioColors.js";
import { BRAND } from "../config/brand.js";

export const W = 1080, H = 1920;
const M = 96, INNER = W - M * 2;
const PAPER = "#f8f7f4", INK = "#141413";
const FAMILY = '"Plus Jakarta Sans Variable", system-ui, sans-serif';
const TAU = Math.PI * 2;

const alpha = (hex, a) => { const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`; };

// Colori dello studio: fondo pieno per le pagine scure, carta per quelle chiare.
export function storyLook(brand) {
  const accent = accentFor("light", brand?.accent);
  const soft = studioColor(accent)?.dark || accentFor("dark", brand?.accent);
  return {
    name: brand?.brand_name || BRAND.name,
    dark: { bg: accent, text: PAPER, soft: alpha(PAPER, 0.78), faint: alpha(PAPER, 0.24), mark: soft, strong: PAPER },
    light: { bg: PAPER, text: INK, soft: "#5d5c57", faint: alpha(INK, 0.16), mark: accent, strong: accent },
  };
}

// Il carattere va caricato prima di disegnare: il canvas non aspetta e userebbe quello di sistema.
export const storyFonts = () => Promise.all([500, 700, 800].map(w => document.fonts?.load(`${w} 40px "Plus Jakarta Sans Variable"`, "Æ 0"))).catch(() => {});

const font = (ctx, weight, size) => { ctx.font = `${weight} ${size}px ${FAMILY}`; };
const text = (ctx, s, x, y, { weight = 500, size = 40, color, align = "left", spacing = 0 }) => {
  font(ctx, weight, size);
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${spacing * size}px`;
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  ctx.fillText(s, x, y);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
};
// Misura più grande che sta nella larghezza.
const fit = (ctx, s, weight, size, width) => { font(ctx, weight, size); const w = ctx.measureText(s).width; return w > width ? Math.floor(size * width / w) : size; };
export function wrapLines(measure, s, width, max = 3) {
  const lines = [];
  let line = "";
  for (const word of String(s).split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next) > width) { lines.push(line); line = word; } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length <= max && lines.every(l => measure(l) <= width)) return lines;
  const out = lines.slice(0, max);
  let last = lines.length > max ? `${out[max - 1]}…` : out.at(-1);
  while (measure(last) > width && last.length > 2) last = `${last.replace(/…$/, "").slice(0, -1).trimEnd()}…`;
  out[out.length - 1] = last;
  return out;
}
// Testo su più righe; restituisce la y sotto l'ultima.
const block = (ctx, s, x, y, width, { weight = 500, size = 44, color, leading = 1.32, max = 3 }) => {
  font(ctx, weight, size);
  const lines = wrapLines(l => ctx.measureText(l).width, s, width, max);
  lines.forEach((l, i) => text(ctx, l, x, y + i * size * leading, { weight, size, color, spacing: size > 60 ? -0.02 : 0 }));
  return y + lines.length * size * leading;
};

const ease = t => 1 - (1 - t) ** 3;
// Corona di tacche. ticks: [{ a: angolo 0-1, len: 0-1, color, width }]. t fa crescere la corona all'apertura.
function crown(ctx, cx, cy, inner, outer, ticks, t = 1) {
  ctx.lineCap = "round";
  for (const k of ticks) {
    const grow = ease(Math.min(1, Math.max(0, t * 1.6 - k.a * 0.6)));
    if (!grow) continue;
    const angle = k.a * TAU - TAU / 4, r2 = inner + (outer - inner) * k.len * grow;
    ctx.strokeStyle = k.color; ctx.lineWidth = k.width;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(angle) * inner, cy + Math.sin(angle) * inner);
    ctx.lineTo(cx + Math.cos(angle) * r2, cy + Math.sin(angle) * r2);
    ctx.stroke();
  }
}
export function yearTicks(year, days, c) {
  const on = new Set(days), n = new Date(year, 1, 29).getMonth() === 1 ? 366 : 365;
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(year, 0, i + 1);
    const hit = on.has(`${year}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`);
    return { a: i / n, len: hit ? 1 : 0.14, color: hit ? c.strong : c.faint, width: hit ? 6 : 3 };
  });
}
// Una tacca per serie, un gruppo per esercizio: più è lunga, più la serie è vicina alla migliore di quell'esercizio.
export function setTicks(exercises, c) {
  const groups = exercises.filter(e => e.sets?.length), gap = 1.4;
  const total = groups.reduce((n, e) => n + e.sets.length + gap, 0);
  const out = [];
  let i = gap / 2;
  for (const e of groups) {
    const heavy = e.sets.some(s => s.load > 0), val = s => (heavy ? s.load : s.reps);
    const max = Math.max(1, ...e.sets.map(val));
    for (const s of e.sets) { out.push({ a: (i + 0.5) / total, len: 0.35 + 0.65 * (val(s) / max) ** 2, color: e.record ? c.strong : c.mark, width: Math.min(20, 620 / total) }); i++; }
    i += gap;
  }
  return out;
}

const roundRect = (ctx, x, y, w, h, r) => { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)) : ctx.rect(x, y, w, h); ctx.fill(); };

function head(ctx, look, c, right) {
  ctx.fillStyle = c.bg; ctx.fillRect(0, 0, W, H);
  const size = fit(ctx, look.name, 700, 40, INNER - 340);
  text(ctx, look.name, M, 250, { weight: 700, size, color: c.text });
  text(ctx, right, W - M, 250, { weight: 500, size: 36, color: c.soft, align: "right" });
}
// Fatti in fila: numero grande e sotto cosa conta, su due colonne.
function facts(ctx, list, y, c, { cols = 2, size = 72 } = {}) {
  const col = INNER / cols, step = size + 118;
  list.forEach(([value, label], i) => {
    const x = M + (i % cols) * col, top = y + Math.floor(i / cols) * step;
    ctx.fillStyle = c.faint; ctx.fillRect(x, top, col - 32, 3);
    text(ctx, value, x, top + size + 18, { weight: 700, size: fit(ctx, value, 700, size, col - 40), color: c.text, spacing: -0.02 });
    text(ctx, label, x, top + size + 66, { size: fit(ctx, label, 500, 36, col - 40), color: c.soft });
  });
  return y + Math.ceil(list.length / cols) * step;
}

const VIZ = {
  bars(ctx, v, y, bottom, c, t) {
    const n = v.bars.length, max = Math.max(...v.bars.map(b => b.value), 1), step = INNER / Math.max(n, 4), h = Math.min(480, bottom - y - 70);
    v.bars.forEach((b, i) => {
      const bar = Math.max(8, h * (b.value / max) * ease(t)), x = M + i * step;
      ctx.fillStyle = b.value === max ? c.strong : c.mark;
      roundRect(ctx, x, y + h - bar, step - Math.min(20, step * 0.25), bar, 16);
      text(ctx, b.label, x, y + h + 52, { size: n > 9 ? 28 : 34, color: c.soft });
    });
  },
  hours(ctx, v, y, bottom, c, t) {
    const max = Math.max(...v.hours, 1), step = INNER / 24, h = Math.min(520, bottom - y - 70);
    v.hours.forEach((n, i) => {
      const bar = n ? Math.max(24, h * (n / max) * ease(t)) : 8;
      ctx.fillStyle = n ? (n === max ? c.strong : c.mark) : c.faint;
      roundRect(ctx, M + i * step, y + h - bar, step - 12, bar, 12);
    });
    [0, 6, 12, 18].forEach(i => text(ctx, `${i}:00`, M + i * step, y + h + 56, { size: 32, color: c.soft }));
  },
  line(ctx, v, y, bottom, c, t) {
    const h = Math.min(460, bottom - y - 20), lo = Math.min(...v.points), span = Math.max(1, Math.max(...v.points) - lo);
    const pts = v.points.map((p, i) => [M + (INNER * i) / (v.points.length - 1), y + h - ((p - lo) / span) * h]);
    const shown = pts.slice(0, Math.max(2, Math.ceil(pts.length * ease(t))));
    ctx.strokeStyle = c.strong; ctx.lineWidth = 10; ctx.lineJoin = "round"; ctx.lineCap = "round";
    ctx.beginPath(); shown.forEach(([x, py], i) => (i ? ctx.lineTo(x, py) : ctx.moveTo(x, py))); ctx.stroke();
    const [x, py] = shown.at(-1);
    ctx.fillStyle = c.strong; ctx.beginPath(); ctx.arc(x, py, 20, 0, TAU); ctx.fill();
  },
  // Solo i mesi in cui c'è qualcosa: con un mese il calendario è grande, con dodici sta su tre colonne.
  months(ctx, v, y, bottom, c) {
    const n = v.to - v.from + 1, cols = n === 1 ? 1 : n <= 4 ? 2 : 3, rows = Math.ceil(n / cols);
    const gapX = 56, colW = (INNER - gapX * (cols - 1)) / cols, rowH = Math.min((bottom + 80 - y) / rows, colW + 90);
    const label = cols === 1 ? 52 : cols === 2 ? 40 : 34, on = new Set(v.days);
    for (let k = 0; k < n; k++) {
      const m = v.from + k, x = M + (k % cols) * (colW + gapX), top = y + Math.floor(k / cols) * rowH;
      const cell = Math.min(colW / 7, (rowH - label - 44) / 6), stepX = Math.min(colW / 7, cell * 1.25), first = (new Date(v.year, m, 1).getDay() + 6) % 7;
      text(ctx, v.names[m].charAt(0).toUpperCase() + v.names[m].slice(1), x, top + label * 0.8, { weight: 600, size: label, color: c.text });
      for (let d = 1; d <= new Date(v.year, m + 1, 0).getDate(); d++) {
        const p = first + d - 1, hit = on.has(`${v.year}-${String(m + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`);
        ctx.fillStyle = hit ? c.strong : c.faint;
        ctx.beginPath(); ctx.arc(x + (p % 7) * stepX + cell / 2, top + label + 24 + Math.floor(p / 7) * cell + cell / 2, cell * (hit ? 0.42 : 0.16), 0, TAU); ctx.fill();
      }
    }
  },
};

// Una pagina del riepilogo (src/lib/yearRecap.js). tone: "dark" o "light"; t da 0 a 1 per l'ingresso.
export function drawYearPage(ctx, page, { look, tone, year, t = 1 }) {
  const c = look[tone], BOTTOM = 1640;
  head(ctx, look, c, String(year));
  if (page.id === "copertina") {
    crown(ctx, W / 2, 800, 330, 444, yearTicks(year, page.viz.days, c), t);
    text(ctx, page.viz.center, W / 2, 862, { weight: 800, size: 180, color: c.text, align: "center", spacing: -0.04 });
    const y = block(ctx, page.title, M, 1400, INNER, { weight: 700, size: 84, color: c.text, leading: 1.1, max: 2 });
    block(ctx, page.note, M, y + 10, INNER, { size: 40, color: c.soft });
    return;
  }
  if (page.summary) {
    crown(ctx, W / 2, 610, 170, 250, yearTicks(year, page.viz.days, c).map(k => ({ ...k, width: k.width * 0.6 })), t);
    text(ctx, page.kicker, M, 990, { weight: 700, size: fit(ctx, page.kicker, 700, 96, INNER), color: c.text, spacing: -0.03 });
    facts(ctx, page.facts, 1060, c, { size: 76 });
    return;
  }
  let y = block(ctx, page.kicker, M, 420, INNER, { weight: page.hero || page.words ? 500 : 700, size: page.hero || page.words ? 56 : 80, color: page.hero || page.words ? c.soft : c.text, leading: 1.15 });
  if (page.hero) {
    const size = fit(ctx, page.hero, 800, 340, INNER);
    y += size * 0.72;
    text(ctx, page.hero, M - size * 0.03, y, { weight: 800, size, color: c.text, spacing: -0.045 });
    y += 92;
    text(ctx, page.unit, M, y, { weight: 700, size: 72, color: c.text, spacing: -0.02 });
    y += 100;
  } else if (page.words) {
    const size = fit(ctx, page.words, 800, 170, INNER);
    y += size * 0.75;
    text(ctx, page.words, M, y, { weight: 800, size, color: c.text, spacing: -0.03 });
    y += 100;
  } else y += 40;

  const noted = () => { if (page.note) y = block(ctx, page.note, M, y, INNER, { size: 44, color: c.soft }) + 50; };
  if (page.list) {
    const step = Math.min(236, (BOTTOM - y) / page.list.length);
    page.list.forEach((x, i) => {
      const top = y + i * step;
      ctx.fillStyle = c.faint; ctx.fillRect(M, top, INNER, 3);
      if (x.share) { ctx.fillStyle = c.strong; ctx.fillRect(M, top - 3, INNER * x.share * ease(t), 9); }
      font(ctx, 700, 64);
      const vw = ctx.measureText(x.value).width;
      text(ctx, x.value, W - M, top + 88, { weight: 700, size: 64, color: c.text, align: "right", spacing: -0.02 });
      const under = block(ctx, x.label, M, top + 74, INNER - vw - 50, { weight: 600, size: 42, color: c.text, leading: 1.2, max: 2 });
      if (x.sub) text(ctx, x.sub, M, under + 4, { size: fit(ctx, x.sub, 500, 34, INNER - 20), color: c.soft });
    });
    return;
  }
  noted();
  if (page.viz) VIZ[page.viz.type](ctx, page.viz, y, BOTTOM, c, t);
  else if (page.facts?.length) facts(ctx, page.facts, y, c, page.facts.length % 2 ? { cols: 1, size: 88 } : {});
}

// La seduta: { name, date, total, big: [numero, cosa], stats: [[valore, etichetta]], exercises (da workoutRecap) }.
export function drawWorkoutCard(ctx, s, { look, t = 1 }) {
  const c = look.dark;
  head(ctx, look, c, s.date);
  crown(ctx, W / 2, 720, 268, 384, setTicks(s.exercises, c), t);
  const size = fit(ctx, s.big[0], 800, 150, 440);
  text(ctx, s.big[0], W / 2, 750, { weight: 800, size, color: c.text, align: "center", spacing: -0.04 });
  text(ctx, s.big[1], W / 2, 812, { size: 40, color: c.soft, align: "center" });
  text(ctx, s.name, M, 1230, { weight: 800, size: fit(ctx, s.name, 800, 100, INNER), color: c.text, spacing: -0.03 });
  if (s.total) text(ctx, s.total, M, 1290, { size: 40, color: c.soft });
  facts(ctx, s.stats, 1336, c, { cols: s.stats.length, size: 58 });
  storyBest(s.exercises).forEach((e, i) => {
    const y = 1546 + i * 62;
    const value = e.record ? `${e.bestText}, record` : e.bestText;
    font(ctx, 700, 38);
    const vw = ctx.measureText(value).width;
    text(ctx, value, W - M, y, { weight: 700, size: 38, color: c.text, align: "right" });
    font(ctx, 500, 38);
    text(ctx, wrapLines(l => ctx.measureText(l).width, e.name, INNER - vw - 40, 1)[0], M, y, { size: 38, color: c.soft });
  });
}
// Le tre righe più belle: prima i record, poi l'ordine della scheda.
export const storyBest = exercises => exercises.map((e, i) => ({ ...e, i })).filter(e => e.best).sort((a, b) => Number(b.record) - Number(a.record) || a.i - b.i).slice(0, 3);

// Contenuto dell'immagine di una seduta, dai conti del riepilogo di fine seduta.
export function workoutStory({ workout, recap, total, durationText }) {
  const n = v => v.toLocaleString("it-IT", { useGrouping: "always" });
  const volume = recap.volume > 0;
  return {
    name: workout.session_name || "Allenamento",
    date: new Date(`${workout.performed_on}T12:00:00`).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" }),
    total: total ? `Il mio ${total}° allenamento` : "",
    big: volume ? [n(recap.volume), "kg sollevati"] : recap.reps > 0 ? [n(recap.reps), recap.reps === 1 ? "ripetizione" : "ripetizioni"] : [n(recap.sets), "serie"],
    stats: [durationText && [durationText, "durata"], (volume || recap.reps > 0) && [n(recap.sets), "serie"], volume && recap.reps > 0 && [n(recap.reps), "ripetizioni"]].filter(Boolean),
    exercises: recap.exercises,
  };
}
export const storyText = s => [s.name, s.total, s.big.join(" "), ...s.stats.map(x => (x[1] === "durata" ? `durata ${x[0]}` : x.join(" "))), ...storyBest(s.exercises).map(e => `${e.name}: ${e.bestText}${e.record ? ", record" : ""}`)].filter(Boolean).join(". ");
