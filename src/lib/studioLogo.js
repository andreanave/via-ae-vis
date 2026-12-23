// Prepara il logo di uno studio prima di caricarlo: qualunque immagine il telefono sappia aprire (anche HEIC su iPhone)
// diventa un file leggero, senza margini trasparenti intorno. Gli SVG restano come sono.
export const LOGO_MAX = 2 * 1024 * 1024; // limite del bucket brand-assets
const LOGO_SIDE = 1024;
const ICON_SIDE = 512;
const PAPER = "#f8f7f4";

// Rettangolo che contiene i pixel visibili, quanta parte è trasparente e quanto è chiaro il disegno (0 nero, 1 bianco).
export function measureLogo({ data, width, height }) {
  let left = width, top = height, right = -1, bottom = -1, clear = 0, light = 0, weight = 0;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const i = (y * width + x) * 4, a = data[i + 3];
    if (a < 16) { clear++; continue; }
    if (x < left) left = x; if (x > right) right = x; if (y < top) top = y; if (y > bottom) bottom = y;
    light += a * (0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]) / 255; weight += a;
  }
  if (right < 0) return null; // immagine tutta trasparente
  return { box: { x: left, y: top, width: right - left + 1, height: bottom - top + 1 }, clear: clear / (width * height), light: light / weight };
}

// Un logo senza sfondo messo nel tema sbagliato non si vede: lo dico, senza impedire il caricamento.
export function logoAdvice(field, m) {
  if (field === "icon_url" || !m || m.clear < 0.05) return null;
  if (field === "logo_light_url" && m.light > 0.8) return "Questo logo è molto chiaro e sul fondo chiaro si vede poco: forse va in «Logo per il tema scuro».";
  if (field === "logo_dark_url" && m.light < 0.25) return "Questo logo è molto scuro e sul fondo scuro si vede poco: qui serve la versione chiara o bianca.";
  return null;
}

const isSvg = file => file.type === "image/svg+xml" || /\.svg$/i.test(file.name || "");

async function open(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } catch { throw new Error("not_image"); } finally { URL.revokeObjectURL(url); }
}

function draw(width, height, paint) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width)); canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  ctx.imageSmoothingQuality = "high";
  paint(ctx, canvas);
  return canvas;
}
const toBlob = (canvas, type, quality) => new Promise(resolve => canvas.toBlob(resolve, type, quality));

export async function prepareLogo(file, field) {
  const svg = isSvg(file);
  if (svg && file.size > LOGO_MAX) throw new Error("too_big");
  const img = await open(file);
  const w = img.naturalWidth || LOGO_SIDE, h = img.naturalHeight || LOGO_SIDE;
  const fit = Math.min(1, LOGO_SIDE / Math.max(w, h));
  const full = draw(w * fit, h * fit, (ctx, c) => ctx.drawImage(img, 0, 0, c.width, c.height));
  const m = measureLogo(full.getContext("2d").getImageData(0, 0, full.width, full.height));
  if (!m) throw new Error("empty_image");
  const advice = logoAdvice(field, m);
  if (svg) return { blob: file, type: "image/svg+xml", ext: "svg", advice };

  const { box } = m;
  let out;
  if (field === "icon_url") {
    // Quadrata su fondo carta: un'icona non quadrata resta intera, non viene tagliata.
    const pad = m.clear > 0.05 ? 0.12 : 0;
    const scale = (ICON_SIDE * (1 - 2 * pad)) / Math.max(box.width, box.height);
    const dw = box.width * scale, dh = box.height * scale;
    out = draw(ICON_SIDE, ICON_SIDE, ctx => {
      ctx.fillStyle = PAPER; ctx.fillRect(0, 0, ICON_SIDE, ICON_SIDE);
      ctx.drawImage(full, box.x, box.y, box.width, box.height, (ICON_SIDE - dw) / 2, (ICON_SIDE - dh) / 2, dw, dh);
    });
  } else out = draw(box.width, box.height, ctx => ctx.drawImage(full, box.x, box.y, box.width, box.height, 0, 0, box.width, box.height));

  let blob = await toBlob(out, "image/png");
  // Una foto in PNG può superare il limite: allora JPEG, se non c'è trasparenza da conservare, o WebP.
  if (blob?.size > LOGO_MAX) blob = await toBlob(out, m.clear > 0 && field !== "icon_url" ? "image/webp" : "image/jpeg", 0.88);
  if (!blob) throw new Error("not_image");
  if (blob.size > LOGO_MAX) throw new Error("too_big");
  return { blob, type: blob.type, ext: { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" }[blob.type] || "png", advice };
}
