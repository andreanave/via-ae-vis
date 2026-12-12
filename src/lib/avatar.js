import { useEffect, useState } from "react";
import { supabase } from "./supabase.js";

// Foto profilo (Nave 12/12): bucket privato "avatars", percorso {persona}/{file}.jpg. La vedono la persona,
// chi la segue (o chi lei segue) e il master; nel profilo resta solo il percorso (profiles.avatar_path).
const BUCKET = "avatars";
const SIDE = 320;
const URL_TTL = 60 * 60 * 24; // un giorno: il nome del file cambia a ogni foto nuova, quindi si può tenere a lungo

export const isAvatarPath = (id, path) => typeof path === "string" && typeof id === "string"
  && path.startsWith(`${id}/`) && /^[0-9a-f-]{36}\/[\w.-]{1,80}$/i.test(path);

// --- Percorsi per persona, chiesti tutti insieme (una query per gli elenchi del coach e del master).
const paths = new Map();
let queue = new Set();
let flushing = null;
function flush() {
  const ids = [...queue];
  queue = new Set();
  flushing = null;
  const req = supabase.from("profiles").select("id, avatar_path").in("id", ids)
    .then(({ data }) => {
      const found = Object.fromEntries((data || []).map(r => [r.id, r.avatar_path || null]));
      return found;
    }, () => ({}));
  for (const id of ids) paths.set(id, req.then(found => found[id] ?? null));
}
export function avatarPathOf(id) {
  if (!id) return Promise.resolve(null);
  if (paths.has(id)) return paths.get(id);
  queue.add(id);
  if (!flushing) flushing = Promise.resolve().then(flush);
  return flushing.then(() => paths.get(id));
}

// --- Indirizzi firmati, ricordati sul telefono finché valgono.
const urls = new Map();
const storeKey = path => `app.avatar-url.${path}`;
function cachedUrl(path) {
  const hit = urls.get(path);
  if (hit && hit.exp > Date.now()) return hit.url;
  try {
    const saved = JSON.parse(localStorage.getItem(storeKey(path)) || "null");
    if (saved && saved.exp > Date.now()) { urls.set(path, saved); return saved.url; }
  } catch { /* */ }
  return null;
}
const pending = new Map();
export async function avatarUrl(path) {
  if (!path) return null;
  const hit = cachedUrl(path);
  if (hit) return hit;
  if (!pending.has(path)) {
    pending.set(path, supabase.storage.from(BUCKET).createSignedUrl(path, URL_TTL).then(({ data }) => {
      const url = data?.signedUrl || null;
      if (url) {
        const entry = { url, exp: Date.now() + (URL_TTL - 600) * 1000 };
        urls.set(path, entry);
        try { localStorage.setItem(storeKey(path), JSON.stringify(entry)); } catch { /* */ }
      }
      return url;
    }, () => null).finally(() => pending.delete(path)));
  }
  return pending.get(path);
}

// Hook: indirizzo della foto da mostrare. path = percorso già noto (es. il proprio profilo); altrimenti id.
export function useAvatarUrl({ id, path } = {}) {
  const [url, setUrl] = useState(() => (path ? cachedUrl(path) : null));
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const onChange = e => { if (!e.detail?.id || e.detail.id === id) setVersion(v => v + 1); };
    window.addEventListener("avatar-changed", onChange);
    return () => window.removeEventListener("avatar-changed", onChange);
  }, [id]);
  useEffect(() => {
    let active = true;
    const known = path !== undefined;
    (known ? Promise.resolve(path) : avatarPathOf(id)).then(p => (p ? avatarUrl(p) : null)).then(u => { if (active) setUrl(u); });
    return () => { active = false; };
  }, [id, path, version]);
  return url;
}

// Ritaglio quadrato al centro e lato di 320 px: la foto pesa poche decine di kB.
async function squareJpeg(file) {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIDE; canvas.height = SIDE;
  canvas.getContext("2d").drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  bitmap.close?.();
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error("immagine"))), "image/jpeg", 0.85));
}

function changed(id, path) {
  paths.set(id, Promise.resolve(path));
  window.dispatchEvent(new CustomEvent("avatar-changed", { detail: { id } }));
}

export async function uploadAvatar(id, file, previous) {
  if (!file?.type?.startsWith("image/")) throw new Error("not_image");
  const blob = await squareJpeg(file);
  const path = `${id}/${Date.now().toString(36)}.jpg`;
  const up = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", upsert: false });
  if (up.error) throw up.error;
  const { error } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", id);
  if (error) { await supabase.storage.from(BUCKET).remove([path]); throw error; }
  if (previous && previous !== path) supabase.storage.from(BUCKET).remove([previous]).catch(() => {});
  changed(id, path);
  return path;
}

export async function removeAvatar(id, previous) {
  const { error } = await supabase.from("profiles").update({ avatar_path: null }).eq("id", id);
  if (error) throw error;
  if (previous) supabase.storage.from(BUCKET).remove([previous]).catch(() => {});
  changed(id, null);
}
