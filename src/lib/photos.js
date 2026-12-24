import { supabase } from "./supabase.js";

// Foto di chat e bacheca: bucket privati, indirizzi firmati chiesti tutti insieme e ricordati per 50 minuti.
export const CHAT_PHOTOS = "chat-photos";
export const COMMUNITY_PHOTOS = "community";
const MAX_SIDE = 1600;

// La foto si ridisegna sempre: pesa poco e perde i dati nascosti (posizione, telefono) che il file originale contiene.
export async function cleanPhoto(file, maxSide = MAX_SIDE, quality = 0.82) {
  if (!file?.type?.startsWith("image/")) throw new Error("not_image");
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bmp.width * scale));
  canvas.height = Math.max(1, Math.round(bmp.height * scale));
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff"; // le parti trasparenti di un PNG non diventano nere
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
  bmp.close?.();
  const blob = await new Promise(resolve => canvas.toBlob(resolve, "image/jpeg", quality));
  if (!blob) throw new Error("not_image");
  return blob;
}

// Carica le foto in {folder}/{nome}.jpg. Se una non va, toglie quelle già salite e segnala l'errore.
export async function uploadPhotos(bucket, folder, files, nameOf = () => crypto.randomUUID()) {
  const done = [];
  try {
    for (let i = 0; i < files.length; i++) {
      const path = `${folder}/${nameOf(i)}.jpg`;
      const { error } = await supabase.storage.from(bucket).upload(path, await cleanPhoto(files[i]), { contentType: "image/jpeg" });
      if (error) throw error;
      done.push(path);
    }
  } catch (e) {
    removePhotos(bucket, done);
    throw e;
  }
  return done;
}
export const removePhotos = (bucket, paths) => (paths?.length ? supabase.storage.from(bucket).remove(paths).then(() => {}, () => {}) : Promise.resolve());

const cache = new Map();
const TTL = 50 * 60_000;
export const cachedPhoto = (bucket, path) => { const hit = cache.get(`${bucket}/${path}`); return hit && hit.until > Date.now() ? hit.url : null; };
export async function photoUrls(bucket, paths) {
  const missing = paths.filter(p => !cachedPhoto(bucket, p));
  if (missing.length) {
    const { data, error } = await supabase.storage.from(bucket).createSignedUrls(missing, 3600);
    if (error) throw error;
    (data || []).forEach((d, i) => { if (d?.signedUrl) cache.set(`${bucket}/${missing[i]}`, { url: d.signedUrl, until: Date.now() + TTL }); });
  }
  return paths.map(p => cachedPhoto(bucket, p));
}
