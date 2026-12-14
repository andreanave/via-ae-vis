// Foto del pasto preparata sul telefono prima di mandarla all'analisi (Nave 13/12):
// orientamento corretto, lato lungo al massimo 1024 px, JPEG. Ridisegnarla su un canvas toglie
// tutti i metadati (EXIF, GPS, modello del telefono). La foto non viene salvata da nessuna parte.
export const MAX_SIDE = 1024;
export const ACCEPTED = /^image\/(jpeg|png|webp|heic|heif|gif|avif)$/i;

async function decode(file) {
  // createImageBitmap rispetta l'orientamento EXIF (Safari e Chrome); in alternativa un <img>, che fa lo stesso.
  if (typeof createImageBitmap === "function") {
    try { return await createImageBitmap(file, { imageOrientation: "from-image" }); } catch { /* sotto */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    return img;
  } finally { setTimeout(() => URL.revokeObjectURL(url), 1000); }
}

export const fitSize = (w, h, max = MAX_SIDE) => {
  const s = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * s)), height: Math.max(1, Math.round(h * s)) };
};

// File della fotocamera o della galleria -> data URL JPEG pronto per estimate-meal.
// maxSide più grande per etichette e screenshot, dove contano le scritte piccole.
export async function preparePhoto(file, { maxSide = MAX_SIDE } = {}) {
  if (!file) throw new Error("Nessuna foto.");
  if (file.type && !ACCEPTED.test(file.type)) throw new Error("Questo file non è una foto. Scegli un'immagine JPEG, PNG o HEIC.");
  if (file.size > 25_000_000) throw new Error("La foto è troppo grande.");
  let img;
  try { img = await decode(file); } catch { throw new Error("Non riesco ad aprire questa foto. Prova con un'altra o descrivi il pasto."); }
  const { width, height } = fitSize(img.width, img.height, maxSide);
  const canvas = document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(img, 0, 0, width, height);
  img.close?.();
  let quality = 0.82, url = canvas.toDataURL("image/jpeg", quality);
  while (url.length > 1_400_000 && quality > 0.4) { quality -= 0.15; url = canvas.toDataURL("image/jpeg", quality); }
  return url;
}
