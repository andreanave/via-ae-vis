// Copia i file dello storage di Supabase: da un progetto a una cartella, o da una cartella a un progetto.
// Serve come backup (Supabase non ne fa dei file) e per spostare il database: vedi docs/MIGRAZIONE.md.
//
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/copia-storage.mjs scarica <cartella>
//   SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/copia-storage.mjs carica  <cartella>
//
// La chiave segreta si passa solo così, mai scritta in un file. La cartella contiene dati personali: va tenuta cifrata
// e fuori dalla repository. "carica" non crea bucket (li fanno le migrazioni) e sovrascrive i file con lo stesso nome.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { createClient } from "@supabase/supabase-js";

const PAGE = 1000;

export async function listFiles(storage, bucket, folder = "") {
  const files = [];
  for (let offset = 0; ; offset += PAGE) {
    const { data, error } = await storage.from(bucket).list(folder, { limit: PAGE, offset, sortBy: { column: "name", order: "asc" } });
    if (error) throw new Error(`Elenco di ${bucket}/${folder}: ${error.message}`);
    for (const item of data) {
      const path = folder ? `${folder}/${item.name}` : item.name;
      // Le cartelle non hanno id.
      if (item.id) files.push({ bucket, path, type: item.metadata?.mimetype || "application/octet-stream", updated: item.updated_at });
      else files.push(...await listFiles(storage, bucket, path));
    }
    if (data.length < PAGE) return files;
  }
}

// I nomi arrivano dal server: non devono poter uscire dalla cartella scelta.
export function localPath(root, bucket, path) {
  const base = resolve(root);
  const full = resolve(base, bucket, path);
  if (!full.startsWith(base + sep)) throw new Error(`Percorso non valido: ${bucket}/${path}`);
  return full;
}

export async function download(storage, root) {
  const { data: buckets, error } = await storage.listBuckets();
  if (error) throw new Error(`Elenco dei bucket: ${error.message}`);
  const files = [];
  for (const bucket of buckets) files.push(...await listFiles(storage, bucket.id));
  for (const file of files) {
    const { data, error: failed } = await storage.from(file.bucket).download(file.path);
    if (failed) throw new Error(`${file.bucket}/${file.path}: ${failed.message}`);
    const target = localPath(root, file.bucket, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, Buffer.from(await data.arrayBuffer()));
  }
  await mkdir(root, { recursive: true });
  await writeFile(join(root, "elenco.json"), JSON.stringify(files, null, 2));
  return files.length;
}

export async function upload(storage, root) {
  const files = JSON.parse(await readFile(join(root, "elenco.json"), "utf8"));
  for (const file of files) {
    const body = await readFile(localPath(root, file.bucket, file.path));
    const { error } = await storage.from(file.bucket).upload(file.path, body, { upsert: true, contentType: file.type });
    if (error) throw new Error(`${file.bucket}/${file.path}: ${error.message}`);
  }
  return files.length;
}

if (process.argv[1] && import.meta.filename === resolve(process.argv[1])) {
  const [, , action, root] = process.argv;
  const { SUPABASE_URL, SUPABASE_SECRET_KEY } = process.env;
  if (!["scarica", "carica"].includes(action) || !root || !SUPABASE_URL || !SUPABASE_SECRET_KEY) {
    console.error("Uso: SUPABASE_URL=… SUPABASE_SECRET_KEY=… node scripts/copia-storage.mjs scarica|carica <cartella>");
    process.exit(1);
  }
  const { storage } = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
  const count = await (action === "scarica" ? download : upload)(storage, root);
  console.log(`${action === "scarica" ? "Scaricati" : "Caricati"} ${count} file.`);
}
